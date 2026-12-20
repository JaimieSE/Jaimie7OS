import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { registry } from '../core/applications/registry';
import type { AppManifest } from '../core/applications/types';
import { useFsStore } from '../core/filesystem/fsStore';
import { children, ROOT, TRASH } from '../core/filesystem/tree';
import { db, readValue } from '../core/persistence/db';
import { DEFAULT_SETTINGS } from '../core/settings/settings';
import { useSettingsStore } from '../core/settings/settingsStore';
import { useWindowStore } from '../core/windows/windowStore';
import { ContextMenu } from '../shell/ContextMenu/ContextMenu';
import { Desktop } from '../shell/Desktop/Desktop';
import { useDesktopStore } from '../shell/Desktop/desktopStore';
import { AlertDialog } from '../shell/Dialogs/AlertDialog';
import { useAlertStore } from '../core/dialogs/alertStore';
import { MenuBar } from '../shell/MenuBar/MenuBar';
import { APPS, registerApps } from '.';

registerApps();

const XSS = '<img src=x onerror=alert(1)>';
const xssManifest: AppManifest = {
  id: 'xss-title-test',
  name: XSS,
  version: '0.0.0',
  icon: 'info',
  description: XSS,
  component: () => <p>{XSS}</p>,
  window: { width: 200, height: 100, minWidth: 100, minHeight: 50 },
  title: () => XSS,
};
registry.register(xssManifest);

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

const windows = () => useWindowStore.getState().windows;
const appIds = () => windows().map((w) => w.appId);

/** The id of the item named `name` in a folder. */
const idOf = (name: string, parentId = ROOT) => children(useFsStore.getState().tree, parentId).find((n) => n.name === name)!.id;

beforeEach(async () => {
  await Promise.all([db.kv.clear(), db.nodes.clear(), db.contents.clear()]);
  useFsStore.setState({ tree: {}, status: 'loading' });
  await useFsStore.getState().load();
  useWindowStore.setState({ windows: [], nextZ: 1, nextId: 1 });
  useDesktopStore.setState({ selectedIcon: null, contextMenu: null, phase: 'running' });
  useAlertStore.setState({ alert: null });
  useSettingsStore.setState({ settings: { ...DEFAULT_SETTINGS, menuBlinks: 0 }, storage: 'ok' });
});

describe('app registry', () => {
  it('registerApps is idempotent and registers every app', () => {
    registerApps();
    for (const app of APPS) expect(registry.get(app.id)).toBe(app);
  });

  it('opens a window for each registered app', () => {
    render(<Shell />);
    for (const app of APPS) expect(useWindowStore.getState().open(app.id)).not.toBeNull();
    expect(appIds()).toEqual(APPS.map((a) => a.id));
  });

  it('refuses unknown app ids', () => {
    expect(useWindowStore.getState().open('no-such-app')).toBeNull();
  });

  it('focuses the existing window of a single-instance app instead of opening another', () => {
    const first = useWindowStore.getState().open('about');
    useWindowStore.getState().open('finder', { folderId: ROOT });
    expect(useWindowStore.getState().open('about')).toBe(first);
    expect(appIds()).toEqual(['about', 'finder']);
  });
});

describe('Finder', () => {
  it('lists the folder by icon, then by name from the View menu', async () => {
    const user = userEvent.setup();
    useWindowStore.getState().open('finder', { folderId: ROOT });
    render(<Shell />);
    const win = screen.getByRole('region', { name: 'Seven HD' });
    expect(within(win).getByText('2 items')).toBeInTheDocument();
    expect(within(win).queryByRole('table')).not.toBeInTheDocument();

    await user.click(screen.getByRole('menuitem', { name: 'View' }));
    expect(screen.getByRole('menuitemcheckbox', { name: /by Icon/ })).toHaveAttribute('aria-checked', 'true');
    await user.click(screen.getByRole('menuitemcheckbox', { name: /by Name/ }));

    const table = within(win).getByRole('table', { name: 'Seven HD contents' });
    expect(within(table).getByText('Documents')).toBeInTheDocument();
    expect(windows()[0]!.data.view).toBe('list');

    await user.click(screen.getByRole('menuitem', { name: 'View' }));
    expect(screen.getByRole('menuitemcheckbox', { name: /by Name/ })).toHaveAttribute('aria-checked', 'true');
  });

  it('disables the View menu when no Finder window is active', async () => {
    const user = userEvent.setup();
    render(<Shell />);
    await user.click(screen.getByRole('menuitem', { name: 'View' }));
    expect(screen.getByRole('menuitem', { name: 'by Name' })).toHaveAttribute('aria-disabled', 'true');
  });

  it('opens a folder in a new window on double-click', async () => {
    const user = userEvent.setup();
    useWindowStore.getState().open('finder', { folderId: ROOT });
    render(<Shell />);
    const win = screen.getByRole('region', { name: 'Seven HD' });
    await user.dblClick(within(win).getByRole('button', { name: 'Documents' }));

    expect(windows()).toHaveLength(2);
    expect(windows()[1]!.data).toMatchObject({ folderId: idOf('Documents'), title: 'Documents' });
    const docs = screen.getByRole('region', { name: 'Documents' });
    expect(docs).toHaveClass('s7-window--active');
    expect(within(docs).getByText('1 item')).toBeInTheDocument();
    expect(within(docs).getByRole('button', { name: 'Welcome.txt' })).toBeInTheDocument();
  });

  it('opens a folder from list view with Enter, keeping list view', async () => {
    const user = userEvent.setup();
    useWindowStore.getState().open('finder', { folderId: ROOT, view: 'list' });
    render(<Shell />);
    within(screen.getByRole('region', { name: 'Seven HD' })).getByText('System Folder').closest('tr')!.focus();
    await user.keyboard('{Enter}');
    expect(windows()[1]!.data).toMatchObject({ folderId: idOf('System Folder'), view: 'list' });
    expect(screen.getByRole('region', { name: 'System Folder' })).toHaveTextContent('This folder is empty.');
  });

  it('shows an alert when no app can open a document', async () => {
    const user = userEvent.setup();
    await useFsStore.getState().addFile(idOf('Documents'), 'notes.rtf', new TextEncoder().encode('{\\rtf1 notes}'));
    useWindowStore.getState().open('finder', { folderId: idOf('Documents') });
    render(<Shell />);
    await user.dblClick(screen.getByRole('button', { name: 'notes.rtf' }));

    const alert = screen.getByRole('alertdialog', { name: 'There\'s no application that can open "notes.rtf".' });
    await user.click(within(alert).getByRole('button', { name: 'OK' }));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(windows()).toHaveLength(1);
  });

  it('shows empty and missing folders', () => {
    useWindowStore.getState().open('finder', { folderId: idOf('System Folder') });
    useWindowStore.getState().open('finder', { folderId: TRASH });
    useWindowStore.getState().open('finder', { folderId: 'nowhere' });
    render(<Shell />);
    expect(screen.getByRole('region', { name: 'System Folder' })).toHaveTextContent('This folder is empty.');
    expect(screen.getByRole('region', { name: 'Trash' })).toHaveTextContent('The Trash is empty.');
    // A missing folder falls back to the disk's title.
    expect(screen.getByRole('region', { name: 'Seven HD' })).toHaveTextContent("This folder can't be found.");
  });
});

