import { MAX_IMPORT_BYTES } from '../core/filesystem/content';
import { FsError } from '../core/filesystem/tree';
import { ManifestError, MAX_DEPTH, MAX_ITEMS, MAX_TOTAL_BYTES, parseManifest } from './manifest';
import shipped from '../../public/portfolio/manifest.json';

const file = (path: string[], extra: Record<string, unknown> = {}) => ({ path, kind: 'file', src: 'files/a.txt', size: 10, format: 'text', ...extra });
const valid = () => ({
  version: '0123456789abcdef',
  items: [
    file(['About Me.txt']),
    { path: ['Projects'], kind: 'folder' },
    { path: ['Projects', 'Lite3'], kind: 'folder' },
    file(['Projects', 'Lite3', 'Read Me.txt'], { src: 'files/projects/lite3/read-me.txt' }),
    file(['Projects', 'Lite3', 'map.png'], { src: 'files/projects/lite3/map.png', format: 'png' }),
    file(['Projects', 'Lite3', 'photo.JPG'], { src: 'files/p.jpg', format: 'jpeg' }),
    file(['Projects', 'Lite3', 'stairs.mp4'], { src: 'files/s.mp4', format: 'mp4' }),
  ],
});
const withItem = (item: unknown) => ({ ...valid(), items: [...valid().items, item] });

describe('parseManifest', () => {
  it('accepts a well-formed list', () => {
    const m = parseManifest(valid());
    expect(m.version).toBe('0123456789abcdef');
    expect(m.items).toHaveLength(7);
    expect(m.items[3]).toEqual({ path: ['Projects', 'Lite3', 'Read Me.txt'], kind: 'file', src: 'files/projects/lite3/read-me.txt', size: 10, format: 'text' });
  });

  it('accepts the manifest this site ships', () => {
    const m = parseManifest(shipped);
    expect(m.items.some((i) => i.path.join('/') === 'Projects')).toBe(true);
  });

  it('drops unknown fields', () => {
    const m = parseManifest(withItem({ path: ['Extra'], kind: 'folder', evil: '<script>' }));
    expect(m.items.at(-1)).toEqual({ path: ['Extra'], kind: 'folder' });
  });

  it('reports problems as messages for the user', () => {
    expect(() => parseManifest(null)).toThrow(ManifestError);
    expect(new ManifestError('x')).toBeInstanceOf(FsError);
  });

  it.each([null, 'text', 42, [], { items: [] }, { version: 'v1', items: [] }, { version: '0123456789abcdef' }, { version: '0123456789abcdef', items: {} }])(
    'refuses malformed input %j',
    (input) => expect(() => parseManifest(input)).toThrow(ManifestError),
  );

  it.each([
    ['a parent folder name', ['..']],
    ['a dot', ['.']],
    ['a slash', ['a/b']],
    ['a control character', ['a\u0000b']],
    ['a newline', ['a\nb']],
    ['an empty name', ['']],
    ['spaces that would be trimmed', [' x ']],
    ['a too-long name', ['x'.repeat(256)]],
    ['an empty path', []],
    ['a non-string name', [42]],
    ['a path that is too deep', Array.from({ length: MAX_DEPTH + 1 }, (_, i) => `d${i}`)],
  ])('refuses %s', (_label, path) => {
    expect(() => parseManifest(withItem({ path, kind: 'folder' }))).toThrow(ManifestError);
  });

  it.each([
    ['../ in the location', { src: '../secret.txt' }],
    ['an absolute location', { src: '/etc/passwd' }],
    ['another origin', { src: 'https://example.com/a.txt' }],
    ['a protocol-relative location', { src: '//example.com/a.txt' }],
    ['a hidden segment', { src: 'files/.hidden' }],
    ['a dot-dot segment', { src: 'files/../../x.txt' }],
    ['a query string', { src: 'files/a.txt?x=1' }],
    ['a backslash', { src: 'files\\a.txt' }],
    ['a missing location', { src: undefined }],
    ['a huge size', { size: MAX_IMPORT_BYTES + 1 }],
    ['a negative size', { size: -1 }],
    ['a fractional size', { size: 1.5 }],
    ['a string size', { size: '10' }],
    ['an infinite size', { size: Infinity }],
    ['a format that isn\'t allowed', { format: 'binary' }],
    ['an SVG', { format: 'svg' }],
    ['a prototype key as format', { format: 'constructor' }],
    ['a format that doesn\'t match the name', { format: 'png' }],
    ['a bad kind', { kind: 'link' }],
  ])('refuses a file with %s', (_label, extra) => {
    expect(() => parseManifest(withItem(file(['x.txt'], extra)))).toThrow(ManifestError);
  });

  it('refuses names that differ only in case', () => {
    expect(() => parseManifest(withItem(file(['about me.TXT'])))).toThrow(ManifestError);
  });

  it('refuses an item whose folder is not listed first', () => {
    expect(() => parseManifest(withItem(file(['Nowhere', 'a.txt'])))).toThrow(ManifestError);
    expect(() => parseManifest(withItem(file(['About Me.txt', 'a.txt'])))).toThrow(ManifestError);
  });

  it('refuses too many items or too many bytes', () => {
    const many = Array.from({ length: MAX_ITEMS + 1 }, (_, i) => ({ path: [`f${i}`], kind: 'folder' }));
    expect(() => parseManifest({ ...valid(), items: many })).toThrow(ManifestError);
    const count = Math.ceil(MAX_TOTAL_BYTES / MAX_IMPORT_BYTES) + 1;
    const big = Array.from({ length: count }, (_, i) => file([`f${i}.txt`], { size: MAX_IMPORT_BYTES }));
    expect(() => parseManifest({ ...valid(), items: big })).toThrow(ManifestError);
  });
});
