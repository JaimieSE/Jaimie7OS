import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import { registry } from '../core/applications/registry';
import type { AppManifest } from '../core/applications/types';
import { serializeBackup } from '../core/backup';
import { useFsStore } from '../core/filesystem/fsStore';
import { downloadBytes, pickFiles } from '../core/filesystem/hostFiles';
import { children, ROOT, TRASH, type FsNode } from '../core/filesystem/tree';
import { db } from '../core/persistence/db';
import { DEFAULT_SETTINGS } from '../core/settings/settings';
import { useSettingsStore } from '../core/settings/settingsStore';
import { useWindowStore } from '../core/windows/windowStore';
import { ContextMenu } from '../shell/ContextMenu/ContextMenu';
import { Desktop } from '../shell/Desktop/Desktop';
import { useDesktopStore } from '../shell/Desktop/desktopStore';
import { AlertDialog } from '../shell/Dialogs/AlertDialog';
import { useAlertStore } from '../core/dialogs/alertStore';
import { ITEM_DRAG_TYPE } from '../core/filesystem/fileDrag';
import { MenuBar } from '../shell/MenuBar/MenuBar';
import { LONG_PRESS_MS, resetTapOpen } from '../hooks/useLongPress';
import { registerApps } from '.';

vi.mock('../core/filesystem/hostFiles', () => ({ pickFiles: vi.fn(), downloadBytes: vi.fn() }));

registerApps();

const textViewer: AppManifest = {
  id: 'finder-test-text-viewer',
  name: 'Test Text Viewer',
  version: '0.0.0',
  icon: 'document',
  description: 'Opens .seventest files in tests.',
  component: () => <p>viewer</p>,
  window: { width: 200, height: 100, minWidth: 100, minHeight: 50 },
  // An extension no real app claims, so forFile picks this app.
  fileTypes: ['seventest'],
};
registry.register(textViewer);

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
const names = (folderId: string) => children(fs().tree, folderId).map((n) => n.name);
const node = (name: string, parentId = ROOT): FsNode => {
  const n = children(fs().tree, parentId).find((c) => c.name === name);
  if (!n) throw new Error(`No item named ${name}`);
  return n;
};
const region = (name: string) => screen.getByRole('region', { name });
const alertDialog = () => screen.getByRole('alertdialog');

async function choose(user: UserEvent, menu: string, item: RegExp) {
  await user.click(screen.getByRole('menuitem', { name: menu }));
  await user.click(within(screen.getByRole('menu', { name: menu })).getByRole('menuitem', { name: item }));
}

async function menuItem(user: UserEvent, menu: string, item: RegExp) {
  await user.click(screen.getByRole('menuitem', { name: menu }));
  return within(screen.getByRole('menu', { name: menu })).getByRole('menuitem', { name: item });
}

function openFinder(folderId: string, extra: Record<string, unknown> = {}) {
  return useWindowStore.getState().open('finder', { folderId, ...extra })!;
}

beforeEach(async () => {
  vi.mocked(pickFiles).mockReset();
  vi.mocked(downloadBytes).mockReset();
  await db.delete();
  await db.open();
  useFsStore.setState({ tree: {}, status: 'loading' });
  await fs().load();
  useWindowStore.setState({ windows: [], nextZ: 1, nextId: 1 });
  useDesktopStore.setState({ selectedIcon: null, contextMenu: null, phase: 'running' });
  useAlertStore.setState({ alert: null });
  useSettingsStore.setState({ settings: { ...DEFAULT_SETTINGS, menuBlinks: 0 }, storage: 'ok' });
});

