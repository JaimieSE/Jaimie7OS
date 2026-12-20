import { parseProfile, PROFILE, safeUrl } from './profile';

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
    expect(p).toMatchObject({ name: '', roles: [], statistics: [], links: [], papers: [], photo: '', simpleView: null });
  });

  it.each(['../secret.jpg', '/photo.jpg', 'https://example.com/a.jpg', '//example.com/a.jpg', 'portfolio/.x', 'a b.jpg'])('refuses the photo path %j', (photo) => {
    expect(parseProfile({ photo }).photo).toBe('');
  });

  it('has the shipped profile, with only https: and mailto: links', () => {
    expect(PROFILE.name).toBe('Jaimie Ngu');
    expect(PROFILE.statistics).toHaveLength(4);
    expect(PROFILE.photo).toBe('portfolio/photo.jpg');
    for (const l of [...PROFILE.links, ...PROFILE.papers, PROFILE.simpleView!]) expect(l.url).toMatch(/^(https:\/\/|mailto:)/);
  });
});
