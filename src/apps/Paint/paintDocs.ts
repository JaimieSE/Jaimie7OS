import { create } from 'zustand';
import { useWindowStore } from '../../core/windows/windowStore';
import { clearRect, createBitmap, invertRect, UndoStack, type Bitmap } from './paintCore';
import { paintState } from './paintState';

/**
 * Each Paint window's picture and undo history. They live here, keyed by window id, not in window
 * data (which is for small, validated values). An entry is dropped when its window closes.
 */
export interface PaintDoc {
  bitmap: Bitmap;
  undo: UndoStack;
}

const docs = new Map<string, PaintDoc>();

/** Bumped whenever a window's picture changes, so its canvas redraws. */
export const usePaintRevisions = create<{ rev: Readonly<Record<string, number>> }>()(() => ({ rev: {} }));

export const getDoc = (windowId: string): PaintDoc | undefined => docs.get(windowId);

/** Redraws a window's canvas. */
export function touch(windowId: string) {
  usePaintRevisions.setState((s) => ({ rev: { ...s.rev, [windowId]: (s.rev[windowId] ?? 0) + 1 } }));
}

/** Gives a window a picture, with no undo history. */
export function setDoc(windowId: string, bitmap: Bitmap): PaintDoc {
  const doc = { bitmap, undo: new UndoStack() };
  docs.set(windowId, doc);
  touch(windowId);
  return doc;
}

/** A window's picture, creating a blank one of the given size if it has none. Safe to call while rendering: it doesn't notify. */
export function ensureDoc(windowId: string, width: number, height: number): PaintDoc {
  let doc = docs.get(windowId);
  if (!doc) {
    doc = { bitmap: createBitmap(width, height), undo: new UndoStack() };
    docs.set(windowId, doc);
  }
  return doc;
}

export function removeDoc(windowId: string) {
  if (!docs.delete(windowId)) return;
  usePaintRevisions.setState((s) => {
    const rev = { ...s.rev };
    delete rev[windowId];
    return { rev };
  });
}

/** How many pictures are held; for tests. */
export const docCount = () => docs.size;

// Drop pictures whose windows have closed (Close Window, Restart, Restore...).
useWindowStore.subscribe((s) => {
  if (docs.size === 0) return;
  const open = new Set(s.windows.map((w) => w.id));
  for (const id of [...docs.keys()]) if (!open.has(id)) removeDoc(id);
});

const findWindow = (windowId: string) => useWindowStore.getState().windows.find((w) => w.id === windowId);

/** Marks a window's picture changed after a stroke or command. */
export function markChanged(windowId: string) {
  const doc = docs.get(windowId);
  touch(windowId);
  if (findWindow(windowId)) useWindowStore.getState().setData(windowId, { dirty: true, canUndo: (doc?.undo.size ?? 0) > 0 });
}

/** Undo Paint: puts back the picture from before the last stroke or command. */
export function undoPaint(windowId: string) {
  const doc = docs.get(windowId);
  const before = doc?.undo.pop();
  if (!doc || !before) return;
  if (before.width === doc.bitmap.width && before.height === doc.bitmap.height) doc.bitmap.pixels.set(before.pixels);
  else doc.bitmap = before;
  useWindowStore.getState().setData(windowId, { selection: null });
  markChanged(windowId);
}

function onSelection(windowId: string, fn: (doc: PaintDoc, sel: NonNullable<ReturnType<typeof paintState>['selection']>) => void) {
  const win = findWindow(windowId);
  const doc = docs.get(windowId);
  if (!win || !doc) return;
  const sel = paintState(win.data).selection;
  if (!sel) return;
  doc.undo.push(doc.bitmap);
  fn(doc, sel);
  markChanged(windowId);
}

export const invertSelection = (windowId: string) => onSelection(windowId, (d, s) => invertRect(d.bitmap, s));
export const clearSelection = (windowId: string) => onSelection(windowId, (d, s) => clearRect(d.bitmap, s));