describe('browsing', () => {
  it('lists the seeded disk and opens Documents in a new window', async () => {
    const user = userEvent.setup();
    openFinder(ROOT);
    render(<Shell />);
    const hd = region('Seven HD');
    const list = within(hd).getByRole('list', { name: 'Seven HD contents' });
    expect(within(list).getAllByRole('button').map((b) => b.textContent)).toEqual(['Documents', 'System Folder']);

    await user.dblClick(within(hd).getByRole('button', { name: 'Documents' }));
    expect(windows()).toHaveLength(2);
    expect(within(region('Documents')).getByRole('button', { name: 'Welcome.txt' })).toBeInTheDocument();
    expect(windows()[1]!.data).toMatchObject({ folderId: node('Documents').id, title: 'Documents' });
  });

  it('updates the window title when its folder is renamed', async () => {
    const docs = node('Documents').id;
    openFinder(docs);
    render(<Shell />);
    expect(region('Documents')).toBeInTheDocument();
    await act(() => fs().rename(docs, 'Letters'));
    expect(region('Letters')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Letters' })).toBeInTheDocument();
    expect(windows()[0]!.data.title).toBe('Letters');
  });

  it('keeps two windows on the same folder in step', async () => {
    const user = userEvent.setup();
    openFinder(ROOT);
    openFinder(ROOT, { view: 'list' });
    render(<Shell />);
    const [icons, list] = screen.getAllByRole('region', { name: 'Seven HD' });
    await user.click(within(icons!).getByRole('button', { name: 'System Folder' }));
    await choose(user, 'File', /^Move to Trash/);
    // The click made the icon window active, so the item went to the Trash from there.
    expect(within(list!).queryByText('System Folder')).not.toBeInTheDocument();
    expect(within(list!).getByText('1 item')).toBeInTheDocument();

    await act(() => fs().createFolder(ROOT));
    expect(within(icons!).getByRole('button', { name: 'untitled folder' })).toBeInTheDocument();
    expect(within(list!).getByText('untitled folder')).toBeInTheDocument();
  });
});

describe('New Folder and Rename', () => {
  it('File > New Folder creates "untitled folder" with a focused rename field, and Enter renames', async () => {
    const user = userEvent.setup();
    openFinder(ROOT);
    render(<Shell />);
    await choose(user, 'File', /^New Folder/);

    const field = await screen.findByRole('textbox', { name: 'New name for untitled folder' });
    expect(field).toHaveFocus();
    expect(names(ROOT)).toContain('untitled folder');
    await user.keyboard('Projects{Enter}');
    await waitFor(() => expect(names(ROOT)).toContain('Projects'));
    expect(names(ROOT)).not.toContain('untitled folder');
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    expect(within(region('Seven HD')).getByRole('button', { name: 'Projects' })).toBeInTheDocument();
  });

  it('Option-F makes a new folder, and Escape cancels the rename', async () => {
    const user = userEvent.setup();
    openFinder(ROOT);
    render(<Shell />);
    await user.keyboard('{Alt>}f{/Alt}');
    const field = await screen.findByRole('textbox', { name: 'New name for untitled folder' });
    expect(field).toHaveFocus();
    await user.keyboard('Nope{Escape}');
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    expect(names(ROOT)).toEqual(['Documents', 'System Folder', 'untitled folder']);
  });

  it('numbers a second new folder', async () => {
    const user = userEvent.setup();
    openFinder(ROOT);
    render(<Shell />);
    await user.keyboard('{Alt>}f{/Alt}');
    await user.keyboard('{Escape}');
    await user.keyboard('{Alt>}f{/Alt}');
    expect(await screen.findByRole('textbox', { name: 'New name for untitled folder 2' })).toHaveFocus();
  });

  it.each([
    ['..', '".." is reserved. Choose another name.'],
    ['a/b', 'A name can\'t contain "/".'],
    ['DOCUMENTS', 'There\'s already an item named "DOCUMENTS" here.'],
  ])('rejects the name %s with an alert and keeps the old name', async (name, message) => {
    const user = userEvent.setup();
    openFinder(ROOT);
    render(<Shell />);
    await user.click(within(region('Seven HD')).getByRole('button', { name: 'System Folder' }));
    await user.keyboard('{Alt>}r{/Alt}');
    const field = await screen.findByRole('textbox', { name: 'New name for System Folder' });
    await user.clear(field);
    await user.type(field, `${name}{Enter}`);

    expect(await screen.findByRole('alertdialog', { name: message })).toBeInTheDocument();
    expect(names(ROOT)).toEqual(['Documents', 'System Folder']);
    await user.click(within(alertDialog()).getByRole('button', { name: 'OK' }));
    expect(within(region('Seven HD')).getByRole('button', { name: 'System Folder' })).toBeInTheDocument();
  });

  it('Enter in the rename field cancels its default action, so it cannot also press the alert\'s OK button', async () => {
    const user = userEvent.setup();
    openFinder(ROOT);
    render(<Shell />);
    await user.click(within(region('Seven HD')).getByRole('button', { name: 'System Folder' }));
    await user.keyboard('{Alt>}r{/Alt}');
    const field = await screen.findByRole('textbox', { name: 'New name for System Folder' });
    fireEvent.change(field, { target: { value: '..' } });
    expect(fireEvent.keyDown(field, { key: 'Enter' })).toBe(false);
    expect(await screen.findByRole('alertdialog', { name: '".." is reserved. Choose another name.' })).toBeInTheDocument();
  });

  it('Enter on an item cancels its default action', async () => {
    openFinder(ROOT);
    render(<Shell />);
    const docs = within(region('Seven HD')).getByRole('button', { name: 'Documents' });
    expect(fireEvent.keyDown(docs, { key: 'Enter' })).toBe(false);
  });

  it('disables Rename and Move to Trash with nothing selected', async () => {
    const user = userEvent.setup();
    openFinder(ROOT);
    render(<Shell />);
    expect(await menuItem(user, 'File', /^Rename/)).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByRole('menuitem', { name: /^Move to Trash/ })).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByRole('menuitem', { name: /^Export/ })).toHaveAttribute('aria-disabled', 'true');
  });
});

