import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { registry } from '../../core/applications/registry';
import { useFsStore } from '../../core/filesystem/fsStore';
import { children, ROOT, TRASH } from '../../core/filesystem/tree';
import { db } from '../../core/persistence/db';
import { DEFAULT_SETTINGS } from '../../core/settings/settings';
import { useSettingsStore } from '../../core/settings/settingsStore';
import { useWindowStore } from '../../core/windows/windowStore';
import { Desktop } from '../../shell/Desktop/Desktop';
import { useDesktopStore } from '../../shell/Desktop/desktopStore';
import { AlertDialog } from '../../shell/Dialogs/AlertDialog';
import { useAlertStore } from '../../shell/Dialogs/alertStore';
import { MenuBar } from '../../shell/MenuBar/MenuBar';
import { registerApps } from '..';
import { findManifest } from './manifest';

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

const windows = () => useWindowStore.getState().windows;
const findWindow = () => screen.getByRole('region', { name: 'Find' });
const results = () => within(findWindow()).getByRole('listbox', { name: 'Results' });
const idOf = (name: string, parentId: string) => children(useFsStore.getState().tree, parentId).find((n) => n.name === name)!.id;

beforeEach(async () => {
  await Promise.all([db.kv.clear(), db.nodes.clear(), db.contents.clear()]);
  useFsStore.setState({ tree: {}, status: 'loading' });
  await useFsStore.getState().load();
  useWindowStore.setState({ windows: [], nextZ: 1, nextId: 1 });
  useDesktopStore.setState({ selectedIcon: null, contextMenu: null, phase: 'running' });
  useAlertStore.setState({ alert: null });
  useSettingsStore.setState({ settings: { ...DEFAULT_SETTINGS, menuBlinks: 0 }, storage: 'ok' });
});

describe('Find', () => {
  it('is registered as a single-instance app', () => {
    expect(registry.get('find')).toBe(findManifest);
    const first = useWindowStore.getState().open('find');
    expect(useWindowStore.getState().open('find')).toBe(first);
  });

  it('opens from File > Find… with Option-G', async () => {
    const user = userEvent.setup();
    render(<Shell />);
    await user.keyboard('{Alt>}g{/Alt}');
    expect(windows().map((w) => w.appId)).toEqual(['find']);
    expect(within(findWindow()).getByRole('searchbox', { name: 'Find' })).toHaveFocus();
  });

  it('finds an item by name and opens it with a double-click', async () => {
    const user = userEvent.setup();
    useWindowStore.getState().open('find');
    render(<Shell />);
    await user.type(within(findWindow()).getByRole('searchbox', { name: 'Find' }), 'WELCOME');
    const option = await within(results()).findByRole('option', { name: /Welcome\.txt/ });
    expect(option).toHaveTextContent('/Documents/Welcome.txt');
    expect(within(findWindow()).getByRole('status')).toHaveTextContent('1 item found.');
    await user.dblClick(option);
    expect(windows().at(-1)).toMatchObject({ appId: 'text-editor', data: { fileId: idOf('Welcome.txt', idOf('Documents', ROOT)) } });
  });

  it('finds text inside a document and shows the match as plain text', async () => {
    const user = userEvent.setup();
    await useFsStore.getState().addFile(ROOT, 'evil.txt', new TextEncoder().encode('before <img src=x onerror=alert(1)> after'));
    useWindowStore.getState().open('find');
    const { container } = render(<Shell />);
    await user.type(within(findWindow()).getByRole('searchbox', { name: 'Find' }), 'stored in');
    const option = await within(results()).findByRole('option', { name: /Welcome\.txt/ });
    expect(within(option).getByText('stored in', { selector: 'b' })).toBeInTheDocument();

    await user.clear(within(findWindow()).getByRole('searchbox', { name: 'Find' }));
    await user.type(within(findWindow()).getByRole('searchbox', { name: 'Find' }), '<img');
    const evil = await within(results()).findByRole('option', { name: /evil\.txt/ });
    expect(evil).toHaveTextContent('before <img src=x onerror=alert(1)> after');
    expect(container.querySelector('img')).toBeNull();
  });

  it('opens the selected result with Enter, from the list', async () => {
    const user = userEvent.setup();
    useWindowStore.getState().open('find');
    render(<Shell />);
    await user.type(within(findWindow()).getByRole('searchbox', { name: 'Find' }), 'doc');
    await within(results()).findByRole('option', { name: /Documents/ });
    await user.keyboard('{ArrowDown}');
    expect(results()).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(windows().at(-1)).toMatchObject({ appId: 'finder', data: { folderId: idOf('Documents', ROOT) } });
  });

  it('Show in Finder opens the folder with the item selected', async () => {
    const user = userEvent.setup();
    useWindowStore.getState().open('find');
    render(<Shell />);
    await user.type(within(findWindow()).getByRole('searchbox', { name: 'Find' }), 'welcome');
    await user.click(await within(results()).findByRole('option', { name: /Welcome\.txt/ }));
    await user.click(within(findWindow()).getByRole('button', { name: 'Show in Finder' }));
    const docs = idOf('Documents', ROOT);
    expect(windows().at(-1)).toMatchObject({ appId: 'finder', data: { folderId: docs, selected: idOf('Welcome.txt', docs) } });
  });

  it('leaves out the Trash unless "Include the Trash" is ticked', async () => {
    const user = userEvent.setup();
    const id = await useFsStore.getState().createFolder(ROOT, 'Old letters');
    await useFsStore.getState().trash(id);
    useWindowStore.getState().open('find');
    render(<Shell />);
    await user.type(within(findWindow()).getByRole('searchbox', { name: 'Find' }), 'letters');
    await waitFor(() => expect(within(findWindow()).getByRole('status')).toHaveTextContent('No items found.'));
    await user.click(within(findWindow()).getByRole('checkbox', { name: 'Include the Trash' }));
    const option = await within(results()).findByRole('option', { name: /Old letters/ });
    expect(option).toHaveTextContent('Trash/Old letters');
    expect(useFsStore.getState().tree[id]?.parentId).toBe(TRASH);
  });

  it('shows the latest query only, after typing stops', async () => {
    const user = userEvent.setup();
    useWindowStore.getState().open('find');
    render(<Shell />);
    const box = within(findWindow()).getByRole('searchbox', { name: 'Find' });
    await user.type(box, 'Docu');
    await user.type(box, 'zzz');
    await waitFor(() => expect(within(findWindow()).getByRole('status')).toHaveTextContent('No items found.'));
    expect(within(results()).queryAllByRole('option')).toEqual([]);
  });
});
