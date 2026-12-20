import { registry } from '../applications/registry';
import { registerApps } from '../../apps';
import { validDesktop, nextDesktop } from './desktops';
import { MENU_BAR_HEIGHT, TITLE_BAR_HEIGHT } from './geometry';
import { selectActiveWindow, useWindowStore } from './windowStore';

const store = () => useWindowStore.getState();
const win = (id: string) => store().windows.find((w) => w.id === id)!;

beforeAll(registerApps);
beforeEach(() => useWindowStore.setState({ windows: [], nextZ: 1, nextId: 1, currentDesktop: 1 }));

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

describe('snapping to half the screen', () => {
  it('fills the left or right half of the screen', () => {
    const id = store().open('finder')!;
    const half = Math.floor(window.innerWidth / 2);
    store().snap(id, 'left');
    expect(win(id)).toMatchObject({ x: 0, y: MENU_BAR_HEIGHT, width: half, height: window.innerHeight - MENU_BAR_HEIGHT });
    store().snap(id, 'right');
    expect(win(id)).toMatchObject({ x: half, y: MENU_BAR_HEIGHT, width: window.innerWidth - half });
  });

  it('leaves windows that cannot be resized alone', () => {
    const id = store().open('calculator')!;
    const before = { ...win(id) };
    store().snap(id, 'left');
    expect(win(id)).toEqual(before);
  });
});

describe('desktops', () => {
  it('validates desktop numbers, falling back to 1', () => {
    for (const n of [1, 2, 3, 4]) expect(validDesktop(n)).toBe(n);
    for (const bad of [0, 5, -1, 1.5, Number.NaN, Infinity, '2', null, undefined, {}]) expect(validDesktop(bad)).toBe(1);
    expect(nextDesktop(1)).toBe(2);
    expect(nextDesktop(4)).toBe(1);
    expect(nextDesktop(99)).toBe(2);
  });

  it('opens windows on the current desktop', () => {
    const a = store().open('finder')!;
    store().switchDesktop(2);
    const b = store().open('finder')!;
    expect(win(a).desktop).toBe(1);
    expect(win(b).desktop).toBe(2);
  });

  it('switching shows another desktop; invalid numbers mean desktop 1', () => {
    store().switchDesktop(3);
    expect(store().currentDesktop).toBe(3);
    store().switchDesktop(7);
    expect(store().currentDesktop).toBe(1);
    store().switchDesktop(2.5);
    expect(store().currentDesktop).toBe(1);
  });

  it('keeps an active window per desktop', () => {
    const a = store().open('finder')!;
    store().switchDesktop(2);
    expect(selectActiveWindow(store())).toBeUndefined();
    const b = store().open('finder')!;
    expect(selectActiveWindow(store())?.id).toBe(b);
    store().switchDesktop(1);
    expect(selectActiveWindow(store())?.id).toBe(a);
  });

  it('moves a window to another desktop, leaving the next one active', () => {
    const a = store().open('finder')!;
    const b = store().open('finder')!;
    store().moveToDesktop(b, 3);
    expect(win(b).desktop).toBe(3);
    expect(store().currentDesktop).toBe(1);
    expect(selectActiveWindow(store())?.id).toBe(a);
    store().moveToDesktop(a, 42);
    expect(win(a).desktop).toBe(1);
  });

  it('opening a single-instance app open on another desktop goes to that desktop', () => {
    const cp = store().open('control-panels')!;
    store().switchDesktop(4);
    store().open('finder');
    expect(store().open('control-panels')).toBe(cp);
    expect(store().currentDesktop).toBe(1);
    expect(selectActiveWindow(store())?.id).toBe(cp);
    expect(store().windows.filter((w) => w.appId === 'control-panels')).toHaveLength(1);
  });

  it('re-clamps the windows of the desktop it switches to', () => {
    const id = store().open('finder')!;
    // As if the screen shrank while another desktop was shown.
    useWindowStore.setState({ windows: store().windows.map((w) => ({ ...w, x: 5000, y: 5000 })), currentDesktop: 2 });
    store().switchDesktop(1);
    expect(win(id).x).toBeLessThan(window.innerWidth);
    expect(win(id).y).toBeLessThanOrEqual(window.innerHeight - TITLE_BAR_HEIGHT);
  });

  it('closeAll closes windows on every desktop and returns to desktop 1', () => {
    store().open('finder');
    store().switchDesktop(2);
    store().open('finder');
    store().closeAll();
    expect(store().windows).toEqual([]);
    expect(store().currentDesktop).toBe(1);
  });
});
