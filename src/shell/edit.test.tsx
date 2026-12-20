import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import { registerApps } from '../apps';
import { MAX_INPUT } from '../apps/Terminal/commands';
import { useClipboardStore } from '../core/clipboard/clipboardStore';
import { useFsStore } from '../core/filesystem/fsStore';
import { children, ROOT, TRASH, type FsNode } from '../core/filesystem/tree';
import { useUndoStore } from '../core/filesystem/undoStore';
import { db } from '../core/persistence/db';
import { DEFAULT_SETTINGS } from '../core/settings/settings';
import { useSettingsStore } from '../core/settings/settingsStore';
import { useWindowStore } from '../core/windows/windowStore';
import { ContextMenu } from './ContextMenu/ContextMenu';
import { Desktop } from './Desktop/Desktop';
import { useDesktopStore } from './Desktop/desktopStore';
import { AlertDialog } from './Dialogs/AlertDialog';
import { useAlertStore } from '../core/dialogs/alertStore';
import { MenuBar } from './MenuBar/MenuBar';

registerApps();

function Shell() {
  return (
    <>
      <MenuBar />
      <Desktop />
      <ContextMenu />
      <AlertDialog />
    </>
  );
}

const fs = () => useFsStore.getState();
const windows = () => useWindowStore.getState().windows;
const node = (name: string, parentId = ROOT): FsNode => {
  const n = children(fs().tree, parentId).find((c) => c.name === name);
  if (!n) throw new Error(`No item named ${name}`);
  return n;
};
const names = (parentId: string) => children(fs().tree, parentId).map((n) => n.name);
const docsId = () => node('Documents').id;
const region = (name: string) => screen.getByRole('region', { name });
const textbox = (name: string) => screen.getByRole('textbox', { name }) as HTMLTextAreaElement;
const decode = (b: Uint8Array) => new TextDecoder().decode(b);

/** Opens the Edit menu, reads its items and closes it again. */
async function editItems(user: UserEvent) {
  await user.click(screen.getByRole('menuitem', { name: 'Edit' }));
  const menu = screen.getByRole('menu', { name: 'Edit' });
  const items = within(menu).getAllByRole('menuitem').map((el) => ({ name: el.textContent, disabled: el.getAttribute('aria-disabled') === 'true' }));
  // Clicking the title again closes it (Escape needs focus in the menu, which has none when every item is disabled).
  await user.click(screen.getByRole('menuitem', { name: 'Edit' }));
  expect(screen.queryByRole('menu', { name: 'Edit' })).not.toBeInTheDocument();
  return items;
}
const enabled = (items: { name: string | null; disabled: boolean }[]) => items.filter((i) => !i.disabled).map((i) => i.name);

async function chooseEdit(user: UserEvent, item: RegExp) {
  await user.click(screen.getByRole('menuitem', { name: 'Edit' }));
  await user.click(within(screen.getByRole('menu', { name: 'Edit' })).getByRole('menuitem', { name: item }));
}

let writeText: ReturnType<typeof vi.fn>;
let readText: ReturnType<typeof vi.fn>;

beforeEach(async () => {
  await db.delete();
  await db.open();
  useFsStore.setState({ tree: {}, status: 'loading' });
  await fs().load();
  useWindowStore.setState({ windows: [], nextZ: 1, nextId: 1 });
  useDesktopStore.setState({ selectedIcon: null, contextMenu: null, phase: 'running' });
  useAlertStore.setState({ alert: null });
  useSettingsStore.setState({ settings: { ...DEFAULT_SETTINGS, menuBlinks: 0 }, storage: 'ok' });
  useClipboardStore.getState().clear();
  useUndoStore.getState().clear();
});

/** user-event puts its own clipboard on navigator, so the mock goes in after it. */
function setup() {
  const user = userEvent.setup();
  writeText = vi.fn().mockResolvedValue(undefined);
  readText = vi.fn().mockResolvedValue('from the system clipboard');
  Object.defineProperty(navigator, 'clipboard', { value: { writeText, readText }, configurable: true });
  return user;
}

