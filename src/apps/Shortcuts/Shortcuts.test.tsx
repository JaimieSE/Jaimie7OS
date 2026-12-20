import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { registry } from '../../core/applications/registry';
import { useFsStore } from '../../core/filesystem/fsStore';
import { db } from '../../core/persistence/db';
import { DEFAULT_SETTINGS } from '../../core/settings/settings';
import { useSettingsStore } from '../../core/settings/settingsStore';
import { useWindowStore } from '../../core/windows/windowStore';
import { Desktop } from '../../shell/Desktop/Desktop';
import { useDesktopStore } from '../../shell/Desktop/desktopStore';
import { MenuBar } from '../../shell/MenuBar/MenuBar';
import { registerApps } from '..';
import { shortcutsManifest } from './manifest';

registerApps();

beforeEach(async () => {
  await Promise.all([db.kv.clear(), db.nodes.clear(), db.contents.clear()]);
  useFsStore.setState({ tree: {}, status: 'loading' });
  await useFsStore.getState().load();
  useWindowStore.setState({ windows: [], nextZ: 1, nextId: 1 });
  useDesktopStore.setState({ selectedIcon: null, contextMenu: null, phase: 'running' });
  useSettingsStore.setState({ settings: { ...DEFAULT_SETTINGS, menuBlinks: 0 }, storage: 'ok' });
});

describe('Keyboard Shortcuts', () => {
  it('is registered as a single-instance app', () => {
    expect(registry.get('shortcuts')).toBe(shortcutsManifest);
    expect(shortcutsManifest.singleInstance).toBe(true);
  });

  it('opens from the System menu and lists Find… as Option-G, with each app in its own table', async () => {
    const user = userEvent.setup();
    render(
      <>
        <MenuBar />
        <Desktop />
      </>,
    );
    await user.click(screen.getByRole('menuitem', { name: 'System' }));
    await user.click(within(screen.getByRole('menu', { name: 'System' })).getByRole('menuitem', { name: 'Keyboard Shortcuts' }));
    const win = await screen.findByRole('region', { name: 'Keyboard Shortcuts' });
    const everywhere = within(win).getByRole('table', { name: 'Everywhere' });
    const find = within(everywhere).getByRole('row', { name: /Find…/ });
    expect(within(find).getAllByRole('cell').map((c) => c.textContent)).toEqual(['⌥G', 'Find…', 'File']);
    const finder = within(win).getByRole('table', { name: 'Finder' });
    expect(within(finder).getByRole('row', { name: /Put Away/ })).toHaveTextContent('⌥Y');
    expect(within(finder).getByRole('row', { name: /Move to Trash/ })).toHaveTextContent('⌥T');
    expect(within(within(win).getByRole('table', { name: 'Text Editor' })).getByRole('row', { name: /Save/ })).toHaveTextContent('⌥S');
  });
});
