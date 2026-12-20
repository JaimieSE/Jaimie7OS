import {
  MAX_SESSION_LENGTH,
  MAX_SESSION_WINDOWS,
  MAX_WINDOW_DATA,
  parseSession,
  serializeSession,
  type SavedWindow,
} from './session';

const known = (id: string) => ['finder', 'about', 'text-editor'].includes(id);
const saved = (over: Partial<SavedWindow> = {}): SavedWindow => ({
  appId: 'finder',
  x: 40,
  y: 60,
  width: 400,
  height: 300,
  z: 1,
  desktop: 1,
  unzoomed: null,
  data: { folderId: 'root' },
  ...over,
});
const json = (windows: unknown[], extra: Record<string, unknown> = {}) => JSON.stringify({ version: 1, currentDesktop: 1, windows, ...extra });

describe('serializeSession and parseSession', () => {
  it('round-trips windows, back to front, with the current desktop', () => {
    const windows = [
      { ...saved({ z: 7, desktop: 2, unzoomed: { x: 1, y: 2, width: 300, height: 200 } }), id: 'win-1', minWidth: 1 },
      saved({ appId: 'about', z: 3, data: {} }),
      saved({ appId: 'text-editor', z: 9, data: { text: 'hello', dirty: true } }),
    ];
    const session = parseSession(serializeSession({ windows, currentDesktop: 2 }), known);
    expect(session?.currentDesktop).toBe(2);
    expect(session?.windows.map((w) => w.appId)).toEqual(['about', 'finder', 'text-editor']);
    expect(session?.windows.map((w) => w.z)).toEqual([1, 2, 3]);
    expect(session?.windows[1]).toEqual(saved({ z: 2, desktop: 2, unzoomed: { x: 1, y: 2, width: 300, height: 200 } }));
    expect(session?.windows[2]?.data).toEqual({ text: 'hello', dirty: true });
    // Only the saved fields are kept.
    expect(session?.windows[1]).not.toHaveProperty('id');
  });

  it('saves an empty desktop', () => {
    expect(parseSession(serializeSession({ windows: [], currentDesktop: 1 }), known)).toEqual({ windows: [], currentDesktop: 1 });
  });

  it('leaves out windows whose data is too big or not JSON, keeping the front ones', () => {
    const cyclic: Record<string, unknown> = {};
    cyclic.self = cyclic;
    const windows = [
      saved({ z: 1, data: { text: 'x'.repeat(MAX_WINDOW_DATA) } }),
      saved({ z: 2, data: cyclic }),
      saved({ z: 3, data: { big: 1n } as unknown as Record<string, unknown> }),
      saved({ z: 4 }),
    ];
    const session = parseSession(serializeSession({ windows, currentDesktop: 1 }), known);
    expect(session?.windows).toHaveLength(1);
  });

  it('keeps at most MAX_SESSION_WINDOWS, the front ones, and stays under the total limit', () => {
    const many = Array.from({ length: MAX_SESSION_WINDOWS + 5 }, (_, i) => saved({ z: i + 1, data: { n: i } }));
    const session = parseSession(serializeSession({ windows: many, currentDesktop: 1 }), known);
    expect(session?.windows).toHaveLength(MAX_SESSION_WINDOWS);
    expect(session?.windows[0]?.data).toEqual({ n: 5 });

    const half = 'x'.repeat(MAX_WINDOW_DATA - 20);
    const big = Array.from({ length: 6 }, (_, i) => saved({ z: i + 1, data: { t: half } }));
    const s = serializeSession({ windows: big, currentDesktop: 1 });
    expect(s.length).toBeLessThanOrEqual(MAX_SESSION_LENGTH);
    expect(parseSession(s, known)?.windows.length).toBeLessThan(6);
  });

  it('serializes an invalid current desktop as desktop 1', () => {
    expect(parseSession(serializeSession({ windows: [], currentDesktop: 99 }), known)?.currentDesktop).toBe(1);
  });
});

describe('parseSession with untrusted input', () => {
  it.each([undefined, null, 42, {}, [], '', 'not json', '{"version":2,"windows":[]}', '{"version":1}', '{"version":1,"windows":{}}', '[1,2]'])(
    'returns null for %j',
    (value) => {
      expect(parseSession(value, known)).toBeNull();
    },
  );

  it('returns null for a string over the total limit', () => {
    expect(parseSession(' '.repeat(MAX_SESSION_LENGTH + 1), known)).toBeNull();
  });

  it('drops windows with unknown apps, bad numbers or bad data', () => {
    const session = parseSession(
      json([
        saved({ appId: 'evil' }),
        saved({ appId: 'Finder' }),
        { ...saved(), appId: 5 },
        { ...saved(), x: 'NaN' },
        { ...saved(), width: null },
        { ...saved(), z: 'top' },
        { ...saved(), data: [1, 2] },
        { ...saved(), data: null },
        { ...saved(), data: 'text' },
        { ...saved(), data: { text: 'x'.repeat(MAX_WINDOW_DATA) } },
        null,
        'finder',
        saved({ z: 5 }),
      ]),
      known,
    );
    expect(session?.windows).toEqual([saved({ z: 1 })]);
  });

  it('drops non-finite numbers that JSON can carry', () => {
    const s = json([saved()]).replace('"x":40', '"x":1e999');
    expect(parseSession(s, known)?.windows).toEqual([]);
  });

  it('checks desktops and the zoom rectangle', () => {
    const session = parseSession(
      json([saved({ desktop: 9, unzoomed: { x: 1, y: 2, width: 'w' } as never }), saved({ desktop: 2.5, z: 2 }), saved({ desktop: 4, z: 3 })], { currentDesktop: -1 }),
      known,
    );
    expect(session?.currentDesktop).toBe(1);
    expect(session?.windows.map((w) => w.desktop)).toEqual([1, 1, 4]);
    expect(session?.windows[0]?.unzoomed).toBeNull();
  });

  it('reads only the first MAX_SESSION_WINDOWS entries', () => {
    const many = Array.from({ length: MAX_SESSION_WINDOWS * 3 }, (_, i) => saved({ z: i }));
    expect(parseSession(json(many), known)?.windows).toHaveLength(MAX_SESSION_WINDOWS);
  });

  it('keeps the relative stacking order, ties in saved order', () => {
    const session = parseSession(json([saved({ z: 100, data: { n: 1 } }), saved({ z: -3, data: { n: 2 } }), saved({ z: 100, data: { n: 3 } })]), known);
    expect(session?.windows.map((w) => w.data.n)).toEqual([2, 1, 3]);
    expect(session?.windows.map((w) => w.z)).toEqual([1, 2, 3]);
  });

  it('drops __proto__ keys so stored data cannot carry a prototype', () => {
    const s = '{"version":1,"currentDesktop":1,"windows":[{"appId":"finder","x":1,"y":30,"width":300,"height":200,"z":1,"desktop":1,"unzoomed":null,"data":{"__proto__":{"polluted":true},"folderId":"root"}}]}';
    const session = parseSession(s, known);
    expect(session?.windows[0]?.data).toEqual({ folderId: 'root' });
    expect(Object.prototype.hasOwnProperty.call(session?.windows[0]?.data, '__proto__')).toBe(false);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });
});
