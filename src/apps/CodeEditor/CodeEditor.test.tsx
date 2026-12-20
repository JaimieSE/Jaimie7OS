import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import { registry } from '../../core/applications/registry';
import { useClipboardStore } from '../../core/clipboard/clipboardStore';
import { useFsStore } from '../../core/filesystem/fsStore';
import { children, ROOT, type FsNode } from '../../core/filesystem/tree';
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
import { codeEditorManifest } from './manifest';
import { HIGHLIGHT_LIMIT } from './tokenize';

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
const region = (name: string) => screen.getByRole('region', { name });
const textbox = (name: string) => screen.getByRole('textbox', { name }) as HTMLTextAreaElement;
const savedText = async (id: string) => new TextDecoder().decode((await db.contents.get(id))!.bytes);
/** The highlighted copy of the text. It is hidden from assistive technology, so it is found by class. */
const view = (name: string) => region(name).querySelector('pre.s7-code__view')!;
const tokens = (name: string, type: string) => [...view(name).querySelectorAll(`.s7-code__tok--${type}`)].map((e) => e.textContent);

async function choose(user: UserEvent, menu: string, item: RegExp) {
  await user.click(screen.getByRole('menuitem', { name: menu }));
  const list = within(screen.getByRole('menu', { name: menu }));
  // Items with a check mark have role menuitemcheckbox.
  await user.click(list.queryByRole('menuitem', { name: item }) ?? list.getByRole('menuitemcheckbox', { name: item }));
}

/** Puts a file in Documents and opens it through Finder, as the user would. */
async function openFile(user: UserEvent, name: string, content: string | Uint8Array<ArrayBuffer>) {
  const bytes = typeof content === 'string' ? new TextEncoder().encode(content) : content;
  const id = await fs().addFile(docsId(), name, bytes);
  useWindowStore.getState().open('finder', { folderId: docsId() });
  render(<Shell />);
  await user.dblClick(within(region('Documents')).getByRole('button', { name }));
  return id;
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
  useClipboardStore.getState().clear();
});

describe('registration', () => {
  it('is registered and opens code files, whatever their case, but not .txt', () => {
    expect(registry.get('code-editor')).toBe(codeEditorManifest);
    expect(registry.forFile('app.TS')?.id).toBe('code-editor');
    expect(registry.forFile('index.html')?.id).toBe('code-editor');
    expect(registry.forFile('logo.svg')?.id).toBe('code-editor');
    expect(registry.forFile('notes.txt')?.id).toBe('text-editor');
  });

  it('reports unsaved changes only when dirty', () => {
    expect(codeEditorManifest.hasUnsavedChanges!({ dirty: true })).toBe(true);
    expect(codeEditorManifest.hasUnsavedChanges!({ dirty: 'true' })).toBe(false);
  });
});

describe('opening and highlighting', () => {
  it('opens a .js file and shows it highlighted', async () => {
    const user = userEvent.setup();
    await openFile(user, 'app.js', 'const x = "hi"; // note\nreturn 42');
    const box = await screen.findByRole('textbox', { name: 'app.js' });
    expect(box).toHaveValue('const x = "hi"; // note\nreturn 42');
    await waitFor(() => expect(tokens('app.js', 'keyword')).toEqual(['const', 'return']));
    expect(tokens('app.js', 'string')).toEqual(['"hi"']);
    expect(tokens('app.js', 'comment')).toEqual(['// note']);
    expect(tokens('app.js', 'number')).toEqual(['42']);
    expect(view('app.js')).toHaveAttribute('aria-hidden', 'true');
    expect(within(region('app.js')).getByText('JavaScript')).toBeInTheDocument();
    expect(within(region('app.js')).getByText('Line 1, Column 1')).toBeInTheDocument();
  });

  it('shows markup in an .html file as text: no image or script element is made', async () => {
    const user = userEvent.setup();
    const html = '</pre><img src=x onerror="window.__pwned=1"><script>window.__pwned=2</script>';
    await openFile(user, 'page.html', html);
    expect(await screen.findByRole('textbox', { name: 'page.html' })).toHaveValue(html);
    await waitFor(() => expect(tokens('page.html', 'tag')).toEqual(['pre', 'img', 'script', 'script']));
    expect(document.querySelector('img')).toBeNull();
    expect(document.querySelector('script')).toBeNull();
    expect(view('page.html').textContent).toContain(html);
    expect((window as { __pwned?: unknown }).__pwned).toBeUndefined();
  });

  it('refuses a file that is not text, whatever its name', async () => {
    const user = userEvent.setup();
    await openFile(user, 'bin.js', new Uint8Array([0, 0xff, 0xfe]));
    expect(await screen.findByText('"bin.js" isn\'t a text document.')).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: 'bin.js' })).not.toBeInTheDocument();
  });

  it('highlights only the first 200 KB and shows the rest as plain text', async () => {
    useWindowStore.getState().open('code-editor', { text: `let a\n${'x'.repeat(HIGHLIGHT_LIMIT)}\nlet b` });
    render(<Shell />);
    await waitFor(() => expect(tokens('untitled', 'keyword')).toEqual(['let']));
    expect(view('untitled').querySelector('.s7-code__rest')?.textContent).toBe(`${'x'.repeat(HIGHLIGHT_LIMIT)}\nlet b`);
  });
});