describe('Control Panels', () => {
  const saved = () => readValue('settings') as Promise<Record<string, unknown> | undefined>;

  function openPanels() {
    useWindowStore.getState().open('control-panels');
    render(<Shell />);
    return screen.getByRole('region', { name: 'Control Panels' });
  }

  it('changes the desktop pattern and saves it', async () => {
    const user = userEvent.setup();
    const win = openPanels();
    const desktop = screen.getByRole('main', { name: 'Desktop' });
    const before = desktop.style.backgroundImage;

    await user.click(within(win).getByRole('radio', { name: 'Bricks' }));
    expect(within(win).getByRole('radio', { name: 'Bricks' })).toBeChecked();
    expect(useSettingsStore.getState().settings.desktopPattern).toBe('bricks');
    expect(desktop.style.backgroundImage).not.toBe(before);
    await waitFor(async () => expect(await saved()).toMatchObject({ desktopPattern: 'bricks' }));
  });

  it('changes menu blinking and saves it', async () => {
    const user = userEvent.setup();
    const win = openPanels();
    const group = within(win).getByRole('radiogroup', { name: 'Menu blinking' });
    expect(within(group).getByRole('radio', { name: 'Off' })).toBeChecked();

    await user.click(within(group).getByRole('radio', { name: '3' }));
    expect(useSettingsStore.getState().settings.menuBlinks).toBe(3);
    await waitFor(async () => expect(await saved()).toMatchObject({ menuBlinks: 3 }));
  });

  it('turns alert sounds off and saves it', async () => {
    const user = userEvent.setup();
    const win = openPanels();
    const box = within(win).getByRole('checkbox', { name: 'Play alert sounds' });
    expect(box).toBeChecked();
    expect(within(win).getByRole('button', { name: 'Test sound' })).toBeEnabled();

    await user.click(box);
    expect(box).not.toBeChecked();
    expect(useSettingsStore.getState().settings.soundEnabled).toBe(false);
    expect(within(win).getByRole('button', { name: 'Test sound' })).toBeDisabled();
    await waitFor(async () => expect(await saved()).toMatchObject({ soundEnabled: false }));
  });

  it('says when settings cannot be saved', () => {
    useSettingsStore.setState({ storage: 'unavailable' });
    const win = openPanels();
    expect(within(win).getAllByRole('status').some((s) => s.textContent?.includes("won't let SEVEN OS save settings"))).toBe(true);
  });
});

describe('About', () => {
  it('shows the version and the open window count', () => {
    useWindowStore.getState().open('finder', { folderId: ROOT });
    useWindowStore.getState().open('about');
    render(<Shell />);
    const win = screen.getByRole('region', { name: 'About SEVEN OS' });
    expect(win).toHaveTextContent('Version 0.1.0');
    expect(within(win).getByText('Open windows').nextElementSibling).toHaveTextContent('2');
  });
});

describe('security', () => {
  it('renders an app title containing markup as text', async () => {
    const user = userEvent.setup();
    useWindowStore.getState().open(xssManifest.id);
    render(<Shell />);

    expect(screen.getByRole('heading', { name: XSS })).toHaveTextContent(XSS);
    expect(screen.getByRole('button', { name: `Close ${XSS}` })).toBeInTheDocument();
    expect(screen.getByLabelText('Active application')).toHaveTextContent(XSS);

    await user.click(screen.getByRole('menuitem', { name: 'System' }));
    expect(screen.getByRole('menuitem', { name: XSS })).toBeInTheDocument();
    expect(document.querySelector('img')).toBeNull();
  });
});
