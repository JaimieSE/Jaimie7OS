import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { App } from '../App';
import { registerApps } from '../apps';
import { useFsStore } from '../core/filesystem/fsStore';
import { ROOT } from '../core/filesystem/tree';
import { db } from '../core/persistence/db';
import { DEFAULT_SETTINGS } from '../core/settings/settings';
import { useSettingsStore } from '../core/settings/settingsStore';
import { MENU_BAR_HEIGHT } from '../core/windows/geometry';
import { selectActiveWindow, useWindowStore } from '../core/windows/windowStore';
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

const windows = () => useWindowStore.getState().windows;
const appIds = () => windows().map((w) => w.appId);
const menuTitle = (name: string) => screen.getByRole('menuitem', { name });
const icon = (id: string) => document.querySelector<HTMLElement>(`[data-icon-id="${id}"]`)!;

beforeEach(async () => {
  await Promise.all([db.kv.clear(), db.nodes.clear(), db.contents.clear()]);
  useFsStore.setState({ tree: {}, status: 'loading' });
  await useFsStore.getState().load();
  useWindowStore.setState({ windows: [], nextZ: 1, nextId: 1 });
  useDesktopStore.setState({ selectedIcon: null, contextMenu: null, phase: 'running' });
  useAlertStore.setState({ alert: null });
  // No blinking, so chosen items act at once.
  useSettingsStore.setState({ settings: { ...DEFAULT_SETTINGS, menuBlinks: 0 }, storage: 'ok' });
});

describe('App startup', () => {
  it('shows the welcome screen, then the desktop once settings load', async () => {
    useDesktopStore.setState({ phase: 'starting' });
    render(<App />);
    expect(screen.getByText('Welcome to SEVEN OS')).toBeInTheDocument();
    expect(await screen.findByRole('menubar')).toBeInTheDocument();
    expect(screen.getByRole('main', { name: 'Desktop' })).toBeInTheDocument();
  });
});