describe('Trash', () => {
  it('Move to Trash, then Put Away from the Trash window', async () => {
    const user = userEvent.setup();
    openFinder(ROOT);
    render(<Shell />);
    await user.click(within(region('Seven HD')).getByRole('button', { name: 'Documents' }));
    await choose(user, 'File', /^Move to Trash/);
    await waitFor(() => expect(names(TRASH)).toEqual(['Documents']));
    expect(names(ROOT)).toEqual(['System Folder']);

    await user.dblClick(document.querySelector<HTMLElement>('[data-icon-id="trash"]')!);
    const trash = region('Trash');
    await user.click(within(trash).getByRole('button', { name: 'Documents' }));
    await user.click(screen.getByRole('menuitem', { name: 'File' }));
    expect(screen.queryByRole('menuitem', { name: /^Move to Trash/ })).not.toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: /^New Folder/ })).toHaveAttribute('aria-disabled', 'true');
    await user.click(screen.getByRole('menuitem', { name: /^Put Away/ }));

    await waitFor(() => expect(names(ROOT)).toEqual(['Documents', 'System Folder']));
    expect(names(TRASH)).toEqual([]);
    expect(trash).toHaveTextContent('The Trash is empty.');
    expect(within(region('Seven HD')).getByRole('button', { name: 'Documents' })).toBeInTheDocument();
  });

  it('Put Away returns an item to the folder it came from', async () => {
    const user = userEvent.setup();
    const welcome = node('Welcome.txt', node('Documents').id);
    await fs().trash(welcome.id);
    openFinder(TRASH);
    render(<Shell />);
    await user.click(within(region('Trash')).getByRole('button', { name: 'Welcome.txt' }));
    await user.keyboard('{Alt>}y{/Alt}');
    await waitFor(() => expect(fs().tree[welcome.id]!.parentId).toBe(node('Documents').id));
  });

  it('Empty Trash… is disabled when empty, asks first, and Cancel keeps the items', async () => {
    const user = userEvent.setup();
    render(<Shell />);
    expect(await menuItem(user, 'Special', /^Empty Trash/)).toHaveAttribute('aria-disabled', 'true');
    await user.keyboard('{Escape}');

    await act(() => fs().trash(node('System Folder').id));
    await choose(user, 'Special', /^Empty Trash/);
    const alert = screen.getByRole('alertdialog', { name: 'The Trash contains 1 item. Remove it permanently?' });
    await user.click(within(alert).getByRole('button', { name: 'Cancel' }));
    expect(names(TRASH)).toEqual(['System Folder']);

    await choose(user, 'Special', /^Empty Trash/);
    await user.click(within(alertDialog()).getByRole('button', { name: 'Empty Trash' }));
    await waitFor(() => expect(names(TRASH)).toEqual([]));
    expect(await db.nodes.count()).toBe(4);
    expect(await menuItem(user, 'Special', /^Empty Trash/)).toHaveAttribute('aria-disabled', 'true');
  });
});

