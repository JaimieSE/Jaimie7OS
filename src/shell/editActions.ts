import type { MenuItem } from '../core/applications/types';
import { copyTextToSystem, clipboardText, useClipboardStore } from '../core/clipboard/clipboardStore';
import { useFsStore } from '../core/filesystem/fsStore';
import { FsError, isInside, ROOT, TRASH } from '../core/filesystem/tree';
import { undoLabel, undoLast, useUndoStore, type UndoStep } from '../core/filesystem/undoStore';
import type { WindowState } from '../core/windows/windowStore';
import { useWindowStore } from '../core/windows/windowStore';
import { attempt, showAlert } from '../core/dialogs/alertStore';

/**
 * The Edit menu. What it acts on depends on focus:
 * - a text field: Cut, Copy, Paste and Clear work on its selected text;
 * - a Finder window: Cut, Copy and Paste work on items, and Undo reverses the last Finder change.
 * Text edits go through setRangeText plus an 'input' event, so React's onChange sees them as typing.
 */

export type TextField = HTMLInputElement | HTMLTextAreaElement;
const TEXT_INPUT_TYPES = ['text', 'search', 'url', 'tel', 'password'];

export function isTextField(el: unknown): el is TextField {
  if (el instanceof HTMLTextAreaElement) return !el.readOnly && !el.disabled;
  if (el instanceof HTMLInputElement) return TEXT_INPUT_TYPES.includes(el.type) && !el.readOnly && !el.disabled;
  return false;
}

/*
 * Choosing from a menu moves focus into the menu bar, so the last text field to have focus is remembered.
 * Focus going anywhere else (or nowhere) forgets it.
 */
let lastField: TextField | null = null;
const inMenuBar = (el: unknown) => el instanceof Element && el.closest('.s7-menubar') !== null;
if (typeof document !== 'undefined') {
  document.addEventListener('focusin', (e) => {
    if (isTextField(e.target)) lastField = e.target;
    else if (!inMenuBar(e.target)) lastField = null;
  }, true);
  document.addEventListener('focusout', (e) => {
    if (e.target === lastField && !e.relatedTarget) lastField = null;
  }, true);
}

/** The text field Edit commands should act on: the focused one, or the one focus left for the menu bar. Only in the active window. */
export function textTarget(active: WindowState | undefined): TextField | null {
  const focused = document.activeElement;
  const field = isTextField(focused) ? focused : lastField && inMenuBar(focused) && lastField.isConnected && isTextField(lastField) ? lastField : null;
  if (!field) return null;
  const windowId = field.closest('[data-window-id]')?.getAttribute('data-window-id');
  return windowId == null || windowId === active?.id ? field : null;
}

function selection(field: TextField): [number, number] {
  const start = field.selectionStart ?? 0;
  const end = field.selectionEnd ?? start;
  return start <= end ? [start, end] : [end, start];
}

export const selectedText = (field: TextField) => {
  const [start, end] = selection(field);
  return field.value.slice(start, end);
};

/** Replaces the selection as if typed: respects maxLength and tells React through an 'input' event. */
export function replaceSelection(field: TextField, text: string) {
  const [start, end] = selection(field);
  let insert = text;
  if (field.maxLength >= 0) {
    insert = insert.slice(0, Math.max(0, field.maxLength - (field.value.length - (end - start))));
    if (/[\uD800-\uDBFF]$/.test(insert)) insert = insert.slice(0, -1);
  }
  field.focus();
  field.setRangeText(insert, start, end, 'end');
  field.dispatchEvent(new Event('input', { bubbles: true }));
}

const tooBig = () => showAlert({ message: "That's too much text to copy.", detail: 'The clipboard holds up to 1 MB of text.', buttons: [{ label: 'OK', isDefault: true }] });

function copyText(field: TextField, cut: boolean) {
  const text = selectedText(field);
  if (!text) return;
  if (!useClipboardStore.getState().setText(text)) {
    tooBig();
    return;
  }
  copyTextToSystem(text);
  if (cut) replaceSelection(field, '');
  else field.focus();
}

function pasteText(field: TextField) {
  const text = clipboardText();
  if (text !== null) replaceSelection(field, text);
}

/* Finder. Its window data is untrusted, so every id is checked against the tree. */