describe('menu bar', () => {
  it('opens a menu and chooses an item', async () => {
    const user = userEvent.setup();
    render(<Shell />);
    await user.click(menuTitle('System'));
    const menu = screen.getByRole('menu', { name: 'System' });
    await user.click(within(menu).getByRole('menuitem', { name: 'About SEVEN OS…' }));
    expect(appIds()).toEqual(['about']);
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'About SEVEN OS' })).toBeInTheDocument();
  });

  it('launches registered apps from the System menu', async () => {
    const user = userEvent.setup();
    render(<Shell />);
    await user.click(menuTitle('System'));
    await user.click(within(screen.getByRole('menu')).getByRole('menuitem', { name: 'Control Panels' }));
    expect(appIds()).toEqual(['control-panels']);
    expect(screen.getByLabelText('Active application')).toHaveTextContent('Control Panels');
  });

  it('blinks the chosen item before acting when Menu Blinking is on', async () => {
    useSettingsStore.setState({ settings: { ...DEFAULT_SETTINGS, menuBlinks: 1 } });
    const user = userEvent.setup();
    render(<Shell />);
    await user.click(menuTitle('System'));
    await user.click(screen.getByRole('menuitem', { name: 'About SEVEN OS…' }));
    expect(appIds()).toEqual([]);
    await waitFor(() => expect(appIds()).toEqual(['about']));
  });

  it("doesn't run an item when its menu is closed mid-blink", async () => {
    useSettingsStore.setState({ settings: { ...DEFAULT_SETTINGS, menuBlinks: 3 } });
    const user = userEvent.setup();
    render(<Shell />);
    await user.pointer({ keys: '[MouseRight]', target: icon('about') });
    await user.click(within(screen.getByRole('menu', { name: 'Context menu' })).getByRole('menuitem', { name: 'Open' }));
    fireEvent.pointerDown(screen.getByRole('main', { name: 'Desktop' }));
    expect(screen.queryByRole('menu', { name: 'Context menu' })).not.toBeInTheDocument();
    await new Promise((r) => setTimeout(r, 600));
    expect(appIds()).toEqual([]);
  });

  it('keeps a long context menu below the menu bar on a short screen', () => {
    const height = window.innerHeight;
    window.innerHeight = 200;
    try {
      const items = Array.from({ length: 30 }, (_, i) => ({ label: `Item ${i}`, action: () => {} }));
      act(() => useDesktopStore.getState().openContextMenu(10, 150, items));
      render(<ContextMenu />);
      const box = screen.getByRole('menu', { name: 'Context menu' }).parentElement!;
      expect(parseFloat(box.style.top)).toBe(MENU_BAR_HEIGHT);
    } finally {
      window.innerHeight = height;
      act(() => useDesktopStore.getState().closeContextMenu());
    }
  });

  it('ignores disabled items', async () => {
    const user = userEvent.setup();
    render(<Shell />);
    await user.click(menuTitle('Edit'));
    const undo = screen.getByRole('menuitem', { name: /Undo/ });
    expect(undo).toHaveAttribute('aria-disabled', 'true');
    await user.click(undo);
    expect(screen.getByRole('menu', { name: 'Edit' })).toBeInTheDocument();
    expect(windows()).toEqual([]);
  });

  it('closes on Escape and returns focus to the menu title', async () => {
    const user = userEvent.setup();
    render(<Shell />);
    await user.click(menuTitle('Special'));
    expect(screen.getByRole('menu', { name: 'Special' })).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(menuTitle('Special')).toHaveFocus();
  });

  it('moves between items with Up/Down and between menus with Left/Right', async () => {
    const user = userEvent.setup();
    render(<Shell />);
    menuTitle('Special').focus();
    await user.keyboard('{Enter}');
    expect(screen.getByRole('menuitem', { name: 'Clean Up Desktop' })).toHaveFocus();
    await user.keyboard('{ArrowDown}'); // skips "Empty Trash…" and the window items, disabled with no window or empty Trash
    expect(screen.getByRole('menuitemcheckbox', { name: 'Desktop 1' })).toHaveFocus();
    await user.keyboard('{ArrowUp}{ArrowUp}'); // wraps to the bottom
    expect(screen.getByRole('menuitem', { name: 'Shut Down' })).toHaveFocus();

    await user.keyboard('{ArrowRight}'); // Special is last, so wraps to System
    expect(screen.getByRole('menu', { name: 'System' })).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: 'About SEVEN OS…' })).toHaveFocus();
    await user.keyboard('{ArrowLeft}');
    expect(screen.getByRole('menu', { name: 'Special' })).toBeInTheDocument();
  });

  it('chooses the focused item with Enter', async () => {
    const user = userEvent.setup();
    render(<Shell />);
    menuTitle('File').focus();
    await user.keyboard('{Enter}');
    expect(screen.getByRole('menuitem', { name: /New Finder Window/ })).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(appIds()).toEqual(['finder']);
  });
});

describe('Option-key shortcuts', () => {
  it('Option-N opens a Finder window and Option-W closes the active one', async () => {
    const user = userEvent.setup();
    render(<Shell />);
    await user.keyboard('{Alt>}n{/Alt}');
    await user.keyboard('{Alt>}n{/Alt}');
    expect(appIds()).toEqual(['finder', 'finder']);
    const active = selectActiveWindow(useWindowStore.getState())!.id;

    await user.keyboard('{Alt>}w{/Alt}');
    expect(windows().map((w) => w.id)).not.toContain(active);
    expect(windows()).toHaveLength(1);
  });

  it('do nothing while an alert is showing', async () => {
    const user = userEvent.setup();
    render(<Shell />);
    useWindowStore.getState().open('about');
    useAlertStore.getState().show({ message: 'Hi', buttons: [{ label: 'OK', isDefault: true }] });
    await user.keyboard('{Alt>}w{/Alt}');
    expect(appIds()).toEqual(['about']);
  });
});