describe('opening files', () => {
  it('opens a file in the app registered for its extension', async () => {
    const user = userEvent.setup();
    const docs = node('Documents').id;
    await fs().addFile(docs, 'sample.seventest', new TextEncoder().encode('test'));
    openFinder(docs);
    render(<Shell />);
    await user.dblClick(within(region('Documents')).getByRole('button', { name: 'sample.seventest' }));
    expect(windows().map((w) => w.appId)).toEqual(['finder', textViewer.id]);
    expect(windows()[1]!.data).toEqual({ fileId: node('sample.seventest', docs).id });
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });

  it('says when no app can open a file', async () => {
    const user = userEvent.setup();
    await fs().addFile(ROOT, 'notes.rtf', new TextEncoder().encode('{\\rtf1 hi}'));
    openFinder(ROOT);
    render(<Shell />);
    await user.click(within(region('Seven HD')).getByRole('button', { name: 'notes.rtf' }));
    await choose(user, 'File', /^Open Item/);
    const alert = screen.getByRole('alertdialog', { name: 'There\'s no application that can open "notes.rtf".' });
    await user.click(within(alert).getByRole('button', { name: 'OK' }));
    expect(windows()).toHaveLength(1);
  });
});

describe('Import and Export', () => {
  it('imports a small text file into the current folder', async () => {
    const user = userEvent.setup();
    vi.mocked(pickFiles).mockResolvedValue([new File(['hello'], 'hello.txt')]);
    const docs = node('Documents').id;
    openFinder(docs);
    render(<Shell />);
    await choose(user, 'File', /^Import/);
    await waitFor(() => expect(names(docs)).toEqual(['hello.txt', 'Welcome.txt']));
    const added = node('hello.txt', docs);
    expect(added).toMatchObject({ kind: 'file', format: 'text', size: 5 });
    expect(new TextDecoder().decode(await fs().readFile(added.id))).toBe('hello');
    expect(within(region('Documents')).getByRole('button', { name: 'hello.txt' })).toBeInTheDocument();
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });

  it('rejects a file over 5 MB, naming the limit', async () => {
    const user = userEvent.setup();
    vi.mocked(pickFiles).mockResolvedValue([new File([new Uint8Array(5 * 1024 * 1024 + 1)], 'big.bin')]);
    openFinder(ROOT);
    render(<Shell />);
    await user.keyboard('{Alt>}i{/Alt}');
    const alert = await screen.findByRole('alertdialog', { name: "1 file couldn't be imported." });
    expect(alert).toHaveTextContent('"big.bin" is 5.0 MB; the limit is 5.0 MB.');
    expect(names(ROOT)).toEqual(['Documents', 'System Folder']);
  });

  it('rejects a file with a reserved name, but imports the rest', async () => {
    const user = userEvent.setup();
    vi.mocked(pickFiles).mockResolvedValue([new File(['x'], '..'), new File(['y'], 'ok.txt')]);
    openFinder(ROOT);
    render(<Shell />);
    await choose(user, 'File', /^Import/);
    const alert = await screen.findByRole('alertdialog', { name: "1 file couldn't be imported." });
    expect(alert).toHaveTextContent('"..": ".." is reserved.');
    expect(names(ROOT)).toEqual(['Documents', 'System Folder', 'ok.txt']);
  });

  it('does nothing when the picker is cancelled', async () => {
    const user = userEvent.setup();
    vi.mocked(pickFiles).mockResolvedValue([]);
    openFinder(ROOT);
    render(<Shell />);
    await choose(user, 'File', /^Import/);
    await waitFor(() => expect(pickFiles).toHaveBeenCalled());
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(names(ROOT)).toEqual(['Documents', 'System Folder']);
  });

  it('exports the selected file with its name and bytes', async () => {
    const user = userEvent.setup();
    const docs = node('Documents').id;
    openFinder(docs);
    render(<Shell />);
    await user.click(within(region('Documents')).getByRole('button', { name: 'Welcome.txt' }));
    await choose(user, 'File', /^Export/);
    await waitFor(() => expect(downloadBytes).toHaveBeenCalledTimes(1));
    const [name, bytes] = vi.mocked(downloadBytes).mock.calls[0]!;
    expect(name).toBe('Welcome.txt');
    // fake-indexeddb clones in another realm, so check the shape rather than the class.
    expect(ArrayBuffer.isView(bytes)).toBe(true);
    expect(new TextDecoder().decode(bytes as Uint8Array)).toMatch(/^Welcome to SEVEN OS\./);
    expect((bytes as Uint8Array).length).toBe(node('Welcome.txt', docs).size);
  });

  it('disables Export for folders', async () => {
    const user = userEvent.setup();
    openFinder(ROOT);
    render(<Shell />);
    await user.click(within(region('Seven HD')).getByRole('button', { name: 'Documents' }));
    expect(await menuItem(user, 'File', /^Export/)).toHaveAttribute('aria-disabled', 'true');
    await user.keyboard('{Escape}');
    await user.keyboard('{Alt>}e{/Alt}');
    expect(downloadBytes).not.toHaveBeenCalled();
  });
});

