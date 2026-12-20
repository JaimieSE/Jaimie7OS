import { clipboardText, copyTextToSystem, MAX_CLIPBOARD_BYTES, MAX_CLIPBOARD_ITEMS, useClipboardStore } from './clipboardStore';

const ID = (n: number) => `00000000-0000-0000-0000-${n.toString(16).padStart(12, '0')}`;
const store = () => useClipboardStore.getState();

beforeEach(() => store().clear());
afterEach(() => vi.unstubAllGlobals());

describe('clipboard store', () => {
  it('starts empty', () => {
    expect(store().contents).toBeNull();
    expect(clipboardText()).toBeNull();
  });

  it('holds text, including empty text and markup, as plain data', () => {
    expect(store().setText('<b>hi</b>')).toBe(true);
    expect(store().contents).toEqual({ kind: 'text', text: '<b>hi</b>' });
    expect(clipboardText()).toBe('<b>hi</b>');
    expect(store().setText('')).toBe(true);
    expect(clipboardText()).toBe('');
  });

  it('accepts text of exactly 1 MB and refuses more, keeping what it had', () => {
    store().setText('keep');
    expect(store().setText('a'.repeat(MAX_CLIPBOARD_BYTES))).toBe(true);
    store().setText('keep');
    expect(store().setText('a'.repeat(MAX_CLIPBOARD_BYTES + 1))).toBe(false);
    // Multi-byte characters count by their UTF-8 size.
    expect(store().setText('é'.repeat(MAX_CLIPBOARD_BYTES / 2 + 1))).toBe(false);
    expect(clipboardText()).toBe('keep');
  });

  it('refuses text that is not a string', () => {
    expect(store().setText(42 as unknown as string)).toBe(false);
    expect(store().contents).toBeNull();
  });

  it('holds items, keeping only distinct well-formed ids', () => {
    expect(store().setItems([ID(1), ID(1), 'root', 'trash', '../x', 7, null, ID(2)], 'cut')).toBe(true);
    expect(store().contents).toEqual({ kind: 'items', ids: [ID(1), ID(2)], mode: 'cut' });
    expect(clipboardText()).toBeNull();
  });

  it('refuses an item list with nothing valid in it, or a bad mode', () => {
    store().setText('keep');
    expect(store().setItems([], 'copy')).toBe(false);
    expect(store().setItems(['root', 'nope'], 'copy')).toBe(false);
    expect(store().setItems([ID(1)], 'move' as 'copy')).toBe(false);
    expect(clipboardText()).toBe('keep');
  });

  it('caps the number of items', () => {
    store().setItems(Array.from({ length: MAX_CLIPBOARD_ITEMS + 5 }, (_, i) => ID(i + 1)), 'copy');
    const c = store().contents;
    expect(c?.kind === 'items' && c.ids.length).toBe(MAX_CLIPBOARD_ITEMS);
  });

  it('is never written to storage', async () => {
    const { db } = await import('../persistence/db');
    store().setText('secret');
    expect(await db.kv.toArray()).toEqual([]);
  });
});

describe('copyTextToSystem', () => {
  it('writes text to the system clipboard and never reads it', () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    const readText = vi.fn();
    vi.stubGlobal('navigator', { clipboard: { writeText, readText } });
    copyTextToSystem('hello');
    expect(writeText).toHaveBeenCalledWith('hello');
    expect(readText).not.toHaveBeenCalled();
  });

  it('ignores a refused write', async () => {
    const writeText = vi.fn().mockRejectedValue(new Error('NotAllowedError'));
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    expect(() => copyTextToSystem('x')).not.toThrow();
    await Promise.resolve();
  });

  it('ignores a write that throws straight away, or a missing clipboard API', () => {
    vi.stubGlobal('navigator', { clipboard: { writeText: () => { throw new Error('nope'); } } });
    expect(() => copyTextToSystem('x')).not.toThrow();
    vi.stubGlobal('navigator', {});
    expect(() => copyTextToSystem('x')).not.toThrow();
  });

  it('does nothing without a user gesture where the browser reports one', () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { clipboard: { writeText }, userActivation: { isActive: false } });
    copyTextToSystem('x');
    expect(writeText).not.toHaveBeenCalled();
  });

  it('does not send text over the clipboard limit', () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    copyTextToSystem('a'.repeat(MAX_CLIPBOARD_BYTES + 1));
    expect(writeText).not.toHaveBeenCalled();
  });
});
