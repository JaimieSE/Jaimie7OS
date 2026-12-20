import type { WindowData } from '../../core/applications/types';
import { formatSize, MAX_IMPORT_BYTES } from '../../core/filesystem/content';
import { useFsStore } from '../../core/filesystem/fsStore';
import { notify } from '../../core/notifications/notificationStore';
import { children, FsError, isInside, MAX_NAME, ROOT, TRASH } from '../../core/filesystem/tree';
import { useWindowStore } from '../../core/windows/windowStore';
import { attempt, showAlert } from '../../shell/Dialogs/alertStore';

export const UNTITLED = 'untitled';
export const NEW_FILE_NAME = 'untitled.txt';

export interface EditorState {
  fileId: string | null;
  /** null until the file's text has been read. A new document starts as ''. */
  text: string | null;
  dirty: boolean;
  title: string;
}

/** Reads a Text Editor window's data, which is untrusted: anything unexpected falls back to safe defaults. */
export function editorState(data: WindowData): EditorState {
  const fileId = typeof data.fileId === 'string' && data.fileId !== '' ? data.fileId : null;
  const text = typeof data.text === 'string' ? data.text : fileId === null ? '' : null;
  const title = typeof data.title === 'string' && data.title.trim() !== '' && data.title.length <= MAX_NAME ? data.title : UNTITLED;
  return { fileId, text, dirty: data.dirty === true && text !== null, title };
}

export type ReadResult = { ok: true; text: string } | { ok: false; message: string };

/** Reads a file as UTF-8 text. Anything that isn't a text document is refused with a message for the user. */
export async function readText(fileId: string): Promise<ReadResult> {
  const node = useFsStore.getState().tree[fileId];
  if (!node || node.kind !== 'file') return { ok: false, message: "This file can't be found." };
  const notText = { ok: false, message: `"${node.name}" isn't a text document.` } as const;
  if (node.format !== 'text') return notText;
  let bytes: Uint8Array;
  try {
    bytes = await useFsStore.getState().readFile(fileId);
  } catch (err) {
    console.warn('SEVEN OS:', err);
    return { ok: false, message: err instanceof FsError ? err.message : "This file can't be read." };
  }
  try {
    return { ok: true, text: new TextDecoder('utf-8', { fatal: true }).decode(bytes) };
  } catch {
    return notText;
  }
}

const findWindow = (windowId: string) => useWindowStore.getState().windows.find((w) => w.id === windowId);
const ok = (message: string, detail?: string) => showAlert({ message, detail, buttons: [{ label: 'OK', isDefault: true }] });

/** Where a new document is saved: Documents, or Seven HD if there is no Documents folder there. */
export function newDocumentFolder(): string {
  const docs = children(useFsStore.getState().tree, ROOT).find((n) => n.kind === 'folder' && n.name === 'Documents');
  return docs?.id ?? ROOT;
}

const saving = new Set<string>();

/**
 * File > Save. Only marks the window clean if the text didn't change while it was being written.
 * A new document is saved in Documents as `newName` (Code Editor passes a name for its language).
 */
export async function saveDocument(windowId: string, newName = NEW_FILE_NAME): Promise<void> {
  const win = findWindow(windowId);
  if (!win || saving.has(windowId)) return;
  const { fileId, text, title } = editorState(win.data);
  if (text === null) return;
  const bytes = new TextEncoder().encode(text);
  if (bytes.length > MAX_IMPORT_BYTES) {
    ok(`"${title}" is too big to save.`, `Text documents can't be bigger than ${formatSize(MAX_IMPORT_BYTES)}. Nothing was saved.`);
    return;
  }
  const tree = useFsStore.getState().tree;
  if (fileId !== null) {
    const node = tree[fileId];
    if (!node || node.kind !== 'file') {
      ok(`"${title}" can't be saved because its file no longer exists.`, 'Your text is still in the window.');
      return;
    }
    if (node.format !== 'text') {
      ok(`"${node.name}" isn't a text document, so it can't be saved here.`, 'Your text is still in the window.');
      return;
    }
    if (isInside(tree, fileId, TRASH)) {
      ok(`"${node.name}" is in the Trash, so it can't be saved.`, 'Put it away first, then save again. Your text is still in the window.');
      return;
    }
  }
  saving.add(windowId);
  try {
    const savedId = await attempt(async () => {
      if (fileId === null) {
        const folderId = newDocumentFolder();
        return useFsStore.getState().addFile(folderId, newName, bytes);
      }
      await useFsStore.getState().writeFile(fileId, bytes);
      return fileId;
    });
    const now = findWindow(windowId);
    if (savedId === undefined || !now) return;
    const name = useFsStore.getState().tree[savedId]?.name ?? title;
    useWindowStore.getState().setData(windowId, { fileId: savedId, title: name, dirty: editorState(now.data).text !== text });
    notify({ message: `"${name}" was saved.` });
  } finally {
    saving.delete(windowId);
  }
}

/** File > Revert to Saved…: asks, then reads the file again. */
export function confirmRevert(windowId: string) {
  const win = findWindow(windowId);
  if (!win) return;
  const { fileId, title } = editorState(win.data);
  if (fileId === null) return;
  showAlert({
    message: `Revert to the saved version of "${title}"?`,
    detail: 'Your changes will be lost.',
    buttons: [
      { label: 'Cancel' },
      {
        label: 'Revert',
        isDefault: true,
        action: () =>
          void readText(fileId).then((r) => {
            if (!r.ok) return ok(r.message);
            if (findWindow(windowId)) useWindowStore.getState().setData(windowId, { text: r.text, dirty: false });
          }),
      },
    ],
  });
}
