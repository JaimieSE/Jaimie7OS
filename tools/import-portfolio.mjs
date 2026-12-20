// Builds the portfolio content SEVEN OS ships, from the owner's JaimiePort repository.
//
//   node tools/import-portfolio.mjs <path-to-jaimieport>
//
// Writes public/portfolio/ (manifest.json, the files it lists, photo.jpg) and
// src/portfolio/profile.json (the words the Welcome window and the Tour show,
// including a card for each project). Run it by hand
// after JaimiePort changes, then commit the result. The output depends only on the
// input, so running it twice changes nothing.
//
// content.js is read as data: it runs in an empty node:vm context, with no require,
// process or globals, and only the plain values it defines are kept.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { Buffer } from 'node:buffer';
import process from 'node:process';
import { fileURLToPath, URL } from 'node:url';
import vm from 'node:vm';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(REPO, 'public', 'portfolio');
const PROFILE = join(REPO, 'src', 'portfolio', 'profile.json');
const SIMPLE_VIEW = 'https://jaimiese.github.io/JaimiePort/';
const MAX_FILE = 5 * 1024 * 1024; // MAX_IMPORT_BYTES
const MAX_SIDE = 4096;
const MAX_TOTAL = 12 * 1024 * 1024;

const source = process.argv[2];
if (!source) fail('Usage: node tools/import-portfolio.mjs <path-to-jaimieport>');
const SRC = resolve(source);

function fail(message) {
  process.stderr.write(`import-portfolio: ${message}\n`);
  process.exit(1);
}

// ---------- Reading content.js ----------

function loadContent() {
  const code = readFileSync(join(SRC, 'content.js'), 'utf8');
  const context = vm.createContext(Object.create(null));
  const value = vm.runInContext(`${code}\n;portfolio`, context, { timeout: 1000, filename: 'content.js' });
  // JSON keeps only plain data, and drops anything from the other context's prototypes.
  return JSON.parse(JSON.stringify(value));
}

// ---------- Text ----------

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

/** Plain text: no tags, entities decoded, {highlight} braces dropped, no control characters, one line. */
function plain(value) {
  if (typeof value !== 'string') return '';
  return value
    .replace(/<[^>]*>/g, '')
    .replace(/&(#\d+|#x[0-9a-f]+|[a-z]+);/gi, (m, e) => {
      if (e[0] === '#') {
        const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
        return Number.isFinite(n) && n > 31 && n < 0x110000 ? String.fromCodePoint(n) : '';
      }
      return ENTITIES[e.toLowerCase()] ?? m;
    })
    .replace(/[{}]/g, '')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const list = (value) => (Array.isArray(value) ? value : []);
const strings = (value) => list(value).map(plain).filter(Boolean);

/** Joins sections, skipping empty ones, with a blank line between. */
function doc(...sections) {
  return sections.filter((s) => s && s.trim()).join('\n\n').trim() + '\n';
}

function section(title, lines) {
  const body = lines.filter(Boolean);
  return body.length ? `${title}\n${'-'.repeat(title.length)}\n${body.join('\n')}` : '';
}

/** At most 200 characters, cut at a word and ended with "…" if it is longer. */
function blurb(value) {
  const t = plain(value);
  if (t.length <= 200) return t;
  const cut = t.slice(0, 199);
  return `${cut.slice(0, cut.lastIndexOf(' ')).replace(/[\s,;:.]+$/, '')}…`;
}

const bullets = (items) => strings(items).map((s) => `• ${s}`);
const figures = (items) => list(items).map((f) => (plain(f?.value) && plain(f?.label) ? `• ${plain(f.value)}: ${plain(f.label)}` : '')).filter(Boolean);

// ---------- Links ----------

/** Only https: and mailto: links are kept. */
function safeUrl(url) {
  try {
    const u = new URL(url);
    if (u.protocol === 'https:' && u.hostname && !u.username && !u.password) return u.href;
    if (u.protocol === 'mailto:' && /^[^@\s/]+@[^@\s/]+$/.test(u.pathname)) return u.href;
  } catch {
    // fall through
  }
  return null;
}

function link(label, url) {
  const href = safeUrl(url);
  if (!href) fail(`refusing a link that isn't https: or mailto: (${label}: ${url})`);
  return { label, url: href };
}

/** A PDF in JaimiePort's assets, linked on the live site (too big to copy). */
function pdfLink(label, rel) {
  if (typeof rel !== 'string' || !rel) return null;
  if (!rel.startsWith('assets/') || rel.includes('..') || !rel.endsWith('.pdf')) fail(`unexpected PDF path ${rel}`);
  if (!existsSync(join(SRC, rel))) fail(`PDF not found in JaimiePort: ${rel}`);
  return link(label, SIMPLE_VIEW + rel.split('/').map(encodeURIComponent).join('/'));
}

// ---------- Images ----------

function imageSize(bytes, ext) {
  if (ext === 'png') {
    if (bytes.length < 24 || bytes.toString('ascii', 12, 16) !== 'IHDR') return null;
    return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
  }
  let i = 2;
  while (i + 9 < bytes.length) {
    if (bytes[i] !== 0xff) return null;
    const marker = bytes[i + 1];
    if (marker === 0xff) { i++; continue; }
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) { i += 2; continue; }
    const length = bytes.readUInt16BE(i + 2);
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      return { width: bytes.readUInt16BE(i + 7), height: bytes.readUInt16BE(i + 5) };
    }
    i += 2 + length;
  }
  return null;
}

