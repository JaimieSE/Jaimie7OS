import { registerApps } from '..';
import { useFsStore } from '../../core/filesystem/fsStore';
import { ROOT } from '../../core/filesystem/tree';
import { db } from '../../core/persistence/db';
import { useWindowStore } from '../../core/windows/windowStore';
import { openItem } from './finderActions';

registerApps();

beforeEach(async () => {
  await Promise.all([db.kv.clear(), db.nodes.clear(), db.contents.clear()]);
  useFsStore.setState({ tree: {}, status: 'loading' });
  await useFsStore.getState().load();
  useWindowStore.setState({ windows: [], nextZ: 1, nextId: 1, currentDesktop: 1 });
});

describe('openItem', () => {
  it('brings an already open folder to the front instead of opening it twice', async () => {
    const id = await useFsStore.getState().createFolder(ROOT);
    const folder = useFsStore.getState().tree[id]!;
    openItem(folder, undefined);
    useWindowStore.getState().open('about');
    openItem(folder, undefined);
    const { windows } = useWindowStore.getState();
    expect(windows.filter((w) => w.appId === 'finder')).toHaveLength(1);
    const top = windows.reduce((a, b) => (b.z > a.z ? b : a));
    expect(top.appId).toBe('finder');
  });

  it('goes to the desktop the open folder is on', async () => {
    const id = await useFsStore.getState().createFolder(ROOT);
    const folder = useFsStore.getState().tree[id]!;
    openItem(folder, undefined);
    useWindowStore.getState().switchDesktop(3);
    openItem(folder, undefined);
    expect(useWindowStore.getState().currentDesktop).toBe(1);
    expect(useWindowStore.getState().windows).toHaveLength(1);
  });
});
