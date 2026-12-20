import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { registerApps } from '../apps';
import { useFsStore } from '../core/filesystem/fsStore';
import { db } from '../core/persistence/db';
import { ROOT } from '../core/filesystem/tree';
import { DEFAULT_SETTINGS } from '../core/settings/settings';
import { useSettingsStore } from '../core/settings/settingsStore';
import { MENU_BAR_HEIGHT } from '../core/windows/geometry';
import { useWindowStore } from '../core/windows/windowStore';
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
      <AlertDialog />
    </>
  );
}

const store = () => useWindowStore.getState();
const user = () => userEvent.setup();

/** Opens a window after the first render, letting React catch up. */
function open(appId: string, data?: Record<string, unknown>): string {
  let id = '';
  act(() => {
    id = store().open(appId, data)!;
  });
  return id;
}

async function choose(u: ReturnType<typeof userEvent.setup>, item: string) {
  await u.click(screen.getByRole('menuitem', { name: 'Special' }));
  const menu = screen.getByRole('menu', { name: 'Special' });
  await u.click(within(menu).getByRole('menuitem', { name: item }));
}

function specialItem(name: string) {
  return within(screen.getByRole('menu', { name: 'Special' })).getByText(name, { exact: true }).closest('li')!;
}

beforeEach(async () => {
  await Promise.all([db.kv.clear(), db.nodes.clear(), db.contents.clear()]);
  useFsStore.setState({ tree: {}, status: 'loading' });
  await useFsStore.getState().load();
  useWindowStore.setState({ windows: [], nextZ: 1, nextId: 1, currentDesktop: 1 });
  useDesktopStore.setState({ selectedIcon: null, contextMenu: null, phase: 'running' });
  useAlertStore.setState({ alert: null });
  useSettingsStore.setState({ settings: { ...DEFAULT_SETTINGS, menuBlinks: 0 }, storage: 'ok' });
});

describe('Special menu: snapping', () => {
  it('snaps the active window to the left and right halves', async () => {
    const u = user();
    render(<Shell />);
    const id = open('finder');
    await choose(u, 'Snap Window Left');
    const half = Math.floor(window.innerWidth / 2);
    expect(store().windows.find((w) => w.id === id)).toMatchObject({ x: 0, y: MENU_BAR_HEIGHT, width: half });
    await choose(u, 'Snap Window Right');
    expect(store().windows.find((w) => w.id === id)).toMatchObject({ x: half, width: window.innerWidth - half });
  });

  it('disables snapping with no window or a window that cannot be resized', async () => {
    const u = user();
    render(<Shell />);
    await u.click(screen.getByRole('menuitem', { name: 'Special' }));
    expect(specialItem('Snap Window Left')).toHaveAttribute('aria-disabled', 'true');
    expect(specialItem('Snap Window Right')).toHaveAttribute('aria-disabled', 'true');
    await u.keyboard('{Escape}');
    open('calculator');
    await u.click(screen.getByRole('menuitem', { name: 'Special' }));
    expect(specialItem('Snap Window Left')).toHaveAttribute('aria-disabled', 'true');
    expect(specialItem('Move Window to Desktop 2')).not.toHaveAttribute('aria-disabled');
  });
});

describe('Special menu: desktops', () => {
  it('checks the current desktop and switches desktops', async () => {
    const u = user();
    render(<Shell />);
    open('finder', { folderId: ROOT });
    expect(screen.getByText('Desktop 1')).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Seven HD' })).toBeInTheDocument();

    await u.click(screen.getByRole('menuitem', { name: 'Special' }));
    const menu = screen.getByRole('menu', { name: 'Special' });
    expect(within(menu).getByRole('menuitemcheckbox', { name: 'Desktop 1' })).toHaveAttribute('aria-checked', 'true');
    expect(within(menu).getByRole('menuitemcheckbox', { name: 'Desktop 2' })).toHaveAttribute('aria-checked', 'false');
    await u.click(within(menu).getByRole('menuitemcheckbox', { name: 'Desktop 2' }));

    expect(store().currentDesktop).toBe(2);
    expect(screen.queryByRole('region', { name: 'Seven HD' })).not.toBeInTheDocument();
    expect(screen.getByText('Desktop 2')).toBeInTheDocument();
    expect(screen.getByLabelText('Active application')).toHaveTextContent('Finder');
    // Desktop icons are shared.
    expect(document.querySelector('[data-icon-id="hd"]')).toBeInTheDocument();

    await u.click(screen.getByRole('menuitem', { name: 'Special' }));
    await u.click(within(screen.getByRole('menu', { name: 'Special' })).getByRole('menuitemcheckbox', { name: 'Desktop 1' }));
    expect(screen.getByRole('region', { name: 'Seven HD' })).toBeInTheDocument();
  });

  it('moves the active window to the next desktop', async () => {
    const u = user();
    render(<Shell />);
    const id = open('finder', { folderId: ROOT });
    await choose(u, 'Move Window to Desktop 2');
    expect(store().windows.find((w) => w.id === id)?.desktop).toBe(2);
    expect(screen.queryByRole('region', { name: 'Seven HD' })).not.toBeInTheDocument();
    expect(store().currentDesktop).toBe(1);
  });

  it('Close Window acts on the current desktop only', async () => {
    const u = user();
    render(<Shell />);
    const a = open('finder');
    act(() => store().switchDesktop(2));
    await u.keyboard('{Alt>}w{/Alt}');
    expect(store().windows.map((w) => w.id)).toEqual([a]);
  });

  it('announces the current desktop politely', () => {
    render(<Shell />);
    const status = screen.getByText('Desktop 1');
    expect(status).toHaveAttribute('role', 'status');
    expect(status).toHaveAttribute('aria-live', 'polite');
  });
});