describe('editing', () => {
  it('edits and saves with Option+S, and asks before closing with unsaved changes', async () => {
    const user = userEvent.setup();
    const id = await openFile(user, 'app.js', 'let a = 1');
    const box = await screen.findByRole('textbox', { name: 'app.js' });
    const status = () => within(region('app.js')).getByRole('status');
    expect(status()).toHaveTextContent('');

    await user.type(box, ';');
    expect(status()).toHaveTextContent('Unsaved changes');
    await user.click(screen.getByRole('button', { name: 'Close app.js' }));
    const alert = screen.getByRole('alertdialog', { name: 'Close "app.js" without saving?' });
    await user.click(within(alert).getByRole('button', { name: 'Cancel' }));
    expect(box).toHaveValue('let a = 1;');

    box.focus();
    await user.keyboard('{Alt>}s{/Alt}');
    await waitFor(() => expect(status()).toHaveTextContent(''));
    expect(await savedText(id)).toBe('let a = 1;');
    await user.click(screen.getByRole('button', { name: 'Close app.js' }));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(windows().map((w) => w.appId)).toEqual(['finder']);
  });

  it('Tab inserts two spaces and Enter keeps the indentation', async () => {
    const user = userEvent.setup();
    useWindowStore.getState().open('code-editor');
    render(<Shell />);
    const box = textbox('untitled');
    await user.click(box);
    await user.keyboard('if (x) {{{Enter}{Tab}y();{Enter}z();');
    expect(box).toHaveValue('if (x) {\n  y();\n  z();');
    expect(box).toHaveFocus();
    expect(windows()[0]!.data).toMatchObject({ text: 'if (x) {\n  y();\n  z();', dirty: true });
  });

  it('Tab indents every selected line', async () => {
    const user = userEvent.setup();
    useWindowStore.getState().open('code-editor', { text: 'a\nb\nc' });
    render(<Shell />);
    const box = textbox('untitled');
    await user.click(box);
    box.setSelectionRange(0, 3);
    await user.keyboard('{Tab}');
    expect(box).toHaveValue('  a\n  b\nc');
  });

  it('does not trap focus: Shift-Tab, or Escape then Tab, leaves the editor', async () => {
    const user = userEvent.setup();
    useWindowStore.getState().open('code-editor', { text: 'x' });
    render(<Shell />);
    const box = textbox('untitled');
    expect(box).toHaveAccessibleDescription(/Escape, then Tab/);

    await user.click(box);
    await user.tab({ shift: true });
    expect(box).not.toHaveFocus();

    await user.click(box);
    await user.keyboard('{Escape}');
    await user.tab();
    expect(box).not.toHaveFocus();
    expect(box).toHaveValue('x');

    // Escape only lets the very next Tab out.
    await user.click(box);
    await user.keyboard('{Escape}a{Tab}');
    expect(box).toHaveFocus();
    expect(box).toHaveValue('xa  ');
  });

  it('shows the line and column of the caret', async () => {
    const user = userEvent.setup();
    useWindowStore.getState().open('code-editor');
    render(<Shell />);
    const box = textbox('untitled');
    await user.type(box, 'ab{Enter}cd');
    expect(within(region('untitled')).getByText('Line 2, Column 3')).toBeInTheDocument();
    await user.keyboard('{ArrowLeft}{ArrowLeft}');
    await waitFor(() => expect(within(region('untitled')).getByText('Line 2, Column 1')).toBeInTheDocument());
  });

  it('pastes from the Edit menu into the editor, and React sees the change', async () => {
    const user = userEvent.setup();
    useWindowStore.getState().open('code-editor', { text: 'a = ;' });
    render(<Shell />);
    const box = textbox('untitled');
    useClipboardStore.getState().setText('"pasted"');
    await user.click(box);
    box.setSelectionRange(4, 4);
    await choose(user, 'Edit', /^Paste/);
    expect(box).toHaveValue('a = "pasted";');
    expect(windows()[0]!.data).toMatchObject({ text: 'a = "pasted";', dirty: true });
    await waitFor(() => expect(tokens('untitled', 'string')).toEqual(['"pasted"']));
  });
});

