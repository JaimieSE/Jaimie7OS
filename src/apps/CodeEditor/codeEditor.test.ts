import { caretPosition, codeState, DEFAULT_LANGUAGE, indentSelection, newFileName, newlineWithIndent } from './codeEditor';
import { CODE_FILE_TYPES, isLanguage, languageForName } from './languages';

describe('languageForName', () => {
  it('works out the language from the extension, ignoring case', () => {
    expect(languageForName('app.TS')).toBe('typescript');
    expect(languageForName('a.b.mjs')).toBe('javascript');
    expect(languageForName('index.HTM')).toBe('html');
    expect(languageForName('logo.svg')).toBe('xml');
    expect(languageForName('ci.yml')).toBe('yaml');
    expect(languageForName('run.sh')).toBe('shell');
  });

  it('falls back to plain text for unknown, missing or hostile extensions', () => {
    for (const name of ['notes.txt', 'Makefile', '.js', 'x.', 'x.constructor', 'x.__proto__', 'x.toString', '']) expect(languageForName(name)).toBe('plain');
  });

  it('opens the code file types but leaves txt to Text Editor', () => {
    expect(CODE_FILE_TYPES).toEqual(expect.arrayContaining(['js', 'mjs', 'cjs', 'ts', 'tsx', 'jsx', 'json', 'css', 'html', 'htm', 'md', 'py', 'sh', 'yml', 'yaml', 'xml', 'svg']));
    expect(CODE_FILE_TYPES).not.toContain('txt');
  });

  it('isLanguage accepts only known language ids', () => {
    expect(isLanguage('python')).toBe(true);
    for (const v of ['Python', 'constructor', '', null, 1, {}]) expect(isLanguage(v)).toBe(false);
  });
});

describe('codeState', () => {
  it('defaults a new document to JavaScript, unwrapped', () => {
    expect(codeState({})).toEqual({ fileId: null, text: '', dirty: false, title: 'untitled', language: DEFAULT_LANGUAGE, wrap: false });
  });

  it('uses the chosen language, else the file name', () => {
    expect(codeState({ fileId: 'f', title: 'a.py' }).language).toBe('python');
    expect(codeState({ fileId: 'f', title: 'a.py', language: 'yaml' }).language).toBe('yaml');
    expect(codeState({ language: 'css' }).language).toBe('css');
  });

  it('ignores malformed data', () => {
    const s = codeState({ fileId: 5, text: ['x'], dirty: 'yes', title: '', language: 'evil', wrap: 'true' });
    expect(s).toEqual({ fileId: null, text: '', dirty: false, title: 'untitled', language: 'javascript', wrap: false });
    expect(codeState({ fileId: 'f', title: 'x'.repeat(1000) }).title).toBe('untitled');
  });

  it('names new documents for their language', () => {
    expect(newFileName('javascript')).toBe('untitled.js');
    expect(newFileName('python')).toBe('untitled.py');
    expect(newFileName('plain')).toBe('untitled.txt');
  });
});

describe('caretPosition', () => {
  it('gives 1-based line and column', () => {
    expect(caretPosition('', 0)).toEqual({ line: 1, column: 1 });
    expect(caretPosition('ab\ncd', 4)).toEqual({ line: 2, column: 2 });
    expect(caretPosition('ab\n', 3)).toEqual({ line: 2, column: 1 });
    expect(caretPosition('ab\ncd', 2)).toEqual({ line: 1, column: 3 });
  });

  it('counts an emoji as one column', () => {
    expect(caretPosition('😀x', 3)).toEqual({ line: 1, column: 3 });
  });

  it('clamps positions out of range', () => {
    expect(caretPosition('ab', 99)).toEqual({ line: 1, column: 3 });
    expect(caretPosition('ab', -5)).toEqual({ line: 1, column: 1 });
    expect(caretPosition('ab', Number.NaN)).toEqual({ line: 1, column: 1 });
  });
});

describe('newlineWithIndent', () => {
  it("keeps the line's leading spaces and tabs", () => {
    expect(newlineWithIndent('  if (x) {', 10)).toBe('\n  ');
    expect(newlineWithIndent('a\n\t  b', 6)).toBe('\n\t  ');
    expect(newlineWithIndent('none', 4)).toBe('\n');
    expect(newlineWithIndent('', 0)).toBe('\n');
  });

  it('only counts indentation before the caret', () => {
    expect(newlineWithIndent('    x', 2)).toBe('\n  ');
  });
});

describe('indentSelection', () => {
  it('inserts two spaces in place of a selection on one line', () => {
    expect(indentSelection('abc', 1, 1)).toEqual({ from: 1, to: 1, insert: '  ', select: false });
    expect(indentSelection('abc', 0, 2)).toEqual({ from: 0, to: 2, insert: '  ', select: false });
  });

  it('indents every line of a selection that spans lines', () => {
    expect(indentSelection('ab\ncd\nef', 1, 4)).toEqual({ from: 0, to: 4, insert: '  ab\n  c', select: true });
  });

  it('leaves out a line the selection only touches at its start', () => {
    expect(indentSelection('ab\ncd', 0, 3)).toEqual({ from: 0, to: 2, insert: '  ab', select: true });
  });
});