describe('Back Up and Restore', () => {
  const FOLDER_ID = '00000000-0000-4000-8000-000000000001';
  const FILE_ID = '00000000-0000-4000-8000-000000000002';

  function backupFile() {
    const bytes = new TextEncoder().encode('restored');
    const nodes: FsNode[] = [
      { id: ROOT, parentId: null, name: 'Seven HD', kind: 'folder', size: 0, created: 1, modified: 1 },
      { id: TRASH, parentId: null, name: 'Trash', kind: 'folder', size: 0, created: 1, modified: 1 },
      { id: FOLDER_ID, parentId: ROOT, name: 'Restored', kind: 'folder', size: 0, created: 1, modified: 1 },
      { id: FILE_ID, parentId: FOLDER_ID, name: 'note.txt', kind: 'file', format: 'text', size: bytes.length, created: 1, modified: 1 },
    ];
    const text = serializeBackup({
      tree: Object.fromEntries(nodes.map((n) => [n.id, n])),
      contents: new Map([[FILE_ID, bytes]]),
      settings: { ...DEFAULT_SETTINGS, desktopPattern: 'bricks' },
    });
    return new File([text], 'backup.json', { type: 'application/json' });
  }

  it('asks before replacing, then restores the backup', async () => {
    const user = userEvent.setup();
    vi.mocked(pickFiles).mockResolvedValue([backupFile()]);
    openFinder(ROOT);
    render(<Shell />);
    await choose(user, 'Special', /^Restore/);

    const confirm = await screen.findByRole('alertdialog', { name: 'Replace everything with this backup?' });
    expect(confirm).toHaveTextContent("replaced by the backup's 1 file.");
    expect(names(ROOT)).toEqual(['Documents', 'System Folder']);
    await user.click(within(confirm).getByRole('button', { name: 'Replace' }));

    expect(await screen.findByRole('alertdialog', { name: 'The backup was restored.' })).toBeInTheDocument();
    expect(names(ROOT)).toEqual(['Restored']);
    expect(new TextDecoder().decode(await fs().readFile(FILE_ID))).toBe('restored');
    expect(useSettingsStore.getState().settings.desktopPattern).toBe('bricks');
    expect(windows()).toEqual([]);
    expect((await db.nodes.toArray()).map((n) => n.name).sort()).toEqual(['Restored', 'Seven HD', 'Trash', 'note.txt']);
  });

  it('keeps windows open and data unchanged when the restore cannot be saved', async () => {
    const user = userEvent.setup();
    vi.mocked(pickFiles).mockResolvedValue([backupFile()]);
    openFinder(ROOT);
    render(<Shell />);
    const before = fs().tree;
    const spy = vi.spyOn(db, 'transaction').mockImplementationOnce((() => Promise.reject(new Error('quota'))) as never);
    try {
      await choose(user, 'Special', /^Restore/);
      await user.click(within(await screen.findByRole('alertdialog', { name: 'Replace everything with this backup?' })).getByRole('button', { name: 'Replace' }));
      expect(await screen.findByRole('alertdialog', { name: "The backup couldn't be saved. Nothing was changed." })).toBeInTheDocument();
    } finally {
      spy.mockRestore();
    }
    expect(windows().map((w) => w.appId)).toEqual(['finder']);
    expect(fs().tree).toBe(before);
    expect(fs().status).toBe('ok');
    expect(await db.nodes.count()).toBe(5);
  });

  it('saves a restore to IndexedDB even when storage was unavailable', async () => {
    const user = userEvent.setup();
    vi.mocked(pickFiles).mockResolvedValue([backupFile()]);
    useFsStore.setState({ status: 'unavailable' });
    render(<Shell />);
    await choose(user, 'Special', /^Restore/);
    await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Replace' }));
    expect(await screen.findByRole('alertdialog', { name: 'The backup was restored.' })).toBeInTheDocument();
    expect(fs().status).toBe('ok');
    expect(names(ROOT)).toEqual(['Restored']);
    expect((await db.nodes.toArray()).map((n) => n.name).sort()).toEqual(['Restored', 'Seven HD', 'Trash', 'note.txt']);
    expect(new TextDecoder().decode(await fs().readFile(FILE_ID))).toBe('restored');
  });

  it('Cancel leaves everything as it was', async () => {
    const user = userEvent.setup();
    vi.mocked(pickFiles).mockResolvedValue([backupFile()]);
    render(<Shell />);
    await choose(user, 'Special', /^Restore/);
    await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Cancel' }));
    expect(names(ROOT)).toEqual(['Documents', 'System Folder']);
  });

  it.each([
    ['not JSON', 'not a backup', "This isn't a SEVEN OS backup file."],
    ['missing contents', JSON.stringify({ format: 'seven-os-backup', version: 1, items: [], contents: {} }), 'Seven HD or the Trash is missing.'],
    ['a future version', JSON.stringify({ format: 'seven-os-backup', version: 99 }), "This backup was made by a version of SEVEN OS that this one can't read."],
  ])('shows an alert for %s and changes nothing', async (_label, text, message) => {
    const user = userEvent.setup();
    vi.mocked(pickFiles).mockResolvedValue([new File([text], 'backup.json')]);
    const before = fs().tree;
    render(<Shell />);
    await choose(user, 'Special', /^Restore/);
    expect(await screen.findByRole('alertdialog', { name: message })).toBeInTheDocument();
    expect(fs().tree).toBe(before);
    expect(await db.nodes.count()).toBe(5);
  });
});