describe('windows', () => {
  it('closes with the close box', async () => {
    const user = userEvent.setup();
    useWindowStore.getState().open('about');
    render(<Shell />);
    await user.click(screen.getByRole('button', { name: 'Close About SEVEN OS' }));
    expect(windows()).toEqual([]);
    expect(screen.queryByRole('region', { name: 'About SEVEN OS' })).not.toBeInTheDocument();
  });

  it('zooms and unzooms with the zoom box', async () => {
    const user = userEvent.setup();
    useWindowStore.getState().open('finder', { folderId: ROOT });
    render(<Shell />);
    const before = windows()[0]!.width;
    await user.click(screen.getByRole('button', { name: 'Zoom Seven HD' }));
    expect(windows()[0]!.width).toBeGreaterThan(before);
    await user.click(screen.getByRole('button', { name: 'Zoom Seven HD' }));
    expect(windows()[0]!.width).toBe(before);
  });

  it('has no zoom box when the app is not resizable', () => {
    useWindowStore.getState().open('about');
    render(<Shell />);
    expect(screen.queryByRole('button', { name: 'Zoom About SEVEN OS' })).not.toBeInTheDocument();
  });

  it('makes a clicked inactive window active', async () => {
    const user = userEvent.setup();
    useWindowStore.getState().open('finder', { folderId: ROOT });
    useWindowStore.getState().open('about');
    render(<Shell />);
    const finder = screen.getByRole('region', { name: 'Seven HD' });
    const about = screen.getByRole('region', { name: 'About SEVEN OS' });
    expect(about).toHaveClass('s7-window--active');
    expect(finder).not.toHaveClass('s7-window--active');

    await user.click(within(finder).getByRole('heading', { name: 'Seven HD' }));
    expect(finder).toHaveClass('s7-window--active');
    expect(about).not.toHaveClass('s7-window--active');
  });
});

describe('desktop icons', () => {
  it.each([
    ['hd', 'finder'],
    ['control-panels', 'control-panels'],
    ['about', 'about'],
    ['trash', 'finder'],
  ])('double-clicking %s opens %s', async (iconId, appId) => {
    const user = userEvent.setup();
    render(<Shell />);
    await user.dblClick(icon(iconId));
    expect(appIds()).toContain(appId);
  });

  it('opens the Trash folder from the Trash icon', async () => {
    const user = userEvent.setup();
    render(<Shell />);
    await user.dblClick(icon('trash'));
    expect(screen.getByRole('region', { name: 'Trash' })).toHaveTextContent('The Trash is empty.');
  });

  it('selects on a single click without opening', async () => {
    const user = userEvent.setup();
    render(<Shell />);
    await user.click(icon('hd'));
    expect(icon('hd')).toHaveClass('s7-desktop-icon--selected');
    expect(useDesktopStore.getState().selectedIcon).toBe('hd');
    expect(windows()).toEqual([]);

    await user.click(icon('about'));
    expect(icon('hd')).not.toHaveClass('s7-desktop-icon--selected');
    expect(icon('about')).toHaveClass('s7-desktop-icon--selected');
  });

  it('opens with Enter', async () => {
    const user = userEvent.setup();
    render(<Shell />);
    icon('control-panels').focus();
    await user.keyboard('{Enter}');
    expect(appIds()).toEqual(['control-panels']);
  });

  it('File > Open opens the selected icon', async () => {
    const user = userEvent.setup();
    render(<Shell />);
    await user.click(icon('about'));
    await user.click(menuTitle('File'));
    await user.click(screen.getByRole('menuitem', { name: /^Open/ }));
    expect(appIds()).toEqual(['about']);
  });

  it('shows a context menu with Open on right-click', async () => {
    const user = userEvent.setup();
    render(<Shell />);
    await user.pointer({ keys: '[MouseRight]', target: icon('about') });
    const menu = screen.getByRole('menu', { name: 'Context menu' });
    expect(useDesktopStore.getState().selectedIcon).toBe('about');
    await user.click(within(menu).getByRole('menuitem', { name: 'Open' }));
    expect(appIds()).toEqual(['about']);
    expect(screen.queryByRole('menu', { name: 'Context menu' })).not.toBeInTheDocument();
  });

  it('shows the desktop context menu on right-click of the background', async () => {
    const user = userEvent.setup();
    render(<Shell />);
    await user.pointer({ keys: '[MouseRight]', target: screen.getByRole('main', { name: 'Desktop' }) });
    await user.click(screen.getByRole('menuitem', { name: 'Change Desktop Pattern…' }));
    expect(appIds()).toEqual(['control-panels']);
  });
});