afterEach(() => {
  expect(readText).not.toHaveBeenCalled();
});

describe('Edit menu enabling', () => {
  it('is all disabled with nothing to act on', async () => {
    const user = setup();
    render(<Shell />);
    const items = await editItems(user);
    expect(items.map((i) => i.name)).toEqual(["Can't Undo⌥Z", 'Cut⌥X', 'Copy⌥C', 'Paste⌥V', 'Clear']);
    expect(enabled(items)).toEqual([]);
  });

  it('in a text field: Cut, Copy and Clear need a selection, Paste needs text, Undo is left to the browser', async () => {
    const user = setup();
    useWindowStore.getState().open('text-editor', { text: 'hello world', title: 'A' });
    render(<Shell />);
    const box = textbox('A');
    act(() => box.focus());
    box.setSelectionRange(0, 0);
    expect(enabled(await editItems(user))).toEqual([]);

    act(() => box.focus());
    box.setSelectionRange(0, 5);
    expect(enabled(await editItems(user))).toEqual(['Cut⌥X', 'Copy⌥C', 'Clear']);

    useClipboardStore.getState().setText('x');
    act(() => box.focus());
    expect(enabled(await editItems(user))).toEqual(['Cut⌥X', 'Copy⌥C', 'Paste⌥V', 'Clear']);
    // Finder items on the clipboard can't be pasted into text.
    useClipboardStore.getState().setItems([docsId()], 'copy');
    act(() => box.focus());
    expect(enabled(await editItems(user))).toEqual(['Cut⌥X', 'Copy⌥C', 'Clear']);
  });

  it('in Finder: Cut and Copy need a selected item, Paste needs items and a folder outside the Trash', async () => {
    const user = setup();
    useWindowStore.getState().open('finder', { folderId: ROOT });
    render(<Shell />);
    expect(enabled(await editItems(user))).toEqual([]);

    await user.click(within(region('Seven HD')).getByRole('button', { name: 'Documents' }));
    expect(enabled(await editItems(user))).toEqual(['Cut⌥X', 'Copy⌥C']);
    await chooseEdit(user, /^Copy/);
    expect(enabled(await editItems(user))).toEqual(['Cut⌥X', 'Copy⌥C', 'Paste⌥V']);

    act(() => void useWindowStore.getState().open('finder', { folderId: TRASH }));
    expect(enabled(await editItems(user))).toEqual([]);
  });

  it('ignores a selection in window data that is not in the folder', async () => {
    const user = setup();
    useWindowStore.getState().open('finder', { folderId: ROOT, selected: node('Welcome.txt', docsId()).id });
    render(<Shell />);
    expect(enabled(await editItems(user))).toEqual([]);
    act(() => useWindowStore.getState().setData(windows()[0]!.id, { selected: ROOT }));
    expect(enabled(await editItems(user))).toEqual([]);
  });
});