describe('drag and drop', () => {
  /** A minimal DataTransfer, since jsdom has none. */
  function dataTransfer() {
    const store = new Map<string, string>();
    return {
      get types() {
        return [...store.keys()];
      },
      setData: (type: string, value: string) => void store.set(type, value),
      getData: (type: string) => store.get(type) ?? '',
      dropEffect: 'none',
      effectAllowed: 'all',
    };
  }

  function drag(source: HTMLElement, target: HTMLElement) {
    const dt = dataTransfer();
    fireEvent.dragStart(source, { dataTransfer: dt });
    expect(dt.getData(ITEM_DRAG_TYPE)).not.toBe('');
    fireEvent.dragOver(target, { dataTransfer: dt });
    fireEvent.drop(target, { dataTransfer: dt });
  }

  it('moves an item onto a folder', async () => {
    openFinder(ROOT);
    render(<Shell />);
    const hd = region('Seven HD');
    drag(within(hd).getByRole('button', { name: 'System Folder' }), within(hd).getByRole('button', { name: 'Documents' }));
    await waitFor(() => expect(names(ROOT)).toEqual(['Documents']));
    expect(names(node('Documents').id)).toEqual(['System Folder', 'Welcome.txt']);
  });

  it('moves an item onto the desktop Trash icon', async () => {
    openFinder(ROOT);
    render(<Shell />);
    drag(within(region('Seven HD')).getByRole('button', { name: 'Documents' }), document.querySelector<HTMLElement>('[data-icon-id="trash"]')!);
    await waitFor(() => expect(names(TRASH)).toEqual(['Documents']));
    expect(node('Documents', TRASH).trashedFrom).toBe(ROOT);
  });

  it('ignores drops that carry no SEVEN OS item', async () => {
    openFinder(ROOT);
    render(<Shell />);
    const dt = dataTransfer();
    dt.setData('text/plain', 'Documents');
    const trash = document.querySelector<HTMLElement>('[data-icon-id="trash"]')!;
    expect(fireEvent.dragOver(trash, { dataTransfer: dt })).toBe(true);
    fireEvent.drop(trash, { dataTransfer: dt });
    await new Promise((r) => setTimeout(r, 0));
    expect(names(TRASH)).toEqual([]);
  });

  it('shows an alert when a folder is dropped into its own subfolder', async () => {
    const docs = node('Documents').id;
    await fs().createFolder(docs);
    openFinder(ROOT);
    openFinder(docs);
    render(<Shell />);
    drag(within(region('Seven HD')).getByRole('button', { name: 'Documents' }), within(region('Documents')).getByRole('button', { name: 'untitled folder' }));
    expect(await screen.findByRole('alertdialog', { name: '"Documents" can\'t be moved into itself.' })).toBeInTheDocument();
    expect(names(ROOT)).toEqual(['Documents', 'System Folder']);
  });
});

