import { registry } from '../applications/registry';
import { registerApps } from '../../apps';
import { validDesktop, nextDesktop } from './desktops';
import { MENU_BAR_HEIGHT, TITLE_BAR_HEIGHT } from './geometry';
import type { SavedWindow } from './session';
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

describe('restore', () => {
  const saved = (over: Partial<SavedWindow> = {}): SavedWindow => ({
    appId: 'finder', x: 100, y: 80, width: 420, height: 300, z: 1, desktop: 1, unzoomed: null, data: { folderId: 'root' }, ...over,
  });

  it('reopens windows with new ids, their places, data, desktops and stacking order', () => {
    store().restore({
      currentDesktop: 2,
      windows: [
        saved({ z: 1, desktop: 2, data: { folderId: 'a' } }),
        saved({ appId: 'text-editor', z: 2, x: 200, y: 120, data: { text: 'draft', dirty: true } }),
        saved({ z: 3, desktop: 2, x: 10, y: 40, unzoomed: { x: 50, y: 60, width: 400, height: 300 } }),
      ],
    });
    const ws = store().windows;
    expect(ws.map((w) => w.id)).toEqual(['win-1', 'win-2', 'win-3']);
    expect(ws.map((w) => w.appId)).toEqual(['finder', 'text-editor', 'finder']);
    expect(ws[0]).toMatchObject({ x: 100, y: 80, width: 420, height: 300, desktop: 2, data: { folderId: 'a' } });
    expect(ws[1]).toMatchObject({ x: 200, y: 120, desktop: 1, data: { text: 'draft', dirty: true } });
    expect(ws[2]?.unzoomed).toEqual({ x: 50, y: 60, width: 400, height: 300 });
    expect(store().currentDesktop).toBe(2);
    expect(selectActiveWindow(store())?.id).toBe('win-3');
    expect(store()).toMatchObject({ nextId: 4, nextZ: 4 });
    // New windows still get fresh ids and go in front.
    const next = store().open('finder')!;
    expect(next).toBe('win-4');
    expect(selectActiveWindow(store())?.id).toBe(next);
  });

  it('takes limits from the current manifest and clamps every rect to the screen', () => {
    const finder = registry.get('finder')!;
    store().restore({
      currentDesktop: 1,
      windows: [
        saved({ x: 99999, y: -500, width: 1, height: 1, unzoomed: { x: -99999, y: 99999, width: 99999, height: 99999 } }),
        // Not resizable: About comes back at its manifest size whatever was stored.
        saved({ appId: 'about', z: 2, width: 9000, height: 5 }),
      ],
    });
    const [f, about] = store().windows;
    expect(f).toMatchObject({ minWidth: finder.window.minWidth, width: finder.window.minWidth, height: finder.window.minHeight, y: MENU_BAR_HEIGHT });
    expect(f!.x).toBeLessThan(window.innerWidth);
    expect(f!.unzoomed!.width).toBeLessThanOrEqual(window.innerWidth);
    expect(f!.unzoomed!.y).toBeLessThanOrEqual(window.innerHeight - TITLE_BAR_HEIGHT);
    const a = registry.get('about')!.window;
    expect(about).toMatchObject({ width: a.width, height: a.height, resizable: false, unzoomed: null });
  });

  it('skips unknown apps and keeps single-instance apps single', () => {
    const cp = store().open('control-panels')!;
    store().restore({
      currentDesktop: 1,
      windows: [saved({ appId: 'gone' }), saved({ appId: 'control-panels', z: 2 }), saved({ appId: 'about', z: 3 }), saved({ appId: 'about', z: 4 })],
    });
    expect(store().windows.map((w) => w.appId)).toEqual(['control-panels', 'about']);
    expect(store().windows[0]?.id).toBe(cp);
  });

  it("lets an app's restoreData change or drop the data, and survives it throwing", () => {
    const finder = registry.get('finder')!;
    finder.restoreData = (d) => {
      if (d.boom) throw new Error('boom');
      if (d.list) return [] as never;
      return d.drop ? null : { ...d, fresh: true };
    };
    try {
      store().restore({ currentDesktop: 1, windows: [saved({ data: { drop: true } }), saved({ data: { boom: true } }), saved({ data: { list: true } }), saved({ data: { n: 1 } })] });
      expect(store().windows.map((w) => w.data)).toEqual([{ n: 1, fresh: true }]);
    } finally {
      delete finder.restoreData;
    }
  });

  it('checks the current desktop', () => {
    store().restore({ currentDesktop: 7, windows: [] });
    expect(store().currentDesktop).toBe(1);
  });
});
