import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import { registry } from '../../core/applications/registry';
import { MAX_IMPORT_BYTES } from '../../core/filesystem/content';
import { useFsStore } from '../../core/filesystem/fsStore';
import { children, ROOT, TRASH, type FsNode } from '../../core/filesystem/tree';
import { db } from '../../core/persistence/db';
import { DEFAULT_SETTINGS } from '../../core/settings/settings';
import { useSettingsStore } from '../../core/settings/settingsStore';
import { useWindowStore } from '../../core/windows/windowStore';
import { ContextMenu } from '../../shell/ContextMenu/ContextMenu';
import { Desktop } from '../../shell/Desktop/Desktop';
import { useDesktopStore } from '../../shell/Desktop/desktopStore';
import { AlertDialog } from '../../shell/Dialogs/AlertDialog';
import { useAlertStore } from '../../shell/Dialogs/alertStore';
import { MenuBar } from '../../shell/MenuBar/MenuBar';
import { registerApps } from '..';
import { textEditorManifest } from './manifest';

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
const docsId = () => node('Documents').id;
const welcome = () => node('Welcome.txt', docsId());
const region = (name: string) => screen.getByRole('region', { name });
const savedText = async (id: string) => new TextDecoder().decode((await db.contents.get(id))!.bytes);

async function choose(user: UserEvent, menu: string, item: RegExp) {
  await user.click(screen.getByRole('menuitem', { name: menu }));
  await user.click(within(screen.getByRole('menu', { name: menu })).getByRole('menuitem', { name: item }));
}

async function menuItem(user: UserEvent, menu: string, item: RegExp) {
  await user.click(screen.getByRole('menuitem', { name: menu }));
  const el = within(screen.getByRole('menu', { name: menu })).getByRole('menuitem', { name: item });
  await user.keyboard('{Escape}');
  return el;
}

/** Opens a file through Finder, as the user would, and waits for its text. */
async function openThroughFinder(user: UserEvent, name: string, folderId = docsId()) {
  useWindowStore.getState().open('finder', { folderId });
  render(<Shell />);
  const folder = fs().tree[folderId]!.name;
  await user.dblClick(within(region(folder)).getByRole('button', { name }));
  return screen.findByRole('textbox', { name });
}

beforeEach(async () => {
  await db.delete();
  await db.open();
  useFsStore.setState({ tree: {}, status: 'loading' });
  await fs().load();
  useWindowStore.setState({ windows: [], nextZ: 1, nextId: 1 });
  useDesktopStore.setState({ selectedIcon: null, contextMenu: null, phase: 'running' });
  useAlertStore.setState({ alert: null });
  useSettingsStore.setState({ settings: { ...DEFAULT_SETTINGS, menuBlinks: 0 }, storage: 'ok' });
});

describe('registration', () => {
  it('is registered and opens .txt files, whatever their case', () => {
    expect(registry.get('text-editor')).toBe(textEditorManifest);
    expect(registry.forFile('Notes.TXT')?.id).toBe('text-editor');
    expect(registry.forFile('notes.rtf')).toBeUndefined();
  });
});

