import { registry } from '../applications/registry';
import { registerApps } from '../../apps';
import { selectActiveWindow, useWindowStore } from './windowStore';

const store = () => useWindowStore.getState();
const win = (id: string) => store().windows.find((w) => w.id === id)!;

beforeAll(registerApps);
beforeEach(() => useWindowStore.setState({ windows: [], nextZ: 1, nextId: 1 }));

describe('window manager', () => {
  it('opens a window with the manifest size and returns its id', () => {
    const id = store().open('finder', { path: '/' })!;
    const finder = registry.get('finder')!;
    expect(win(id)).toMatchObject({ appId: 'finder', width: finder.window.width, height: finder.window.height });
  });

  it('refuses unknown app ids', () => {
    expect(store().open('not-an-app')).toBeNull();
    expect(store().windows).toHaveLength(0);
  });

  it('gives each new window a higher z and makes it active', () => {
    const a = store().open('finder')!;
    const b = store().open('finder')!;
    expect(win(b).z).toBeGreaterThan(win(a).z);
    expect(selectActiveWindow(store())?.id).toBe(b);
  });

  it('focus brings a window to the front', () => {
    const a = store().open('finder')!;
    store().open('finder');
    store().focus(a);
    expect(selectActiveWindow(store())?.id).toBe(a);
  });

  it('focus on the front window or an unknown id changes nothing', () => {
    const a = store().open('finder')!;
    const before = store().nextZ;
    store().focus(a);
    store().focus('win-404');
    expect(store().nextZ).toBe(before);
  });

  it('single-instance apps focus their existing window', () => {
    const a = store().open('control-panels')!;
    store().open('finder');
    expect(store().open('control-panels')).toBe(a);
    expect(store().windows.filter((w) => w.appId === 'control-panels')).toHaveLength(1);
    expect(selectActiveWindow(store())?.id).toBe(a);
  });

  it('closes windows and moves focus to the next one', () => {
    const a = store().open('finder')!;
    const b = store().open('finder')!;
    store().close(b);
    expect(store().windows.map((w) => w.id)).toEqual([a]);
    expect(selectActiveWindow(store())?.id).toBe(a);
  });

  it('moves and resizes within limits', () => {
    const id = store().open('finder')!;
    store().move(id, 100, 120);
    expect(win(id)).toMatchObject({ x: 100, y: 120 });
    store().move(id, 100, -50);
    expect(win(id).y).toBe(20);
    store().resize(id, 10, 10);
    expect(win(id)).toMatchObject({ width: win(id).minWidth, height: win(id).minHeight });
  });

  it('zoom fills the screen and a second zoom restores', () => {
    const id = store().open('finder')!;
    const before = { ...win(id) };
    store().toggleZoom(id);
    expect(win(id).width).toBeGreaterThan(before.width);
    store().toggleZoom(id);
    expect(win(id)).toMatchObject({ x: before.x, y: before.y, width: before.width, height: before.height });
  });

  it('merges window data', () => {
    const id = store().open('finder', { path: '/' })!;
    store().setData(id, { view: 'list' });
    expect(win(id).data).toEqual({ path: '/', view: 'list' });
  });
});
