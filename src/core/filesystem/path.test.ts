import { isValidName, joinPath, parsePath } from './path';

describe('virtual paths', () => {
  it('parses absolute paths and collapses repeated slashes', () => {
    expect(parsePath('/')).toEqual([]);
    expect(parsePath('/Documents//Welcome/')).toEqual(['Documents', 'Welcome']);
  });

  it.each([undefined, 42, '', 'relative/path', '/a/../b', '/./a', '/a\u0000b', '/a\nb', '/' + 'a/'.repeat(65)])('rejects %j', (p) => {
    expect(parsePath(p)).toBeNull();
  });

  it('validates names', () => {
    expect(isValidName('Story ideas')).toBe(true);
    expect(isValidName('<img src=x onerror=alert(1)>')).toBe(true); // allowed as a name; always rendered as text
    expect(isValidName('a/b')).toBe(false);
    expect(isValidName('x'.repeat(256))).toBe(false);
  });

  it('joins segments back into a path', () => {
    expect(joinPath(['Documents', 'Welcome'])).toBe('/Documents/Welcome');
  });
});
