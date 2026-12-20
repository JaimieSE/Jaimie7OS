import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { registerApps } from '../apps';
import { registry } from '../core/applications/registry';
import type { AppManifest } from '../core/applications/types';
import { DEFAULT_SETTINGS } from '../core/settings/settings';
import { useSettingsStore } from '../core/settings/settingsStore';
import { useWindowStore } from '../core/windows/windowStore';
import { restart, shutDown, unsavedWindows } from './actions';
import { Desktop } from './Desktop/Desktop';
import { useDesktopStore } from './Desktop/desktopStore';
import { AlertDialog } from './Dialogs/AlertDialog';
import { useAlertStore } from '../core/dialogs/alertStore';
import { MenuBar } from './MenuBar/MenuBar';

const dirtyApp: AppManifest = {
  id: 'close-test-doc',
  name: 'Close Test',
  version: '0.0.0',
  icon: 'document',
  description: 'Test app that can have unsaved changes.',
  component: () => <p>doc</p>,
  window: { width: 200, height: 120, minWidth: 100, minHeight: 80, resizable: true },
  title: (data) => (typeof data.name === 'string' ? data.name : 'Close Test'),
  hasUnsavedChanges: (data) => data.dirty === true,
};

registerApps();
if (!registry.get(dirtyApp.id)) registry.register(dirtyApp);

function Shell() {
  return (
    <>
      <MenuBar />
      <Desktop />
      <AlertDialog />
    </>
  );
}

const windows = () => useWindowStore.getState().windows;
const alert = () => screen.getByRole('alertdialog');

beforeEach(() => {
  useWindowStore.setState({ windows: [], nextZ: 1, nextId: 1 });
  useDesktopStore.setState({ selectedIcon: null, contextMenu: null, phase: 'running' });
  useAlertStore.setState({ alert: null });
  useSettingsStore.setState({ settings: { ...DEFAULT_SETTINGS, menuBlinks: 0 }, storage: 'ok' });
});

describe('closing a window with unsaved changes', () => {
  it('closes a window without unsaved changes at once', async () => {
    const user = userEvent.setup();
    useWindowStore.getState().open(dirtyApp.id, { name: 'Clean', dirty: false });
    render(<Shell />);
    await user.click(screen.getByRole('button', { name: 'Close Clean' }));
    expect(windows()).toHaveLength(0);
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });

  it('asks first; Cancel keeps the window and is the default', async () => {
    const user = userEvent.setup();
    useWindowStore.getState().open(dirtyApp.id, { name: 'Draft', dirty: true });
    render(<Shell />);
    await user.click(screen.getByRole('button', { name: 'Close Draft' }));
    expect(alert()).toHaveAccessibleName('Close "Draft" without saving?');
    expect(within(alert()).getByRole('button', { name: 'Cancel' })).toHaveFocus();
    await user.click(within(alert()).getByRole('button', { name: 'Cancel' }));
    expect(windows()).toHaveLength(1);
  });

  it("Don't Save closes it", async () => {
    const user = userEvent.setup();
    useWindowStore.getState().open(dirtyApp.id, { name: 'Draft', dirty: true });
    render(<Shell />);
    await user.click(screen.getByRole('button', { name: 'Close Draft' }));
    await user.click(within(alert()).getByRole('button', { name: "Don't Save" }));
    expect(windows()).toHaveLength(0);
  });

  it('File > Close Window (Option-W) asks too', async () => {
    const user = userEvent.setup();
    useWindowStore.getState().open(dirtyApp.id, { name: 'Draft', dirty: true });
    render(<Shell />);
    await user.keyboard('{Alt>}w{/Alt}');
    expect(alert()).toHaveAccessibleName('Close "Draft" without saving?');
    expect(windows()).toHaveLength(1);
  });

  it('lists only windows with unsaved changes', () => {
    useWindowStore.getState().open(dirtyApp.id, { name: 'A', dirty: true });
    useWindowStore.getState().open(dirtyApp.id, { name: 'B', dirty: false });
    useWindowStore.getState().open('about');
    expect(unsavedWindows().map((w) => w.data.name)).toEqual(['A']);
  });
});

describe('Restart and Shut Down with unsaved changes', () => {
  it('Restart warns and makes Cancel the default', () => {
    useWindowStore.getState().open(dirtyApp.id, { name: 'A', dirty: true });
    useWindowStore.getState().open(dirtyApp.id, { name: 'B', dirty: true });
    render(<AlertDialog />);
    act(() => restart());
    expect(alert()).toHaveAccessibleDescription('2 documents have unsaved changes, which will be lost.');
    expect(within(alert()).getByRole('button', { name: 'Cancel' })).toHaveFocus();
  });

  it('Restart without unsaved changes keeps Restart as the default', () => {
    render(<AlertDialog />);
    act(() => restart());
    expect(within(alert()).getByRole('button', { name: 'Restart' })).toHaveFocus();
  });

  it('Shut Down asks first when a document has unsaved changes', async () => {
    const user = userEvent.setup();
    useWindowStore.getState().open(dirtyApp.id, { name: 'A', dirty: true });
    render(<AlertDialog />);
    act(() => shutDown());
    expect(alert()).toHaveAccessibleDescription('A document has unsaved changes, which will be lost.');
    await user.click(within(alert()).getByRole('button', { name: 'Cancel' }));
    expect(useDesktopStore.getState().phase).toBe('running');
    expect(windows()).toHaveLength(1);

    act(() => shutDown());
    await user.click(within(alert()).getByRole('button', { name: 'Shut Down' }));
    expect(useDesktopStore.getState().phase).toBe('shut-down');
    expect(windows()).toHaveLength(0);
  });

  it('Shut Down without unsaved changes happens at once', () => {
    useWindowStore.getState().open('about');
    act(() => shutDown());
    expect(useDesktopStore.getState().phase).toBe('shut-down');
  });
});

describe('closing the browser tab', () => {
  it('asks the browser to warn only when a document has unsaved changes', async () => {
    const { App } = await import('../App');
    render(<App />);
    const clean = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(clean);
    expect(clean.defaultPrevented).toBe(false);
    act(() => void useWindowStore.getState().open(dirtyApp.id, { name: 'Draft', dirty: true }));
    const dirty = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(dirty);
    expect(dirty.defaultPrevented).toBe(true);
  });
});
