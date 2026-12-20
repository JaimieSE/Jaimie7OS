import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { registry } from '../../core/applications/registry';
import { useFsStore } from '../../core/filesystem/fsStore';
import { children, ROOT, TRASH } from '../../core/filesystem/tree';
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
import { APPS, registerApps } from '..';
import { terminalManifest } from './manifest';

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
const idOf = (name: string, parentId = ROOT) => children(fs().tree, parentId).find((n) => n.name === name)?.id;
const output = () => screen.getByRole('log', { name: 'Terminal output' });
const command = () => screen.getByRole('textbox', { name: 'Command' });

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

describe('Terminal', () => {
  it('is registered and opens from the System menu', async () => {
    const user = userEvent.setup();
    expect(APPS).toContain(terminalManifest);
    expect(registry.get('terminal')).toBe(terminalManifest);
    render(<Shell />);
    await user.click(screen.getByRole('menuitem', { name: 'System' }));
    await user.click(within(screen.getByRole('menu', { name: 'System' })).getByRole('menuitem', { name: 'Terminal' }));
    expect(windows().map((w) => w.appId)).toEqual(['terminal']);
    expect(screen.getByRole('region', { name: 'Terminal' })).toBeInTheDocument();
    expect(command()).toHaveFocus();
    expect(output()).toHaveAttribute('aria-live', 'polite');
  });

  it('runs a command and shows its output as text', async () => {
    const user = userEvent.setup();
    useWindowStore.getState().open('terminal');
    render(<Shell />);
    await user.type(command(), 'ls{Enter}');
    expect(await within(output()).findByText('Documents')).toBeInTheDocument();
    expect(within(output()).getByText('System Folder')).toBeInTheDocument();
    expect(within(output()).getByText('/ > ls')).toBeInTheDocument();
    expect(command()).toHaveValue('');

    await user.type(command(), 'nonsense{Enter}');
    expect(await within(output()).findByText('"nonsense" isn\'t a command. Type help for a list.')).toBeInTheDocument();

    await user.type(command(), 'echo "<b>bold</b>"{Enter}');
    expect(await within(output()).findByText('<b>bold</b>')).toBeInTheDocument();
    expect(output().querySelector('b')).toBeNull();
  });

  it('steps through history with Up and Down', async () => {
    const user = userEvent.setup();
    useWindowStore.getState().open('terminal');
    render(<Shell />);
    await user.type(command(), 'pwd{Enter}');
    await user.type(command(), 'echo one{Enter}');
    await within(output()).findByText('one');
    await user.type(command(), 'draft');
    await user.keyboard('{ArrowUp}');
    expect(command()).toHaveValue('echo one');
    await user.keyboard('{ArrowUp}');
    expect(command()).toHaveValue('pwd');
    await user.keyboard('{ArrowUp}');
    expect(command()).toHaveValue('pwd');
    await user.keyboard('{ArrowDown}');
    expect(command()).toHaveValue('echo one');
    await user.keyboard('{ArrowDown}');
    expect(command()).toHaveValue('draft');
  });

  it('makes a folder in the store with mkdir and follows cd in the prompt and window data', async () => {
    const user = userEvent.setup();
    useWindowStore.getState().open('terminal');
    render(<Shell />);
    await user.type(command(), 'mkdir Projects{Enter}');
    await waitFor(() => expect(idOf('Projects')).toBeDefined());
    expect(fs().tree[idOf('Projects')!]).toMatchObject({ kind: 'folder', parentId: ROOT });

    await user.type(command(), 'cd Projects{Enter}');
    await waitFor(() => expect(windows()[0]!.data.cwd).toBe(idOf('Projects')));
    await user.type(command(), 'pwd{Enter}');
    expect(await within(output()).findByText('/Projects')).toBeInTheDocument();
    expect(within(output()).getByText('/Projects > pwd')).toBeInTheDocument();
  });

  it('shows filesystem errors as lines, not alerts', async () => {
    const user = userEvent.setup();
    useWindowStore.getState().open('terminal');
    render(<Shell />);
    await user.type(command(), 'rm /{Enter}');
    expect(await within(output()).findByText('Seven HD can\'t be moved to the Trash.')).toBeInTheDocument();
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('falls back to Seven HD when the saved folder is missing or in the Trash', async () => {
    const user = userEvent.setup();
    const docs = idOf('Documents')!;
    await fs().trash(docs);
    useWindowStore.getState().open('terminal', { cwd: docs });
    useWindowStore.getState().open('terminal', { cwd: 42 });
    render(<Shell />);
    const [first, second] = screen.getAllByRole('textbox', { name: 'Command' });
    await user.type(first!, 'pwd{Enter}');
    await user.type(second!, 'cd Trash{Enter}');
    const logs = screen.getAllByRole('log', { name: 'Terminal output' });
    expect(await within(logs[0]!).findByText('/', { exact: true })).toBeInTheDocument();
    expect(await within(logs[1]!).findByText('"Trash" can\'t be found.')).toBeInTheDocument();
    expect(fs().tree[docs]!.parentId).toBe(TRASH);
  });

  it('clear empties the log and clicking the log keeps focus in the command line', async () => {
    const user = userEvent.setup();
    useWindowStore.getState().open('terminal');
    render(<Shell />);
    await user.type(command(), 'echo hi{Enter}');
    await within(output()).findByText('hi');
    await user.type(command(), 'clear{Enter}');
    await waitFor(() => expect(within(output()).queryByText('hi')).toBeNull());
    command().blur();
    await user.click(output());
    expect(command()).toHaveFocus();
  });
});
