import { registry } from '../../core/applications/registry';
import type { MenuItem } from '../../core/applications/types';
import type { WindowState } from '../../core/windows/windowStore';
import { useWindowStore } from '../../core/windows/windowStore';
import { ROOT } from '../../core/filesystem/tree';
import { backUp, cleanUpDesktop, confirmEmptyTrash, openApp, openSelectedIcon, restart, restoreFromBackup, shutDown } from '../actions';

export interface Menu { id: string; label: string; items: MenuItem[] }

const NOT_YET = (label: string, shortcut?: string): MenuItem => ({ label, shortcut, disabled: true });

/** The menu bar's contents for the current state. App menus come from the active window's manifest. */
export function buildMenus(active: WindowState | undefined, hasSelectedIcon: boolean, trashHasItems: boolean): Menu[] {
  const app = active && registry.get(active.appId);
  const appMenus = app && active
    ? app.menus?.({ windowId: active.id, data: active.data, setData: (p) => useWindowStore.getState().setData(active.id, p) }) ?? {}
    : {};

  const system: MenuItem[] = [
    { label: 'About SEVEN OS…', action: () => openApp('about') },
    'separator',
    ...registry.list().filter((a) => a.id !== 'about').map((a): MenuItem => ({ label: a.name, action: () => openApp(a.id) })),
  ];

  const file: MenuItem[] = [
    { label: 'New Finder Window', shortcut: '⌥N', action: () => useWindowStore.getState().open('finder', { folderId: ROOT }) },
    { label: 'Open', shortcut: '⌥O', disabled: !hasSelectedIcon, action: openSelectedIcon },
    { label: 'Close Window', shortcut: '⌥W', disabled: !active, action: () => active && useWindowStore.getState().close(active.id) },
    ...(appMenus.File?.length ? ['separator' as const, ...appMenus.File] : []),
  ];

  // Clipboard support arrives in Phase 4, so these stay visibly disabled until then.
  const edit: MenuItem[] = [NOT_YET('Undo', '⌥Z'), 'separator', NOT_YET('Cut', '⌥X'), NOT_YET('Copy', '⌥C'), NOT_YET('Paste', '⌥V'), NOT_YET('Clear')];

  const view: MenuItem[] = appMenus.View ?? [NOT_YET('by Icon'), NOT_YET('by Name')];

  const special: MenuItem[] = [
    { label: 'Clean Up Desktop', action: cleanUpDesktop },
    { label: 'Empty Trash…', disabled: !trashHasItems, action: confirmEmptyTrash },
    'separator',
    { label: 'Back Up…', action: backUp },
    { label: 'Restore…', action: restoreFromBackup },
    'separator',
    { label: 'Restart…', action: restart },
    { label: 'Shut Down', action: shutDown },
  ];

  return [
    { id: 'system', label: 'SEVEN', items: system },
    { id: 'file', label: 'File', items: file },
    { id: 'edit', label: 'Edit', items: edit },
    { id: 'view', label: 'View', items: view },
    { id: 'special', label: 'Special', items: special },
  ];
}

/** Finds the enabled item whose shortcut is Option plus this key, e.g. '⌥W'. */
export function findShortcut(menus: Menu[], code: string): Extract<MenuItem, object> | undefined {
  const letter = /^Key([A-Z])$/.exec(code)?.[1];
  if (!letter) return undefined;
  for (const m of menus)
    for (const item of m.items)
      if (item !== 'separator' && !item.disabled && item.shortcut === `⌥${letter}`) return item;
  return undefined;
}