describe('editing', () => {
  it('opens, edits and saves a file, and shows the saved text when reopened', async () => {
    const user = userEvent.setup();
    const box = await openThroughFinder(user, 'Welcome.txt');
    expect(windows().map((w) => w.appId)).toEqual(['finder', 'text-editor']);
    expect(box).toHaveValue(await savedText(welcome().id));
    expect(within(region('Welcome.txt')).getByRole('status')).toHaveTextContent('');
    expect(await menuItem(user, 'File', /^Save/)).toHaveAttribute('aria-disabled', 'true');

    await user.clear(box);
    await user.type(box, 'Hello <b>there</b>');
    expect(within(region('Welcome.txt')).getByRole('status')).toHaveTextContent('Unsaved changes');
    // Nothing is written until Save.
    expect(await savedText(welcome().id)).not.toBe('Hello <b>there</b>');

    await user.keyboard('{Alt>}s{/Alt}');
    await waitFor(() => expect(within(region('Welcome.txt')).getByRole('status')).toHaveTextContent(''));
    expect(await savedText(welcome().id)).toBe('Hello <b>there</b>');
    expect(welcome().size).toBe(18);

    await user.click(screen.getByRole('button', { name: 'Close Welcome.txt' }));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(windows()).toHaveLength(1);
    await user.dblClick(within(region('Documents')).getByRole('button', { name: 'Welcome.txt' }));
    expect(await screen.findByRole('textbox', { name: 'Welcome.txt' })).toHaveValue('Hello <b>there</b>');
    expect(document.querySelector('b')).toBeNull();
  });

  it('saves a new document in Documents as untitled.txt, then untitled 2.txt', async () => {
    const user = userEvent.setup();
    useWindowStore.getState().open('text-editor');
    render(<Shell />);
    const box = screen.getByRole('textbox', { name: 'untitled' });
    expect(box).toHaveValue('');
    await user.type(box, 'First');
    await choose(user, 'File', /^Save/);
    await waitFor(() => expect(screen.getByRole('textbox', { name: 'untitled.txt' })).toBeInTheDocument());
    const first = node('untitled.txt', docsId());
    expect(windows()[0]!.data).toMatchObject({ fileId: first.id, dirty: false });
    expect(await savedText(first.id)).toBe('First');

    // Saving again writes to the same file.
    await user.type(screen.getByRole('textbox', { name: 'untitled.txt' }), '!');
    await user.keyboard('{Alt>}s{/Alt}');
    await waitFor(async () => expect(await savedText(first.id)).toBe('First!'));
    expect(children(fs().tree, docsId())).toHaveLength(2);

    await choose(user, 'File', /^New Text Document/);
    await user.type(screen.getByRole('textbox', { name: 'untitled' }), 'Second');
    await user.keyboard('{Alt>}s{/Alt}');
    await waitFor(() => expect(node('untitled 2.txt', docsId())).toBeDefined());
    expect(await savedText(node('untitled 2.txt', docsId()).id)).toBe('Second');
  });

  it('saves a new document on Seven HD when Documents is in the Trash', async () => {
    const user = userEvent.setup();
    await fs().trash(docsId());
    useWindowStore.getState().open('text-editor');
    render(<Shell />);
    await user.type(screen.getByRole('textbox', { name: 'untitled' }), 'x');
    await user.keyboard('{Alt>}s{/Alt}');
    await waitFor(() => expect(node('untitled.txt', ROOT).size).toBe(1));
  });

  it('follows a rename in Finder', async () => {
    const user = userEvent.setup();
    await openThroughFinder(user, 'Welcome.txt');
    await fs().rename(welcome().id, 'Hello.txt');
    expect(await screen.findByRole('textbox', { name: 'Hello.txt' })).toBeInTheDocument();
    expect(region('Hello.txt')).toBeInTheDocument();
  });

  it('reverts to the saved text after asking', async () => {
    const user = userEvent.setup();
    const box = await openThroughFinder(user, 'Welcome.txt');
    const original = (box as HTMLTextAreaElement).value;
    await user.type(box, 'extra');
    await choose(user, 'File', /^Revert to Saved/);
    const alert = screen.getByRole('alertdialog', { name: 'Revert to the saved version of "Welcome.txt"?' });
    await user.click(within(alert).getByRole('button', { name: 'Cancel' }));
    expect(box).toHaveValue(`${original}extra`);

    await choose(user, 'File', /^Revert to Saved/);
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Revert' }));
    await waitFor(() => expect(screen.getByRole('textbox', { name: 'Welcome.txt' })).toHaveValue(original));
    expect(windows()[1]!.data.dirty).toBe(false);
  });
});

describe('unsaved changes', () => {
  it('asks before closing; Cancel keeps the window and Don\'t Save closes it', async () => {
    const user = userEvent.setup();
    const box = await openThroughFinder(user, 'Welcome.txt');
    await user.type(box, 'more');

    await user.click(screen.getByRole('button', { name: 'Close Welcome.txt' }));
    let alert = screen.getByRole('alertdialog', { name: 'Close "Welcome.txt" without saving?' });
    await user.click(within(alert).getByRole('button', { name: 'Cancel' }));
    expect(windows()).toHaveLength(2);
    expect((screen.getByRole('textbox', { name: 'Welcome.txt' }) as HTMLTextAreaElement).value).toMatch(/more$/);

    await user.click(screen.getByRole('button', { name: 'Close Welcome.txt' }));
    alert = screen.getByRole('alertdialog', { name: 'Close "Welcome.txt" without saving?' });
    await user.click(within(alert).getByRole('button', { name: "Don't Save" }));
    expect(windows().map((w) => w.appId)).toEqual(['finder']);
    expect(await savedText(welcome().id)).not.toMatch(/more$/);
  });

  it('reports unsaved changes only when dirty', () => {
    expect(textEditorManifest.hasUnsavedChanges?.({ dirty: true })).toBe(true);
    expect(textEditorManifest.hasUnsavedChanges?.({ dirty: 'true' })).toBe(false);
    expect(textEditorManifest.hasUnsavedChanges?.({})).toBe(false);
  });
});

