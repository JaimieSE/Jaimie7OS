import { registry } from '../../core/applications/registry';
import { MAX_IMPORT_BYTES, formatSize } from '../../core/filesystem/content';
import { useFsStore } from '../../core/filesystem/fsStore';
import { notify } from '../../core/notifications/notificationStore';
import { undoable } from '../../core/filesystem/undoStore';
import { downloadBytes, pickFiles } from '../../core/filesystem/hostFiles';
import { FsError, type FsNode } from '../../core/filesystem/tree';
import { useWindowStore } from '../../core/windows/windowStore';
import { attempt, showAlert } from '../../shell/Dialogs/alertStore';

const fs = () => useFsStore.getState();

/** Folders open in a new Finder window, as in System 7. Files open in the app registered for their extension. */
export function openItem(node: FsNode, view: unknown) {
  if (node.kind === 'folder') {
    const store = useWindowStore.getState();
    // As in System 7, an open folder comes to the front instead of opening twice.
    const existing = store.windows.find((w) => w.appId === 'finder' && w.data.folderId === node.id);
    if (existing) {
      if (existing.desktop !== store.currentDesktop) store.switchDesktop(existing.desktop);
      store.focus(existing.id);
      return;
    }
    store.open('finder', { folderId: node.id, view });
    return;
  }
  const app = registry.forFile(node.name);
  if (app) {
    useWindowStore.getState().open(app.id, { fileId: node.id });
    return;
  }
  showAlert({
    message: `There's no application that can open "${node.name}".`,
    detail: 'You can still export it to your computer with File > Export….',
    buttons: [{ label: 'OK', isDefault: true }],
  });
}

export const newFolder = (parentId: string) => attempt(() => undoable.createFolder(parentId));

/** File > Import…: copies files the user picks into a folder, after checking size and name. */
export const importInto = (folderId: string) =>
  attempt(async () => {
    const files = await pickFiles({ multiple: true });
    const problems: string[] = [];
    let imported = 0;
    for (const file of files) {
      if (file.size > MAX_IMPORT_BYTES) {
        problems.push(`"${file.name}" is ${formatSize(file.size)}; the limit is ${formatSize(MAX_IMPORT_BYTES)}.`);
        continue;
      }
      try {
        await fs().addFile(folderId, file.name, new Uint8Array(await file.arrayBuffer()));
        imported++;
      } catch (err) {
        if (!(err instanceof FsError)) throw err;
        problems.push(`"${file.name}": ${err.message}`);
      }
    }
    if (imported) notify({ message: `${imported} ${imported === 1 ? 'item' : 'items'} imported.`, detail: `Into "${fs().tree[folderId]?.name ?? 'Seven HD'}".` });
    if (problems.length) {
      showAlert({ message: `${problems.length} ${problems.length === 1 ? 'file' : 'files'} couldn't be imported.`, detail: problems.join(' '), buttons: [{ label: 'OK', isDefault: true }] });
    }
  });

/** File > Export…: saves a file's bytes to the host computer. */
export const exportItem = (node: FsNode) =>
  attempt(async () => {
    if (node.kind !== 'file') throw new FsError('Only files can be exported. To save everything, use Special > Back Up….');
    downloadBytes(node.name, await fs().readFile(node.id));
  });