describe('text clipboard', () => {
  it('copies text from one Text Editor window and pastes it into another', async () => {
    const user = setup();
    useWindowStore.getState().open('text-editor', { text: 'hello world', title: 'A' });
    useWindowStore.getState().open('text-editor', { text: 'say: ', title: 'B' });
    render(<Shell />);
    const a = textbox('A');
    const b = textbox('B');

    await user.click(a);
    a.setSelectionRange(6, 11);
    await chooseEdit(user, /^Copy/);
    expect(writeText).toHaveBeenCalledTimes(1);
    expect(writeText).toHaveBeenCalledWith('world');
    expect(a).toHaveFocus();
    expect(a).toHaveValue('hello world');

    await user.click(b);
    b.setSelectionRange(5, 5);
    await chooseEdit(user, /^Paste/);
    expect(b).toHaveValue('say: world');
    expect(b).toHaveFocus();
    expect(b.selectionStart).toBe(10);
    // React saw the change: the window's data and the unsaved marker follow.
    const winB = windows().find((w) => w.data.title === 'B')!;
    expect(winB.data).toMatchObject({ text: 'say: world', dirty: true });
    expect(within(region('B')).getByRole('status')).toHaveTextContent('Unsaved changes');
    // Paste never touches the system clipboard.
    expect(writeText).toHaveBeenCalledTimes(1);
  });

  it('cuts with Option+X and pastes with Option+V, replacing the selection', async () => {
    const user = setup();
    useWindowStore.getState().open('text-editor', { text: 'one two three', title: 'A' });
    render(<Shell />);
    const a = textbox('A');
    await user.click(a);
    a.setSelectionRange(4, 8);
    await user.keyboard('{Alt>}x{/Alt}');
    expect(a).toHaveValue('one three');
    expect(writeText).toHaveBeenCalledWith('two ');
    a.setSelectionRange(0, 3);
    await user.keyboard('{Alt>}v{/Alt}');
    expect(a).toHaveValue('two  three');
    expect(writeText).toHaveBeenCalledTimes(1);
  });

  it('Clear deletes the selection without touching either clipboard', async () => {
    const user = setup();
    useClipboardStore.getState().setText('kept');
    useWindowStore.getState().open('text-editor', { text: 'abc', title: 'A' });
    render(<Shell />);
    const a = textbox('A');
    await user.click(a);
    a.setSelectionRange(1, 2);
    await chooseEdit(user, /^Clear/);
    expect(a).toHaveValue('ac');
    expect(useClipboardStore.getState().contents).toEqual({ kind: 'text', text: 'kept' });
    expect(writeText).not.toHaveBeenCalled();
  });

  it('pastes markup as plain text', async () => {
    const user = setup();
    useClipboardStore.getState().setText('<img src=x onerror=alert(1)>');
    useWindowStore.getState().open('text-editor', { text: '', title: 'A' });
    render(<Shell />);
    const a = textbox('A');
    await user.click(a);
    await chooseEdit(user, /^Paste/);
    expect(a).toHaveValue('<img src=x onerror=alert(1)>');
    expect(document.querySelector('img[src="x"]')).toBeNull();
  });

  it("keeps to a field's maximum length (the Terminal's command line)", async () => {
    const user = setup();
    useClipboardStore.getState().setText('x'.repeat(MAX_INPUT + 50));
    useWindowStore.getState().open('terminal');
    render(<Shell />);
    const field = screen.getByRole('textbox', { name: 'Command' }) as HTMLInputElement;
    await user.click(field);
    await user.keyboard('{Alt>}v{/Alt}');
    expect(field).toHaveValue('x'.repeat(MAX_INPUT));
  });

  it('tells the user when the text is too big for the clipboard', async () => {
    const user = setup();
    useWindowStore.getState().open('text-editor', { text: 'a'.repeat(1024 * 1024 + 1), title: 'A' });
    render(<Shell />);
    const a = textbox('A');
    act(() => a.focus());
    a.select();
    await user.keyboard('{Alt>}c{/Alt}');
    expect(screen.getByRole('alertdialog')).toHaveTextContent("That's too much text to copy.");
    expect(writeText).not.toHaveBeenCalled();
  });
});

