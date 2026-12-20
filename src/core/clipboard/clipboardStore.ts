import { create } from 'zustand';

/**
 * The SEVEN OS clipboard: some text, or Finder items to copy or move.
 * It lives in memory only and is never stored. Item ids are just references:
 * whoever pastes must check each one against the filesystem first.
 */
export type ClipboardContents =
  | null
  | { kind: 'text'; text: string }
  | { kind: 'items'; ids: string[]; mode: 'copy' | 'cut' };

/** Text larger than this (in UTF-8 bytes) is refused rather than cut short. */
export const MAX_CLIPBOARD_BYTES = 1024 * 1024;
export const MAX_CLIPBOARD_ITEMS = 1000;
const ID_PATTERN = /^[0-9a-f-]{36}$/;

interface ClipboardStore {
  contents: ClipboardContents;
  /** False (and the clipboard unchanged) if the text is too large. */
  setText: (text: string) => boolean;
  /** Keeps only well-formed, distinct item ids. Seven HD and the Trash can't go on the clipboard. False if none are left. */
  setItems: (ids: readonly unknown[], mode: 'copy' | 'cut') => boolean;
  clear: () => void;
}

export const textFits = (text: string) =>
  text.length <= MAX_CLIPBOARD_BYTES && new TextEncoder().encode(text).length <= MAX_CLIPBOARD_BYTES;

export const useClipboardStore = create<ClipboardStore>()((set) => ({
  contents: null,
  setText(text) {
    if (typeof text !== 'string' || !textFits(text)) return false;
    set({ contents: { kind: 'text', text } });
    return true;
  },
  setItems(ids, mode) {
    if (mode !== 'copy' && mode !== 'cut') return false;
    const clean = [...new Set(ids.filter((id): id is string => typeof id === 'string' && ID_PATTERN.test(id)))].slice(0, MAX_CLIPBOARD_ITEMS);
    if (clean.length === 0) return false;
    set({ contents: { kind: 'items', ids: clean, mode } });
    return true;
  },
  clear: () => set({ contents: null }),
}));

/** The clipboard's text, or null if it holds something else. */
export function clipboardText(): string | null {
  const c = useClipboardStore.getState().contents;
  return c?.kind === 'text' && typeof c.text === 'string' ? c.text : null;
}

/**
 * Also puts text on the computer's own clipboard, so it can be pasted outside SEVEN OS.
 * Call this only while handling a user action (a menu choice or shortcut): browsers allow the write then
 * without asking. SEVEN OS never reads the system clipboard, so there is never a permission prompt.
 * Failures (no clipboard API, an insecure page, a refusal) are ignored: the SEVEN OS clipboard still has the text.
 */
export function copyTextToSystem(text: string): void {
  try {
    const nav = globalThis.navigator as (Navigator & { userActivation?: { isActive: boolean } }) | undefined;
    if (!nav?.clipboard?.writeText || typeof text !== 'string' || !textFits(text)) return;
    if (nav.userActivation && !nav.userActivation.isActive) return;
    void nav.clipboard.writeText(text).catch(() => undefined);
  } catch {
    // Some browsers throw synchronously when the page isn't allowed to write; nothing to do.
  }
}