const FORMAT_BY_EXT = { txt: 'text', png: 'png', jpg: 'jpeg', jpeg: 'jpeg', mp4: 'mp4' };

/** The web-sized copy from assets/resized when there is one, else the original. */
function readAsset(rel) {
  if (typeof rel !== 'string' || !rel.startsWith('assets/') || rel.includes('..')) fail(`unexpected asset path ${rel}`);
  const resized = join(SRC, 'assets', 'resized', rel.slice('assets/'.length));
  const path = existsSync(resized) ? resized : join(SRC, rel);
  if (!existsSync(path)) fail(`asset not found: ${rel}`);
  const bytes = readFileSync(path);
  const kind = sniff(bytes);
  if (!kind) fail(`${rel} isn't a PNG, JPEG or MP4 file`);
  if (kind !== 'mp4') {
    const size = imageSize(bytes, kind);
    if (!size) fail(`can't read the size of ${rel}`);
    if (size.width > MAX_SIDE || size.height > MAX_SIDE) fail(`${rel} is ${size.width} × ${size.height}; the largest is ${MAX_SIDE}`);
  }
  // Some files carry the wrong extension (JPEGs named .png): name them by their content.
  const stem = baseName(rel).replace(/\.[^.]*$/, '');
  return { name: `${stem}.${kind === 'jpeg' ? 'jpg' : kind}`, bytes };
}