describe('files it cannot open or save', () => {
  it('refuses a file that is not text, whatever its name', async () => {
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0]);
    const pngId = await fs().addFile(ROOT, 'photo.png', png);
    const fakeId = await fs().addFile(ROOT, 'fake.txt', new Uint8Array([0, 0xff, 0xfe]));
    useWindowStore.getState().open('text-editor', { fileId: pngId });
    useWindowStore.getState().open('text-editor', { fileId: fakeId });
    render(<Shell />);
    expect(await within(region('photo.png')).findByText('"photo.png" isn\'t a text document.')).toBeInTheDocument();
    expect(await within(region('fake.txt')).findByText('"fake.txt" isn\'t a text document.')).toBeInTheDocument();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  });

  it('says when the file is missing', async () => {
    useWindowStore.getState().open('text-editor', { fileId: 'nowhere' });
    render(<Shell />);
    expect(await within(region('untitled')).findByText("This file can't be found.")).toBeInTheDocument();
  });

  it('keeps the text when the file was moved to the Trash or deleted', async () => {
    const user = userEvent.setup();
    const box = await openThroughFinder(user, 'Welcome.txt');
    const id = welcome().id;
    await user.type(box, 'keep me');
    await fs().trash(id);

    await user.keyboard('{Alt>}s{/Alt}');
    let alert = screen.getByRole('alertdialog', { name: '"Welcome.txt" is in the Trash, so it can\'t be saved.' });
    await user.click(within(alert).getByRole('button', { name: 'OK' }));
    expect((screen.getByRole('textbox', { name: 'Welcome.txt' }) as HTMLTextAreaElement).value).toMatch(/keep me$/);

    await fs().emptyTrash();
    await user.keyboard('{Alt>}s{/Alt}');
    alert = screen.getByRole('alertdialog', { name: '"Welcome.txt" can\'t be saved because its file no longer exists.' });
    await user.click(within(alert).getByRole('button', { name: 'OK' }));
    expect((screen.getByRole('textbox', { name: 'Welcome.txt' }) as HTMLTextAreaElement).value).toMatch(/keep me$/);
    expect(windows()[1]!.data.dirty).toBe(true);
    expect(children(fs().tree, TRASH)).toEqual([]);
  });

  it('refuses to save more than 5 MB', async () => {
    const user = userEvent.setup();
    await openThroughFinder(user, 'Welcome.txt');
    const before = await savedText(welcome().id);
    useWindowStore.getState().setData(windows()[1]!.id, { text: 'é'.repeat(MAX_IMPORT_BYTES / 2 + 1), dirty: true });
    await user.keyboard('{Alt>}s{/Alt}');
    expect(screen.getByRole('alertdialog', { name: '"Welcome.txt" is too big to save.' })).toBeInTheDocument();
    expect(await savedText(welcome().id)).toBe(before);
    expect(windows()[1]!.data.dirty).toBe(true);
  });
});

describe('saving over a file that is not text', () => {
  it('refuses, keeps the text, and leaves the file unchanged', async () => {
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0]);
    const id = await fs().addFile(ROOT, 'photo.png', png);
    const { saveDocument } = await import('./textEditor');
    const winId = useWindowStore.getState().open('text-editor', { fileId: id, text: 'not an image', dirty: true });
    render(<Shell />);
    await saveDocument(winId!);
    expect(await screen.findByRole('alertdialog', { name: '"photo.png" isn\'t a text document, so it can\'t be saved here.' })).toBeInTheDocument();
    expect(fs().tree[id]).toMatchObject({ format: 'png', size: png.length });
    expect(windows()[0]?.data.text).toBe('not an image');
  });
});
