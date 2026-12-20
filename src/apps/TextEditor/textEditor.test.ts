import { editorState, UNTITLED } from './textEditor';

describe('editorState', () => {
  it('reads a new, empty document', () => {
    expect(editorState({})).toEqual({ fileId: null, text: '', dirty: false, title: UNTITLED });
  });

  it('reads an open file', () => {
    expect(editorState({ fileId: 'abc', text: 'hi', dirty: true, title: 'Notes.txt' })).toEqual({
      fileId: 'abc', text: 'hi', dirty: true, title: 'Notes.txt',
    });
  });

  it('waits for the text of a file that has not been read yet', () => {
    expect(editorState({ fileId: 'abc' })).toEqual({ fileId: 'abc', text: null, dirty: false, title: UNTITLED });
  });

  it('is never dirty before there is text', () => {
    expect(editorState({ fileId: 'abc', dirty: true }).dirty).toBe(false);
  });

  it('falls back to defaults for malformed data', () => {
    const hostile = { fileId: 42, text: { toString: () => 'x' }, dirty: 'yes', title: ['x'] };
    expect(editorState(hostile)).toEqual({ fileId: null, text: '', dirty: false, title: UNTITLED });
    expect(editorState({ fileId: '', text: null, dirty: 1 })).toEqual({ fileId: null, text: '', dirty: false, title: UNTITLED });
    expect(editorState({ fileId: null, text: 7 })).toMatchObject({ fileId: null, text: '' });
  });

  it('refuses empty and overlong titles', () => {
    expect(editorState({ title: '' }).title).toBe(UNTITLED);
    expect(editorState({ title: '   ' }).title).toBe(UNTITLED);
    expect(editorState({ title: 'x'.repeat(256) }).title).toBe(UNTITLED);
    expect(editorState({ title: 'x'.repeat(255) }).title).toBe('x'.repeat(255));
  });

  it('keeps markup in text and titles as plain strings', () => {
    const xss = '<img src=x onerror=alert(1)>';
    expect(editorState({ text: xss, title: xss })).toMatchObject({ text: xss, title: xss });
  });
});
