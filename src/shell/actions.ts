import type { MenuItem } from '../core/applications/types';
import { useSettingsStore } from '../core/settings/settingsStore';
import { useWindowStore } from '../core/windows/windowStore';
import { useDesktopStore } from './Desktop/desktopStore';
import { DESKTOP_ITEMS, type DesktopItem } from './Desktop/desktopItems';
import { showAlert } from './Dialogs/alertStore';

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
