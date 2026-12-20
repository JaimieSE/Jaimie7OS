import { registry } from '../../core/applications/registry';
import type { MenuItem } from '../../core/applications/types';
import type { WindowState } from '../../core/windows/windowStore';
import { useWindowStore } from '../../core/windows/windowStore';
import { ROOT } from '../../core/filesystem/tree';
import { backUp, cleanUpDesktop, confirmEmptyTrash, openApp, openSelectedIcon, requestClose, restart, restoreFromBackup, shutDown } from '../actions';
import { desktopItems, windowArrangeItems } from './desktopMenu';
import { editMenu } from '../editActions';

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
    { label: 'Close Window', shortcut: '⌥W', disabled: !active, action: () => active && requestClose(active.id) },
    { label: 'Find…', shortcut: '⌥G', action: () => openApp('find') },
    ...(appMenus.File?.length ? ['separator' as const, ...appMenus.File] : []),
  ];

  // Acts on the focused text field, or on Finder items (see editActions.ts).
  const edit: MenuItem[] = editMenu(active);

  const view: MenuItem[] = appMenus.View ?? [NOT_YET('by Icon'), NOT_YET('by Name')];

  const special: MenuItem[] = [
    { label: 'Clean Up Desktop', action: cleanUpDesktop },
    { label: 'Empty Trash…', disabled: !trashHasItems, action: confirmEmptyTrash },
    'separator',
    ...windowArrangeItems(active),
    'separator',
    ...desktopItems(),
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

/**
 * True when an Option key press would type a character in a text field rather than its plain letter
 * (for example Option-N typing "~" on a German Mac, or a dead key for accents). The shell's own
 * shortcuts then stand aside; the active app's shortcuts (such as Save) still work.
 */
export function typesCharacter(e: { key: string; target: EventTarget | null }): boolean {
  const el = e.target as HTMLElement | null;
  const editable = !!el && (el.isContentEditable || el.tagName === 'TEXTAREA' || (el.tagName === 'INPUT' && !['button', 'checkbox', 'radio', 'range', 'submit', 'reset', 'file', 'color'].includes((el as HTMLInputElement).type)));
  if (!editable) return false;
  return e.key === 'Dead' || (e.key.length === 1 && !/^[a-z]$/i.test(e.key));
}

/** The active app's own menus, for shortcuts that apply even while typing. */
export function appMenusOf(active: WindowState | undefined): Menu[] {
  const app = active && registry.get(active.appId);
  if (!app?.menus || !active) return [];
  const menus = app.menus({ windowId: active.id, data: active.data, setData: (p) => useWindowStore.getState().setData(active.id, p) });
  return Object.entries(menus).map(([id, items]) => ({ id, label: id, items: items ?? [] }));
}

/** The menus with the Edit menu rebuilt, since focus, text selection and the clipboard change without a re-render. */
export const withCurrentEdit = (menus: Menu[], active: WindowState | undefined): Menu[] =>
  menus.map((m) => (m.id === 'edit' ? { ...m, items: editMenu(active) } : m));

/** Finds the enabled item whose shortcut is Option plus this key, e.g. '⌥W'. */
export function findShortcut(menus: Menu[], code: string): Extract<MenuItem, object> | undefined {
  const letter = /^Key([A-Z])$/.exec(code)?.[1];
  if (!letter) return undefined;
  for (const m of menus)
    for (const item of m.items)
      if (item !== 'separator' && !item.disabled && item.shortcut === `⌥${letter}`) return item;
  return undefined;
}
