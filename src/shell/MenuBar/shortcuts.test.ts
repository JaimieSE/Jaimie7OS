import { registerApps } from '../../apps';
import { listShortcuts, sampleWindow } from '../../apps/Shortcuts/shortcutList';
import { registry } from '../../core/applications/registry';
import type { MenuItem, WindowData } from '../../core/applications/types';
import { useFsStore } from '../../core/filesystem/fsStore';
import { children, ROOT, TRASH } from '../../core/filesystem/tree';
import { db } from '../../core/persistence/db';
import { appMenusOf, buildMenus, findShortcut, type Menu } from './menus';

registerApps();

type Item = Extract<MenuItem, object>;
const withShortcut = (menus: Menu[]) =>
  menus.flatMap((m) => m.items.filter((i): i is Item & { shortcut: string } => i !== 'separator' && !!i.shortcut).map((item) => ({ menu: m.label, item })));

/** Shortcuts used by more than one item in the same set of menus. */
function conflicts(menus: Menu[]): string[] {
  const seen = new Map<string, string>();
  const clashes: string[] = [];
  for (const { menu, item } of withShortcut(menus)) {
    const before = seen.get(item.shortcut);
    if (before) clashes.push(`${item.shortcut}: ${before} and ${menu} > ${item.label}`);
    else seen.set(item.shortcut, `${menu} > ${item.label}`);
  }
  return clashes;
}

/** Every app active, with window data that enables as many of its items as possible. */
let states: { name: string; data: WindowData; appId: string }[] = [];

beforeAll(async () => {
  await Promise.all([db.kv.clear(), db.nodes.clear(), db.contents.clear()]);
  useFsStore.setState({ tree: {}, status: 'loading' });
  await useFsStore.getState().load();
  const fs = useFsStore.getState();
  const docs = children(fs.tree, ROOT).find((n) => n.name === 'Documents')!.id;
  const welcome = children(fs.tree, docs).find((n) => n.name === 'Welcome.txt')!.id;
  const old = await fs.createFolder(ROOT, 'Old');
  await useFsStore.getState().trash(old);
  states = [
    { name: 'no window', appId: '', data: {} },
    ...registry.list().map((a) => ({ name: a.name, appId: a.id, data: {} })),
    { name: 'Finder with a selection', appId: 'finder', data: { folderId: docs, selected: welcome } },
    { name: 'Finder in the Trash with a selection', appId: 'finder', data: { folderId: TRASH, selected: old } },
    { name: 'Text Editor with unsaved changes', appId: 'text-editor', data: { fileId: welcome, text: 'changed', dirty: true, title: 'Welcome.txt' } },
  ];
});

const menusFor = (s: (typeof states)[number]) => {
  const active = s.appId ? sampleWindow(s.appId, s.data) : undefined;
  return { active, menus: buildMenus(active, true, true) };
};

describe('keyboard shortcuts', () => {
  it('the conflict check catches two items sharing a letter', () => {
    const menus: Menu[] = [
      { id: 'a', label: 'A', items: [{ label: 'One', shortcut: '⌥Q' }] },
      { id: 'b', label: 'B', items: ['separator', { label: 'Two', shortcut: '⌥Q', disabled: true }] },
    ];
    expect(conflicts(menus)).toEqual(['⌥Q: A > One and B > Two']);
  });

  it('no two items share a shortcut, whichever app is active', () => {
    for (const s of states) expect(conflicts(menusFor(s).menus), s.name).toEqual([]);
  });

  it('every shortcut is Option plus one capital letter', () => {
    for (const s of states)
      for (const { item } of withShortcut(menusFor(s).menus)) expect(item.shortcut, `${s.name}: ${item.label}`).toMatch(/^⌥[A-Z]$/);
  });

  it('every enabled item is what its key finds, from the menu bar and, for app items, while typing', () => {
    let checked = 0;
    for (const s of states) {
      const { active, menus } = menusFor(s);
      const own = appMenusOf(active);
      for (const { item } of withShortcut(menus)) {
        if (item.disabled) continue;
        const code = `Key${item.shortcut.slice(1)}`;
        expect(findShortcut(menus, code), `${s.name}: ${item.label}`).toBe(item);
        checked++;
      }
      for (const { item } of withShortcut(own)) {
        if (!item.disabled) expect(findShortcut(own, `Key${item.shortcut.slice(1)}`)?.label, `${s.name}: ${item.label}`).toBe(item.label);
      }
    }
    expect(checked).toBeGreaterThan(10);
  });

  it('every shortcut can be reached: its key finds it once nothing disables it', () => {
    for (const s of states) {
      const enabled = menusFor(s).menus.map((m) => ({ ...m, items: m.items.map((i) => (i === 'separator' ? i : { ...i, disabled: false })) }));
      for (const { item } of withShortcut(enabled)) expect(findShortcut(enabled, `Key${item.shortcut.slice(1)}`)?.label, `${s.name}: ${item.label}`).toBe(item.label);
    }
  });

  it('File > Find… is Option-G everywhere', () => {
    for (const s of states) {
      const file = menusFor(s).menus.find((m) => m.id === 'file')!;
      expect(file.items).toContainEqual(expect.objectContaining({ label: 'Find…', shortcut: '⌥G' }));
    }
  });

  it('the Keyboard Shortcuts list has every shortcut, and no app reuses a letter that works everywhere', () => {
    const groups = listShortcuts();
    const everywhere = groups[0]!;
    expect(everywhere.title).toBe('Everywhere');
    const listed = new Set(groups.flatMap((g) => g.entries.map((e) => `${e.shortcut} ${e.label}`)));
    for (const s of states)
      for (const { item } of withShortcut(menusFor(s).menus))
        if (!/Undo/.test(item.label)) expect(listed.has(`${item.shortcut} ${item.label}`), `${s.name}: ${item.label}`).toBe(true);
    const shared = new Set(everywhere.entries.map((e) => e.shortcut));
    for (const g of groups.slice(1)) for (const e of g.entries) expect(shared.has(e.shortcut), `${g.title}: ${e.label}`).toBe(false);
    expect(groups.map((g) => g.title)).toEqual(expect.arrayContaining(['Finder', 'Text Editor']));
  });
});