describe('Finder clipboard', () => {
  it('copies and pastes a file as a numbered duplicate with the same contents', async () => {
    const user = setup();
    useWindowStore.getState().open('finder', { folderId: docsId() });
    render(<Shell />);
    await user.click(within(region('Documents')).getByRole('button', { name: 'Welcome.txt' }));
    await chooseEdit(user, /^Copy/);
    await chooseEdit(user, /^Paste/);
    await waitFor(() => expect(names(docsId())).toEqual(['Welcome 2.txt', 'Welcome.txt']));
    const copy = node('Welcome 2.txt', docsId());
    expect(decode(await fs().readFile(copy.id))).toMatch(/^Welcome to SEVEN OS/);
    expect(windows()[0]!.data.selected).toBe(copy.id);
    // Copying files never writes to the system clipboard.
    expect(writeText).not.toHaveBeenCalled();
  });

  it('copies a folder with everything in it into another folder', async () => {
    const user = setup();
    useWindowStore.getState().open('finder', { folderId: ROOT });
    render(<Shell />);
    await user.click(within(region('Seven HD')).getByRole('button', { name: 'Documents' }));
    await user.keyboard('{Alt>}c{/Alt}');
    const system = node('System Folder').id;
    act(() => void useWindowStore.getState().open('finder', { folderId: system }));
    await user.keyboard('{Alt>}v{/Alt}');
    await waitFor(() => expect(names(system)).toEqual(['Documents']));
    const inner = node('Documents', system);
    expect(names(inner.id)).toEqual(['Welcome.txt']);
    expect(decode(await fs().readFile(node('Welcome.txt', inner.id).id))).toMatch(/^Welcome to SEVEN OS/);
  });

  it('cut and paste moves an item, and a name clash gives an alert', async () => {
    const user = setup();
    useWindowStore.getState().open('finder', { folderId: docsId() });
    render(<Shell />);
    const welcome = node('Welcome.txt', docsId()).id;
    await user.click(within(region('Documents')).getByRole('button', { name: 'Welcome.txt' }));
    await chooseEdit(user, /^Cut/);
    // Nothing moves until Paste.
    expect(fs().tree[welcome]!.parentId).toBe(docsId());
    act(() => void useWindowStore.getState().open('finder', { folderId: ROOT }));
    await chooseEdit(user, /^Paste/);
    await waitFor(() => expect(fs().tree[welcome]!.parentId).toBe(ROOT));
    expect(useClipboardStore.getState().contents).toBeNull();

    // A second item named Welcome.txt can't be moved next to the first.
    const other = await act(() => fs().addFile(docsId(), 'Welcome.txt', new TextEncoder().encode('x') as Uint8Array<ArrayBuffer>));
    useClipboardStore.getState().setItems([other], 'cut');
    await chooseEdit(user, /^Paste/);
    expect(await screen.findByRole('alertdialog')).toHaveTextContent('There\'s already an item named "Welcome.txt" there.');
    expect(fs().tree[other]!.parentId).toBe(docsId());
  });

  it('checks clipboard items against the disk before pasting', async () => {
    const user = setup();
    useWindowStore.getState().open('finder', { folderId: ROOT });
    render(<Shell />);
    useClipboardStore.getState().setItems(['00000000-0000-0000-0000-00000000dead'], 'copy');
    expect(enabled(await editItems(user))).toEqual([]);
    const before = fs().tree;
    await user.keyboard('{Alt>}v{/Alt}');
    expect(fs().tree).toBe(before);
  });
});