function finderContext(active: WindowState | undefined) {
  if (active?.appId !== 'finder') return null;
  const tree = useFsStore.getState().tree;
  const folderId = typeof active.data.folderId === 'string' ? active.data.folderId : ROOT;
  if (tree[folderId]?.kind !== 'folder') return null;
  const sel = active.data.selected;
  const selected = typeof sel === 'string' && sel !== ROOT && sel !== TRASH && tree[sel]?.parentId === folderId ? sel : null;
  return { windowId: active.id, folderId, selected, inTrash: isInside(tree, folderId, TRASH) };
}

/** Clipboard items that still exist. */
function liveItems() {
  const c = useClipboardStore.getState().contents;
  if (c?.kind !== 'items') return null;
  const tree = useFsStore.getState().tree;
  const ids = c.ids.filter((id) => id !== ROOT && id !== TRASH && tree[id] !== undefined);
  return ids.length ? { ids, mode: c.mode } : null;
}

function copyItems(id: string, mode: 'copy' | 'cut') {
  useClipboardStore.getState().setItems([id], mode);
}

/** Paste into a Finder folder: cut items move there, copied items are duplicated. Undo reverses all of it. */
export const pasteItems = (windowId: string, folderId: string) =>
  attempt(async () => {
    const items = liveItems();
    if (!items) return;
    const fs = useFsStore.getState();
    if (isInside(fs.tree, folderId, TRASH)) throw new FsError("Items can't be pasted into the Trash.");
    const steps: UndoStep[] = [];
    let last: string | null = null;
    try {
      for (const id of items.ids) {
        if (items.mode === 'cut') {
          const before = useFsStore.getState().tree[id];
          if (!before?.parentId) continue;
          await useFsStore.getState().move(id, folderId);
          if (before.parentId !== folderId) {
            steps.push(isInside(useFsStore.getState().tree, before.parentId, TRASH)
              ? { op: 'trash', id, expectParent: folderId }
              : { op: 'move', id, toId: before.parentId, name: before.name, expectParent: folderId });
          }
          last = id;
        } else {
          last = await useFsStore.getState().copy(id, folderId);
          steps.push({ op: 'trash', id: last, expectParent: folderId });
        }
      }
    } finally {
      useUndoStore.getState().push({ label: 'Paste', steps });
    }
    // Cut items have moved, so pasting again would do nothing useful.
    if (items.mode === 'cut') useClipboardStore.getState().clear();
    if (last) useWindowStore.getState().setData(windowId, { selected: last, renaming: null });
  });

export const undoFinder = () => attempt(() => undoLast());

/** The Edit menu for the current focus and active window. */
export function editMenu(active: WindowState | undefined): MenuItem[] {
  const field = textTarget(active);
  if (field) {
    const hasSelection = selectedText(field) !== '';
    const canCopy = hasSelection && field.type !== 'password';
    return [
      // Typing is undone with the browser's own Undo (Ctrl+Z or Cmd+Z).
      { label: "Can't Undo", shortcut: '⌥Z', disabled: true },
      'separator',
      { label: 'Cut', shortcut: '⌥X', disabled: !canCopy, action: () => copyText(field, true) },
      { label: 'Copy', shortcut: '⌥C', disabled: !canCopy, action: () => copyText(field, false) },
      { label: 'Paste', shortcut: '⌥V', disabled: clipboardText() === null, action: () => pasteText(field) },
      { label: 'Clear', disabled: !hasSelection, action: () => replaceSelection(field, '') },
    ];
  }

  const finder = finderContext(active);
  const undo = finder || !active ? undoLabel() : null;
  const selected = finder?.selected ?? null;
  return [
    { label: undo ? `Undo ${undo}` : "Can't Undo", shortcut: '⌥Z', disabled: !undo, action: () => void undoFinder() },
    'separator',
    { label: 'Cut', shortcut: '⌥X', disabled: !selected, action: () => selected && copyItems(selected, 'cut') },
    { label: 'Copy', shortcut: '⌥C', disabled: !selected, action: () => selected && copyItems(selected, 'copy') },
    {
      label: 'Paste',
      shortcut: '⌥V',
      disabled: !finder || finder.inTrash || !liveItems(),
      action: () => finder && void pasteItems(finder.windowId, finder.folderId),
    },
    { label: 'Clear', disabled: true },
  ];
}
