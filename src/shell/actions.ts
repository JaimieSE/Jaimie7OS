import type { MenuItem } from '../core/applications/types';
import { makeBackup, MAX_BACKUP_BYTES, parseBackup, restoreBackup } from '../core/backup';
import { useFsStore } from '../core/filesystem/fsStore';
import { downloadBytes, pickFiles } from '../core/filesystem/hostFiles';
import { children, FsError, TRASH } from '../core/filesystem/tree';
import { useSettingsStore } from '../core/settings/settingsStore';
import { useWindowStore } from '../core/windows/windowStore';
import { useDesktopStore } from './Desktop/desktopStore';
import { DESKTOP_ITEMS, type DesktopItem } from './Desktop/desktopItems';
import { attempt, showAlert } from './Dialogs/alertStore';

export const openItem = (item: DesktopItem) => useWindowStore.getState().open(item.appId, item.data);
export const openApp = (appId: string) => useWindowStore.getState().open(appId);

export function openSelectedIcon() {
  const item = DESKTOP_ITEMS.find((d) => d.id === useDesktopStore.getState().selectedIcon);
  if (item) openItem(item);
}

/** Special > Clean Up: puts every icon back in its default place. */
export const cleanUpDesktop = () => useSettingsStore.getState().update({ iconPositions: {} });

export function restart() {
  showAlert({
    message: 'Restart SEVEN OS?',
    detail: 'All open windows will close. Your settings are kept.',
    buttons: [
      { label: 'Cancel' },
      {
        label: 'Restart',
        isDefault: true,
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
    buttons: [{ label: 'Cancel' }, { label: 'Empty Trash', isDefault: true, action: () => void attempt(() => useFsStore.getState().emptyTrash()) }],
  });
}

/** Special > Back Up…: every file, folder and setting as one file on the host computer. */
export const backUp = () =>
  attempt(async () => downloadBytes(`SEVEN OS backup ${new Date().toISOString().slice(0, 10)}.json`, await makeBackup()));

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
              useWindowStore.getState().closeAll();
              await restoreBackup(backup);
              showAlert({ message: 'The backup was restored.', buttons: [{ label: 'OK', isDefault: true }] });
            }),
        },
      ],
    });
  });