describe('Special menu', () => {
  it('Restart… asks first, and Cancel keeps windows open', async () => {
    const user = userEvent.setup();
    useWindowStore.getState().open('finder', { folderId: ROOT });
    useWindowStore.getState().open('about');
    render(<Shell />);
    await user.click(menuTitle('Special'));
    await user.click(screen.getByRole('menuitem', { name: 'Restart…' }));

    const alert = screen.getByRole('alertdialog', { name: 'Restart SEVEN OS?' });
    // Return activates the default button, so it must start with focus.
    expect(within(alert).getByRole('button', { name: 'Restart' })).toHaveFocus();
    await user.click(within(alert).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(appIds()).toEqual(['finder', 'about']);
    expect(useDesktopStore.getState().phase).toBe('running');
  });

  it('Escape in the Restart alert cancels', async () => {
    const user = userEvent.setup();
    useWindowStore.getState().open('about');
    render(<Shell />);
    await user.click(menuTitle('Special'));
    await user.click(screen.getByRole('menuitem', { name: 'Restart…' }));
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(appIds()).toEqual(['about']);
  });

  it('Restart closes all windows', async () => {
    const user = userEvent.setup();
    useWindowStore.getState().open('about');
    render(<Shell />);
    await user.click(menuTitle('Special'));
    await user.click(screen.getByRole('menuitem', { name: 'Restart…' }));
    await user.click(screen.getByRole('button', { name: 'Restart' }));
    expect(windows()).toEqual([]);
    expect(useDesktopStore.getState().phase).toBe('starting');
  });
});

describe('Option shortcuts in text fields', () => {
  it('lets Option type a character in a text field instead of running a shortcut', () => {
    render(
      <>
        <MenuBar />
        <input aria-label="Field" />
      </>,
    );
    const field = screen.getByRole('textbox', { name: 'Field' });
    field.focus();
    // Option-N on a Mac types "˜" (a dead key on US layouts, "~" on German ones).
    expect(fireEvent.keyDown(field, { key: '~', code: 'KeyN', altKey: true })).toBe(true);
    expect(fireEvent.keyDown(field, { key: 'Dead', code: 'KeyN', altKey: true })).toBe(true);
    expect(windows()).toHaveLength(0);
  });

  it('still runs the shortcut when the key gives its plain letter (Alt on Windows and Linux)', () => {
    render(
      <>
        <MenuBar />
        <input aria-label="Field" />
      </>,
    );
    const field = screen.getByRole('textbox', { name: 'Field' });
    field.focus();
    expect(fireEvent.keyDown(field, { key: 'n', code: 'KeyN', altKey: true })).toBe(false);
    expect(appIds()).toEqual(['finder']);
  });

  it("still runs the active app's own shortcuts in a text field (Save in the Text Editor)", async () => {
    const id = useWindowStore.getState().open('text-editor', { text: 'Hi', dirty: true });
    render(
      <>
        <MenuBar />
        <AlertDialog />
        <input aria-label="Field" />
      </>,
    );
    const field = screen.getByRole('textbox', { name: 'Field' });
    field.focus();
    // Option-S types "ß" on a US Mac; Save still wins because it is the app's own shortcut.
    expect(fireEvent.keyDown(field, { key: 'ß', code: 'KeyS', altKey: true })).toBe(false);
    await waitFor(() => expect(windows().find((w) => w.id === id)?.data.dirty).toBe(false));
  });

  it('runs the shortcut outside text fields whatever character the key makes', () => {
    render(<MenuBar />);
    fireEvent.keyDown(document.body, { key: '~', code: 'KeyN', altKey: true });
    expect(appIds()).toEqual(['finder']);
  });
});

describe('Escape in alerts', () => {
  it('presses Cancel, never another button', async () => {
    const user = userEvent.setup();
    const destroy = vi.fn();
    render(<AlertDialog />);
    act(() => useAlertStore.getState().show({ message: 'Close?', buttons: [{ label: 'Cancel', isDefault: true }, { label: "Don't Save", action: destroy }] }));
    await user.keyboard('{Escape}');
    expect(destroy).not.toHaveBeenCalled();
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });

  it('does nothing when there is no Cancel and more than one button', async () => {
    const user = userEvent.setup();
    const a = vi.fn();
    const b = vi.fn();
    render(<AlertDialog />);
    act(() => useAlertStore.getState().show({ message: 'Pick', buttons: [{ label: 'A', action: a, isDefault: true }, { label: 'B', action: b }] }));
    await user.keyboard('{Escape}');
    expect(a).not.toHaveBeenCalled();
    expect(b).not.toHaveBeenCalled();
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
  });

  it('dismisses a one-button alert', async () => {
    const user = userEvent.setup();
    render(<AlertDialog />);
    act(() => useAlertStore.getState().show({ message: 'Done', buttons: [{ label: 'OK', isDefault: true }] }));
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });
});
