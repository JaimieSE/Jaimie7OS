import { MAX_PROJECTS, parseProfile, PROFILE, safeUrl } from './profile';

describe('safeUrl', () => {
  it.each([
    ['https://github.com/JaimieSE', 'https://github.com/JaimieSE'],
    ['https://jaimiese.github.io/JaimiePort/assets/30.007%20paper.pdf', 'https://jaimiese.github.io/JaimiePort/assets/30.007%20paper.pdf'],
    ['mailto:someone@example.com', 'mailto:someone@example.com'],
  ])('allows %s', (input, output) => expect(safeUrl(input)).toBe(output));

  it.each([
    'javascript:alert(1)',
    'JavaScript:alert(1)',
    ' javascript:alert(1)',
    'java\tscript:alert(1)',
    'data:text/html,<script>alert(1)</script>',
    'vbscript:msgbox(1)',
    'http://example.com/',
    'file:///etc/passwd',
    'blob:https://example.com/x',
    'ftp://example.com/',
    '//example.com/',
    '/relative',
    'https://user:pass@example.com/',
    'mailto:a@b.com?subject=x&body=y',
    'mailto:not-an-address',
    'mailto:a@b.com,c@d.com/x',
    '',
    'https://' + 'a'.repeat(3000) + '.com',
  ])('refuses %j', (input) => expect(safeUrl(input)).toBeNull());

  it.each([null, undefined, 42, {}, ['https://a.com']])('refuses non-strings (%j)', (input) => expect(safeUrl(input)).toBeNull());
});

describe('parseProfile', () => {
  it('drops links with unsafe schemes and keeps safe ones', () => {
    const p = parseProfile({
      name: 'A',
      links: [{ label: 'Bad', url: 'javascript:alert(1)' }, { label: 'Good', url: 'https://example.com/' }, { label: '', url: 'https://x.com/' }, 'junk'],
      simpleView: { label: 'Simple', url: 'data:text/html,hi' },
      papers: [{ label: 'Paper', url: 'mailto:a@b.com' }],
    });
    expect(p.links).toEqual([{ label: 'Good', url: 'https://example.com/' }]);
    expect(p.simpleView).toBeNull();
    expect(p.papers).toEqual([{ label: 'Paper', url: 'mailto:a@b.com' }]);
  });

  it('falls back to empty values for malformed input', () => {
    const p = parseProfile('nonsense');
    expect(p).toMatchObject({ name: '', roles: [], statistics: [], links: [], papers: [], photo: '', simpleView: null, projects: [] });
    expect(parseProfile({ projects: 'x' }).projects).toEqual([]);
  });

  it('keeps projects with a name and a valid folder name, and blanks bad file names', () => {
    const good = { name: 'Robot', folder: 'Robot', blurb: 'B', meta: 'M', cover: 'a.png', video: 'v.mp4' };
    const p = parseProfile({
      projects: [
        good,
        { ...good, name: '' },
        { ...good, folder: '../x' },
        { ...good, folder: 'a/b' },
        { ...good, folder: '..' },
        { ...good, folder: 'bad\u0000name' },
        { ...good, folder: 42 },
        { ...good, name: 'Two', folder: 'Two', cover: '../../etc/passwd', video: 'a/b.mp4' },
        { ...good, name: 'Three', folder: 'Three', cover: ' x.png', video: 7, blurb: 'b'.repeat(1000), meta: null },
        null,
        'junk',
      ],
    });
    expect(p.projects).toEqual([
      good,
      { ...good, name: 'Two', folder: 'Two', cover: '', video: '' },
      { name: 'Three', folder: 'Three', cover: '', video: '', blurb: 'b'.repeat(300), meta: '' },
    ]);
  });

  it(`keeps at most ${MAX_PROJECTS} projects`, () => {
    const projects = Array.from({ length: 50 }, (_, i) => ({ name: `P${i}`, folder: `P${i}` }));
    expect(parseProfile({ projects }).projects).toHaveLength(MAX_PROJECTS);
  });

  it.each(['../secret.jpg', '/photo.jpg', 'https://example.com/a.jpg', '//example.com/a.jpg', 'portfolio/.x', 'a b.jpg'])('refuses the photo path %j', (photo) => {
    expect(parseProfile({ photo }).photo).toBe('');
  });

  it('has the shipped profile, with only https: and mailto: links', () => {
    expect(PROFILE.name).toBe('Jaimie Ngu');
    expect(PROFILE.statistics).toHaveLength(4);
    expect(PROFILE.photo).toBe('portfolio/photo.jpg');
    for (const l of [...PROFILE.links, ...PROFILE.papers, PROFILE.simpleView!]) expect(l.url).toMatch(/^(https:\/\/|mailto:)/);
    // The featured project comes first, with its video.
    expect(PROFILE.projects.map((p) => p.name)).toEqual(['Lite3 Autonomous Rescue Robot', 'DalLegs', 'The Hive', 'Colonoscopy Antenna Design', 'Induction Motor Speed Control', 'PDFbot']);
    expect(PROFILE.projects[0]).toMatchObject({ folder: 'Lite3 Autonomous Rescue Robot', video: 'lite3-stairs.mp4', cover: 'dashboard-live-view-simulator.png' });
    for (const p of PROFILE.projects) expect(p.blurb.length).toBeLessThanOrEqual(200);
  });
});