describe('menus', () => {
  it('saves a new document in Documents as untitled.js, or for the language chosen in View', async () => {
    const user = userEvent.setup();
    useWindowStore.getState().open('code-editor');
    render(<Shell />);
    await user.type(textbox('untitled'), 'let a');
    await choose(user, 'File', /^Save/);
    await waitFor(() => expect(textbox('untitled.js')).toBeInTheDocument());
    expect(await savedText(node('untitled.js', docsId()).id)).toBe('let a');

    await choose(user, 'File', /^New Code Document/);
    await user.type(textbox('untitled'), 'x = 1');
    await choose(user, 'View', /^Python/);
    expect(within(region('untitled')).getByText('Python')).toBeInTheDocument();
    await choose(user, 'File', /^Save/);
    await waitFor(() => expect(textbox('untitled.py')).toBeInTheDocument());
  });

  it('View lists languages with the current one checked, and toggles line wrapping', async () => {
    const user = userEvent.setup();
    useWindowStore.getState().open('code-editor', { text: 'a: 1' });
    render(<Shell />);
    await user.click(screen.getByRole('menuitem', { name: 'View' }));
    const menu = screen.getByRole('menu', { name: 'View' });
    expect(within(menu).getByRole('menuitemcheckbox', { name: /JavaScript/ })).toHaveAttribute('aria-checked', 'true');
    expect(within(menu).getByRole('menuitemcheckbox', { name: /YAML/ })).toHaveAttribute('aria-checked', 'false');
    await user.click(within(menu).getByRole('menuitemcheckbox', { name: /YAML/ }));
    await waitFor(() => expect(tokens('untitled', 'attr')).toEqual(['a']));

    await choose(user, 'View', /^Wrap Lines/);
    expect(windows()[0]!.data.wrap).toBe(true);
    expect(region('untitled').querySelector('.s7-code--wrap')).not.toBeNull();
    expect(textbox('untitled')).toHaveAttribute('wrap', 'soft');
  });

  it('reverts to the saved text after asking', async () => {
    const user = userEvent.setup();
    await openFile(user, 'style.css', 'a { color: red }');
    const box = await screen.findByRole('textbox', { name: 'style.css' });
    await user.type(box, 'x');
    await choose(user, 'File', /^Revert to Saved/);
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Revert' }));
    await waitFor(() => expect(box).toHaveValue('a { color: red }'));
  });

  it('exports the text in the window as plain bytes', async () => {
    const user = userEvent.setup();
    const blobs: Blob[] = [];
    const createObjectURL = vi.fn((b: Blob) => (blobs.push(b), 'blob:test'));
    Object.assign(URL, { createObjectURL, revokeObjectURL: vi.fn() });
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      expect(this.download).toBe('app.py');
    });
    await openFile(user, 'app.py', 'print("hi") # é');
    const box = await screen.findByRole('textbox', { name: 'app.py' });
    await user.type(box, '\u00a0!');
    await choose(user, 'File', /^Export/);
    expect(click).toHaveBeenCalledTimes(1);
    expect(blobs[0]!.type).toBe('application/octet-stream');
    expect(await blobs[0]!.text()).toBe('print("hi") # é\u00a0!');
    click.mockRestore();
  });
});

it('keeps the editor and its highlighted copy in step while typing', async () => {
  const user = userEvent.setup();
  useWindowStore.getState().open('code-editor');
  render(<Shell />);
  await user.type(textbox('untitled'), 'let a{Enter}{Enter}b');
  await waitFor(() => expect(tokens('untitled', 'keyword')).toEqual(['let']));
  const lines = [...view('untitled').querySelectorAll('.s7-code__line')];
  expect(lines.map((l) => l.querySelector('.s7-code__num')?.textContent)).toEqual(['1', '2', '3']);
  act(() => useWindowStore.getState().setData(windows()[0]!.id, { text: 'one line' }));
  expect(view('untitled').querySelectorAll('.s7-code__line')).toHaveLength(1);
});