function sniff(bytes) {
  if (bytes.length > 8 && bytes.readUInt32BE(0) === 0x89504e47) return 'png';
  if (bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'jpeg';
  if (bytes.length > 12 && bytes.toString('ascii', 4, 8) === 'ftyp') return 'mp4';
  return null;
}

// ---------- The folder tree ----------

const items = [];
const files = new Map(); // src -> bytes

function checkName(name) {
  // eslint-disable-next-line no-control-regex
  if (!name || name !== name.trim() || name.length > 255 || name.includes('/') || name === '.' || name === '..' || /[\u0000-\u001f\u007f]/.test(name)) {
    fail(`invalid name ${JSON.stringify(name)}`);
  }
  return name;
}

const slug = (s) => s.toLowerCase().replace(/[^a-z0-9.]+/g, '-').replace(/^[-.]+|-+$/g, '');

function folder(path) {
  path.forEach(checkName);
  items.push({ path, kind: 'folder' });
  return path;
}

function file(path, bytes) {
  path.forEach(checkName);
  const name = path[path.length - 1];
  const format = FORMAT_BY_EXT[name.split('.').pop().toLowerCase()];
  if (!format) fail(`no format for ${name}`);
  if (bytes.length > MAX_FILE) fail(`${path.join('/')} is ${bytes.length} bytes; the limit is ${MAX_FILE}`);
  const src = 'files/' + path.map(slug).join('/');
  if (files.has(src)) fail(`two files would be stored as ${src}`);
  files.set(src, bytes);
  items.push({ path, kind: 'file', src, size: bytes.length, format });
}

const text = (path, body) => file(path, Buffer.from(body, 'utf8'));
const baseName = (rel) => rel.split('/').pop();

// ---------- Build ----------

const p = loadContent();
const page = p.page ?? {};
const contact = p.contact ?? {};

const contactLinks = [
  link('LinkedIn', plain(contact.linkedin)),
  link('GitHub', plain(contact.github)),
  link('Email', `mailto:${plain(contact.email)}`),
];

const papers = [];
for (const project of list(p.projects)) {
  const name = plain(project.shortName) || plain(project.name);
  const poster = pdfLink(`${name} poster`, project.poster);
  const paper = pdfLink(`${name} paper`, project.paperLink);
  if (poster) papers.push(poster);
  if (paper) papers.push(paper);
}

// About Me
text(['About Me.txt'], doc(
  `${plain(p.name)}\n${plain(page.eyebrow)}`,
  plain(page.heroHeadline),
  plain(p.summary),
  section('Roles', bullets(page.roles)),
  section('Looking for', [plain(page.lookingFor)]),
  section('At a glance', list(p.statistics).map((s) => `• ${plain(s.value)} ${plain(s.label)}: ${plain(s.detail)}`)),
  section('Education', list(p.qualifications).map((q) => `• ${plain(q.title)} (${plain(q.date)}). ${plain(q.detail)}`)),
));

// Skills, in the site's category order
const categories = [...new Set([...strings(page.categoryOrder), ...list(p.skills).map((s) => plain(s.category))])].filter(Boolean);
text(['Skills.txt'], doc(
  `Skills\n${plain(page.skillsSubtitle)}`,
  ...categories.map((category) => {
    const note = plain(page.skillCategoryNotes?.[category]);
    const lines = list(p.skills).filter((s) => plain(s.category) === category).map((s) => {
      const used = strings(s.appliedTo).join(', ');
      const projects = strings(s.projects).join(', ');
      return `• ${plain(s.name)}${s.learning ? ' (learning)' : ''}${used ? `: ${used}` : ''}${projects ? `. Used in ${projects}.` : ''}`;
    });
    return section(category, [...(note ? [note] : []), ...lines]);
  }),
));

// Experience
text(['Experience.txt'], doc(
  `Experience\n${plain(page.journey)}`,
  ...list(p.experience).map((job) => doc(
    `${plain(job.role)}\n${plain(job.company)}\n${plain(job.period)}`,
    section('What came of it', bullets(job.outcomes)),
    section('What I did', bullets(job.responsibilities)),
    strings(job.tools).length ? `Tools: ${strings(job.tools).join(', ')}` : '',
  ).trim()),
));

// Awards and travel; photos go in the Travel folder
const travel = list(p.internationalCurriculum).map((trip) => ({ trip, folder: plain(trip.location) }));
text(['Awards and Travel.txt'], doc(
  section('Awards', list(p.awards).map((a) => `• ${plain(a.title)}: ${plain(a.detail)}`)),
  'Studying and competing abroad\n-----------------------------',
  ...travel.map(({ trip, folder: name }) => doc(
    `${plain(trip.institution)}, ${plain(trip.location)}\n${plain(trip.period)}. ${plain(trip.focus)}`,
    section('What I did', bullets(trip.completed)),
    section(`Photos (in Travel/${name})`, list(trip.photos).map((ph) => `• ${readAsset(ph.image).name}: ${plain(ph.caption)}`)),
  ).trim()),
));

// Contact
text(['Contact.txt'], doc(
  plain(page.contactHeading),
  plain(page.contactText),
  section('Get in touch', [
    `• Email: ${plain(contact.email)}`,
    `• LinkedIn: ${contactLinks[0].url}`,
    `• GitHub: ${contactLinks[1].url}`,
  ]),
  section('Simple view', [`The same portfolio as a plain web page: ${SIMPLE_VIEW}`]),
  section('Posters and papers', papers.map((l) => `• ${l.label}: ${l.url}`)),
));

// Projects
folder(['Projects']);
const projectCards = []; // for the Welcome window's project cards and the Tour, featured first
for (const project of list(p.projects)) {
  const name = plain(project.name);
  const dir = folder(['Projects', name]);
  const cs = project.caseStudy ?? {};
  const images = list(project.images).filter((rel) => typeof rel === 'string');
  const extras = list(cs.resultImages).map((r) => r?.image).filter((rel) => typeof rel === 'string' && !images.includes(rel));
  const assets = new Map([...images, ...extras].map((rel) => [rel, readAsset(rel)]));
  const pictures = [
    ...images.map((rel, i) => [assets.get(rel).name, plain(list(project.imageDescriptions)[i])]),
    ...list(cs.resultImages).filter((r) => extras.includes(r?.image)).map((r) => [assets.get(r.image).name, `${plain(r.title)} ${plain(r.caption)}`.trim()]),
  ];
  const video = project.id === 'lite3' ? page.heroVideo : null;
  const code = [
    ...list(project.repositories).map((r) => link(plain(r.label), plain(r.url))),
    ...(project.links?.repository ? [link('Code', plain(project.links.repository))] : []),
  ];
  const projectPapers = [pdfLink('Poster', project.poster), pdfLink('Paper', project.paperLink)].filter(Boolean);
  const tech = project.technologies ?? {};

  text([...dir, 'Read Me.txt'], doc(
    `${name}\n${plain(project.meta)}`,
    plain(project.description),
    plain(project.fullDescription),
    section('At a glance', figures([...list(project.highlights), ...list(cs.facts)])),
    section('My role', bullets(cs.role)),
    section('Constraints', bullets(cs.constraints)),
    section('Decisions', bullets(cs.decisions)),
    section('Testing', bullets(cs.testing)),
    section('Results', figures(cs.results)),
    section('Outcome', bullets(cs.outcome)),
    section('What I would change', bullets(cs.iterations)),
    section('What I learned', bullets(cs.learnings)),
    section('Parts', list(project.components).map((c) => `• ${plain(c.name)}: ${plain(c.description)}`)),
    section('Tools', Object.entries(tech).map(([k, v]) => (strings(v).length ? `• ${k[0].toUpperCase()}${k.slice(1)}: ${strings(v).join(', ')}` : ''))),
    section('Code', code.map((l) => `• ${l.label}: ${l.url}`)),
    section('Poster and paper', projectPapers.map((l) => `• ${l.label}: ${l.url}`)),
    section('In this folder', [
      ...pictures.map(([file, caption]) => `• ${file}${caption ? `: ${caption}` : ''}`),
      ...(video ? [`• ${baseName(video.src)}: ${plain(video.caption)}`] : []),
    ]),
  ));
  for (const { name: fileName, bytes } of assets.values()) file([...dir, fileName], bytes);
  if (video) file([...dir, baseName(video.src)], readAsset(video.src).bytes);
  const card = {
    name,
    folder: name,
    blurb: blurb(project.description),
    meta: plain(project.meta),
    cover: images.length ? assets.get(images[0]).name : '',
    video: video ? baseName(video.src) : '',
  };
  if (project.featured === true) projectCards.unshift(card);
  else projectCards.push(card);
}

// Travel photos
folder(['Travel']);
for (const { trip, folder: name } of travel) {
  const dir = folder(['Travel', name]);
  for (const ph of list(trip.photos)) {
    const { name: fileName, bytes } = readAsset(ph.image);
    file([...dir, fileName], bytes);
  }
}

// ---------- Write ----------

const total = [...files.values()].reduce((n, b) => n + b.length, 0);
if (total > MAX_TOTAL) fail(`the portfolio is ${total} bytes; keep it under ${MAX_TOTAL}`);

const hash = createHash('sha256');
for (const item of items) hash.update(JSON.stringify(item));
for (const [src, bytes] of [...files].sort(([a], [b]) => (a < b ? -1 : 1))) hash.update(src).update(bytes);
const version = hash.digest('hex').slice(0, 16);

rmSync(OUT, { recursive: true, force: true });
for (const [src, bytes] of files) {
  mkdirSync(dirname(join(OUT, src)), { recursive: true });
  writeFileSync(join(OUT, src), bytes);
}
writeFileSync(join(OUT, 'manifest.json'), `{"version": ${JSON.stringify(version)}, "items": [\n${items.map((i) => JSON.stringify(i)).join(',\n')}\n]}\n`);

const photo = readFileSync(join(SRC, 'assets', 'resized', 'thumbs', 'Self Picture.jpg'));
writeFileSync(join(OUT, 'photo.jpg'), photo);

const profile = {
  name: plain(p.name),
  eyebrow: plain(page.eyebrow),
  headline: plain(page.heroHeadline),
  summary: plain(p.summary),
  lookingFor: plain(page.lookingFor),
  roles: strings(page.roles),
  statistics: list(p.statistics).map((s) => ({ value: plain(s.value), label: plain(s.label), detail: plain(s.detail) })),
  photo: 'portfolio/photo.jpg',
  links: contactLinks,
  simpleView: link('Simple view', SIMPLE_VIEW),
  papers,
  projects: projectCards,
};
mkdirSync(dirname(PROFILE), { recursive: true });
writeFileSync(PROFILE, JSON.stringify(profile, null, 2) + '\n');

process.stdout.write(`Portfolio ${version}: ${items.length} items, ${files.size} files, ${(total / 1024 / 1024).toFixed(2)} MB (+ photo ${photo.length} bytes).\n`);
