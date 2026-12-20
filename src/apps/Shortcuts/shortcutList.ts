import { registry } from '../../core/applications/registry';
import type { MenuItem, WindowData } from '../../core/applications/types';
import { ROOT, TRASH } from '../../core/filesystem/tree';
import type { WindowState } from '../../core/windows/windowStore';
import { appMenusOf, buildMenus, type Menu } from '../../shell/MenuBar/menus';

export interface ShortcutEntry { shortcut: string; label: string; menu: string }
export interface ShortcutGroup { title: string; entries: ShortcutEntry[] }

/**
 * Window data that brings out every one of an app's menu items, for apps whose menus change with
 * their state. Finder shows Move to Trash in a folder and Put Away in the Trash.
 */
export const SAMPLE_DATA: Readonly<Record<string, WindowData[]>> = {
  finder: [{ folderId: ROOT }, { folderId: TRASH }],
};

/** A stand-in window for building an app's menus. Its actions are never run. */
export function sampleWindow(appId: string, data: WindowData = {}): WindowState {
  return { id: `sample-${appId}`, appId, data, x: 0, y: 0, width: 400, height: 300, minWidth: 100, minHeight: 100, resizable: true, z: 0, desktop: 1, unzoomed: null } as WindowState;
}

type Item = Extract<MenuItem, object>;

/** Every item with a shortcut, once per shortcut and label. */
function collect(menus: Menu[], into: ShortcutEntry[] = []): ShortcutEntry[] {
  for (const m of menus)
    for (const item of m.items) {
      if (item === 'separator' || !(item as Item).shortcut) continue;
      const { shortcut } = item as Item & { shortcut: string };
      // "Can't Undo" is the disabled form of Undo.
      const label = (item as Item).label.replace(/^Can't /, '');
      if (!into.some((e) => e.shortcut === shortcut && e.label === label)) into.push({ shortcut, label, menu: m.label });
    }
  return into;
}

const byLetter = (a: ShortcutEntry, b: ShortcutEntry) => a.shortcut.localeCompare(b.shortcut);

/** Every shortcut, generated from the menus: the ones that work everywhere, then each app's own. */
export function listShortcuts(): ShortcutGroup[] {
  const groups: ShortcutGroup[] = [{ title: 'Everywhere', entries: collect(buildMenus(undefined, true, true)).sort(byLetter) }];
  for (const app of registry.list()) {
    const entries: ShortcutEntry[] = [];
    for (const data of SAMPLE_DATA[app.id] ?? [{}]) collect(appMenusOf(sampleWindow(app.id, data)), entries);
    if (entries.length) groups.push({ title: app.name, entries: entries.sort(byLetter) });
  }
  return groups;
}