describe('Undo in Finder', () => {
  it('undoes a rename', async () => {
    const user = setup();
    const docs = docsId();
    useWindowStore.getState().open('finder', { folderId: ROOT, selected: docs, renaming: docs });
    render(<Shell />);
    const field = screen.getByRole('textbox', { name: 'New name for Documents' });
    await user.clear(field);
    await user.type(field, 'Letters{Enter}');
    await waitFor(() => expect(fs().tree[docs]!.name).toBe('Letters'));
    const items = await editItems(user);
    expect(items[0]).toEqual({ name: 'Undo Rename⌥Z', disabled: false });
    await chooseEdit(user, /^Undo Rename/);
    await waitFor(() => expect(fs().tree[docs]!.name).toBe('Documents'));
    expect((await editItems(user))[0]).toEqual({ name: "Can't Undo⌥Z", disabled: true });
  });

  it('undoes Move to Trash with Option+Z', async () => {
    const user = setup();
    useWindowStore.getState().open('finder', { folderId: ROOT });
    render(<Shell />);
    const docs = docsId();
    await user.click(within(region('Seven HD')).getByRole('button', { name: 'Documents' }));
    await user.keyboard('{Alt>}t{/Alt}');
    await waitFor(() => expect(fs().tree[docs]!.parentId).toBe(TRASH));
    await user.keyboard('{Alt>}z{/Alt}');
    await waitFor(() => expect(fs().tree[docs]!.parentId).toBe(ROOT));
  });

  it('undoes a move made by dragging', async () => {
    const user = setup();
    useWindowStore.getState().open('finder', { folderId: ROOT });
    render(<Shell />);
    const docs = docsId();
    const store = new Map<string, string>();
    const dt = {
      get types() {
        return [...store.keys()];
      },
      setData: (type: string, value: string) => void store.set(type, value),
      getData: (type: string) => store.get(type) ?? '',
      dropEffect: 'none',
      effectAllowed: 'all',
    };
    const hd = region('Seven HD');
    fireEvent.dragStart(within(hd).getByRole('button', { name: 'Documents' }), { dataTransfer: dt });
    fireEvent.drop(within(hd).getByRole('button', { name: 'System Folder' }), { dataTransfer: dt });
    await waitFor(() => expect(fs().tree[docs]!.parentId).toBe(node('System Folder').id));
    await chooseEdit(user, /^Undo Move/);
    await waitFor(() => expect(fs().tree[docs]!.parentId).toBe(ROOT));
  });

  it('undoes a paste of copied items', async () => {
    const user = setup();
    useWindowStore.getState().open('finder', { folderId: docsId() });
    render(<Shell />);
    await user.click(within(region('Documents')).getByRole('button', { name: 'Welcome.txt' }));
    await user.keyboard('{Alt>}c{/Alt}');
    await user.keyboard('{Alt>}v{/Alt}');
    await waitFor(() => expect(names(docsId())).toContain('Welcome 2.txt'));
    await chooseEdit(user, /^Undo Paste/);
    await waitFor(() => expect(names(docsId())).toEqual(['Welcome.txt']));
    expect(names(TRASH)).toEqual(['Welcome 2.txt']);
  });

  it('shows an alert and drops an undo that no longer applies', async () => {
    const user = setup();
    useWindowStore.getState().open('finder', { folderId: ROOT });
    render(<Shell />);
    await user.click(within(region('Seven HD')).getByRole('button', { name: 'Documents' }));
    await user.keyboard('{Alt>}t{/Alt}');
    await waitFor(() => expect(names(TRASH)).toEqual(['Documents']));
    // Removed for good behind Finder's back (as the Terminal could).
    await act(() => fs().emptyTrash());
    await chooseEdit(user, /^Undo Move to Trash/);
    expect(await screen.findByRole('alertdialog')).toHaveTextContent('"Move to Trash" can\'t be undone. The item no longer exists.');
    await user.click(screen.getByRole('button', { name: 'OK' }));
    expect((await editItems(user))[0]).toEqual({ name: "Can't Undo⌥Z", disabled: true });
  });

  it('is cleared by Empty Trash', async () => {
    const user = setup();
    useWindowStore.getState().open('finder', { folderId: ROOT });
    render(<Shell />);
    await user.click(within(region('Seven HD')).getByRole('button', { name: 'System Folder' }));
    await user.keyboard('{Alt>}t{/Alt}');
    await waitFor(() => expect(names(TRASH)).toEqual(['System Folder']));
    await user.click(screen.getByRole('menuitem', { name: 'Special' }));
    await user.click(within(screen.getByRole('menu', { name: 'Special' })).getByRole('menuitem', { name: /^Empty Trash/ }));
    await user.click(screen.getByRole('button', { name: 'Empty Trash' }));
    await waitFor(() => expect(names(TRASH)).toEqual([]));
    expect(useUndoStore.getState().entries).toEqual([]);
  });
});
