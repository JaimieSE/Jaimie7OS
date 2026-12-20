import { registry } from '../core/applications/registry';
import type { MenuItem } from '../core/applications/types';
import { makeBackup, MAX_BACKUP_BYTES, parseBackup, restoreBackup } from '../core/backup';
import { useClipboardStore } from '../core/clipboard/clipboardStore';
import { useFsStore } from '../core/filesystem/fsStore';
import { notify } from '../core/notifications/notificationStore';
import { useUndoStore } from '../core/filesystem/undoStore';
import { downloadBytes, pickFiles } from '../core/filesystem/hostFiles';
import { children, FsError, TRASH } from '../core/filesystem/tree';
import { useSettingsStore } from '../core/settings/settingsStore';
import { useWindowStore } from '../core/windows/windowStore';
import { useDesktopStore } from './Desktop/desktopStore';
import { DESKTOP_ITEMS, type DesktopItem } from './Desktop/desktopItems';
import { attempt, showAlert } from '../core/dialogs/alertStore';

/** Windows whose app reports unsaved changes. */
export function unsavedWindows() {
  return useWindowStore.getState().windows.filter((w) => registry.get(w.appId)?.hasUnsavedChanges?.(w.data));
}

/** Closes a window, asking first if its app reports unsaved changes. Close box and Close Window both use this. */
export function requestClose(id: string) {
  const win = useWindowStore.getState().windows.find((w) => w.id === id);
  if (!win) return;
  const app = registry.get(win.appId);
  if (!app?.hasUnsavedChanges?.(win.data)) {
    useWindowStore.getState().close(id);
    return;
  }
  const title = app.title?.(win.data) ?? app.name;
  showAlert({
    message: `Close "${title}" without saving?`,
    detail: 'Your changes will be lost.',
    buttons: [
      { label: 'Cancel', isDefault: true },
      { label: "Don't Save", action: () => useWindowStore.getState().close(id) },
    ],
  });
}

export const openItem = (item: DesktopItem) => useWindowStore.getState().open(item.appId, item.data);
export const openApp = (appId: string) => useWindowStore.getState().open(appId);

export function openSelectedIcon() {
  const item = DESKTOP_ITEMS.find((d) => d.id === useDesktopStore.getState().selectedIcon);
  if (item) openItem(item);
}

/** Special > Clean Up: puts every icon back in its default place. */
export const cleanUpDesktop = () => useSettingsStore.getState().update({ iconPositions: {} });

const UNSAVED_DETAIL = (n: number) => `${n === 1 ? 'A document has' : `${n} documents have`} unsaved changes, which will be lost.`;

export function restart() {
  const unsaved = unsavedWindows().length;
  showAlert({
    message: 'Restart SEVEN OS?',
    detail: unsaved ? UNSAVED_DETAIL(unsaved) : 'All open windows will close. Your settings are kept.',
    buttons: [
      { label: 'Cancel', isDefault: unsaved > 0 },
      {
        label: 'Restart',
        isDefault: unsaved === 0,
        action: () => {
          useWindowStore.getState().closeAll();
          useDesktopStore.getState().select(null);
          useDesktopStore.getState().setPhase('starting');
          setTimeout(() => useDesktopStore.getState().setPhase('running'), 900);
        },
      },
    ],
  });
}

export function shutDown() {
  const unsaved = unsavedWindows().length;
  if (unsaved) {
    showAlert({
      message: 'Shut down SEVEN OS?',
      detail: UNSAVED_DETAIL(unsaved),
      buttons: [{ label: 'Cancel', isDefault: true }, { label: 'Shut Down', action: forceShutDown }],
    });
    return;
  }
  forceShutDown();
}

function forceShutDown() {
  useWindowStore.getState().closeAll();
  useDesktopStore.getState().select(null);
  useDesktopStore.getState().setPhase('shut-down');
}

export const desktopContextItems = (): MenuItem[] => [
  { label: 'Clean Up Desktop', action: cleanUpDesktop },
  { label: 'Change Desktop Pattern…', action: () => openApp('control-panels') },
  'separator',
  { label: 'About SEVEN OS', action: () => openApp('about') },
];

export function confirmEmptyTrash() {
  const count = children(useFsStore.getState().tree, TRASH).length;
  if (count === 0) return;
  showAlert({
    message: `The Trash contains ${count} ${count === 1 ? 'item' : 'items'}. Remove ${count === 1 ? 'it' : 'them'} permanently?`,
    detail: "This can't be undone.",
    buttons: [{ label: 'Cancel' }, { label: 'Empty Trash', isDefault: true, action: () => void attempt(async () => {
      await useFsStore.getState().emptyTrash();
      useUndoStore.getState().clear();
      notify({ message: 'The Trash has been emptied.' });
    }) }],
  });
}

/** Special > Back Up…: every file, folder and setting as one file on the host computer. */
export const backUp = () =>
  attempt(async () => {
    const name = `SEVEN OS backup ${new Date().toISOString().slice(0, 10)}.json`;
    downloadBytes(name, await makeBackup());
    notify({ message: 'Backup saved.', detail: name });
  });

/** Special > Restore…: checks the whole backup first, then asks before replacing anything. */
export const restoreFromBackup = () =>
  attempt(async () => {
    const [file] = await pickFiles({ accept: '.json,application/json' });
    if (!file) return;
    if (file.size > MAX_BACKUP_BYTES) throw new FsError('That file is too big to be a SEVEN OS backup.');
    const backup = parseBackup(await file.text());
    const files = Object.values(backup.tree).filter((n) => n.kind === 'file').length;
    showAlert({
      message: 'Replace everything with this backup?',
      detail: `All files, folders and settings in SEVEN OS will be replaced by the backup's ${files} ${files === 1 ? 'file' : 'files'}. This can't be undone.`,
      buttons: [
        { label: 'Cancel' },
        {
          label: 'Replace',
          isDefault: true,
          action: () =>
            void attempt(async () => {
              await restoreBackup(backup);
              useUndoStore.getState().clear();
              useClipboardStore.getState().clear();
              useWindowStore.getState().closeAll();
              showAlert({ message: 'The backup was restored.', buttons: [{ label: 'OK', isDefault: true }] });
            }),
        },
      ],
    });
  });