describe('touch', () => {
  const tap = (el: HTMLElement, pointerType = 'touch') => {
    fireEvent.pointerDown(el, { pointerType, button: 0, clientX: 10, clientY: 10, pointerId: 1 });
    fireEvent.pointerUp(el, { pointerType, button: 0, clientX: 10, clientY: 10, pointerId: 1 });
    fireEvent.click(el);
  };

  beforeEach(() => {
    resetTapOpen();
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
  });
  afterEach(() => vi.useRealTimers());

  it('a tap with a finger selects and opens a folder', () => {
    openFinder(ROOT);
    render(<Shell />);
    tap(within(region('Seven HD')).getByRole('button', { name: 'Documents' }));
    expect(windows()).toHaveLength(2);
    expect(windows()[0]!.data.selected).toBe(node('Documents').id);
    expect(windows()[1]!.data).toMatchObject({ folderId: node('Documents').id });
  });

  it('a mouse click only selects; opening still takes a double-click', () => {
    openFinder(ROOT);
    render(<Shell />);
    const docs = within(region('Seven HD')).getByRole('button', { name: 'Documents' });
    tap(docs, 'mouse');
    expect(windows()).toHaveLength(1);
    expect(windows()[0]!.data.selected).toBe(node('Documents').id);
    fireEvent.doubleClick(docs);
    expect(windows()).toHaveLength(2);
  });

  it('a double tap opens a file once, whatever dblclick the browser adds', async () => {
    await act(() => fs().addFile(ROOT, 'note.seventest', new TextEncoder().encode('hi')));
    openFinder(ROOT);
    render(<Shell />);
    const file = within(region('Seven HD')).getByRole('button', { name: 'note.seventest' });
    tap(file);
    act(() => vi.advanceTimersByTime(150));
    tap(file);
    fireEvent.doubleClick(file);
    expect(windows().filter((w) => w.appId === textViewer.id)).toHaveLength(1);
  });

  it('holding a finger on an item selects it without opening, so Edit > Cut and Paste can move it', async () => {
    openFinder(ROOT);
    render(<Shell />);
    const hd = region('Seven HD');
    const system = within(hd).getByRole('button', { name: 'System Folder' });
    fireEvent.pointerDown(system, { pointerType: 'touch', button: 0, clientX: 10, clientY: 10, pointerId: 1 });
    act(() => vi.advanceTimersByTime(LONG_PRESS_MS));
    fireEvent.pointerUp(system, { pointerType: 'touch', button: 0, clientX: 10, clientY: 10, pointerId: 1 });
    fireEvent.click(system);
    expect(windows()).toHaveLength(1);
    expect(windows()[0]!.data.selected).toBe(node('System Folder').id);
    vi.useRealTimers();

    const user = userEvent.setup();
    await choose(user, 'Edit', /^Cut/);
    act(() => void openFinder(node('Documents').id));
    await choose(user, 'Edit', /^Paste/);
    await waitFor(() => expect(names(node('Documents').id)).toEqual(['System Folder', 'Welcome.txt']));
  });
});
