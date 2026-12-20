import { registerApps } from '../../apps';
import * as db from '../persistence/db';
import { parseSession, serializeSession } from './session';
import { restoreSession, SAVE_DELAY, SESSION_KEY, stopSessionSaving } from './sessionPersistence';
import { useWindowStore } from './windowStore';

const store = () => useWindowStore.getState();
const known = () => true;
const reset = () => useWindowStore.setState({ windows: [], nextZ: 1, nextId: 1, currentDesktop: 1 });
const stored = async () => parseSession(await db.readValue(SESSION_KEY), known);

beforeAll(registerApps);
beforeEach(async () => {
  stopSessionSaving();
  vi.restoreAllMocks();
  reset();
  await db.db.kv.clear();
});
afterAll(stopSessionSaving);

describe('session persistence', () => {
  it('saves window changes after a short wait and reopens them on the next start', async () => {
    await restoreSession();
    const id = store().open('finder', { folderId: 'root' })!;
    store().move(id, 150, 90);
    store().open('about');
    store().switchDesktop(3);
    await vi.waitFor(async () => expect((await stored())?.windows).toHaveLength(2), { timeout: SAVE_DELAY * 5 });
    expect((await stored())?.currentDesktop).toBe(3);

    // A new page load: empty store, then restore.
    stopSessionSaving();
    reset();
    await restoreSession();
    expect(store().windows.map((w) => w.appId)).toEqual(['finder', 'about']);
    expect(store().windows[0]).toMatchObject({ x: 150, y: 90, data: { folderId: 'root' } });
    expect(store().currentDesktop).toBe(3);
  });

  it('never overwrites the saved session with the empty start-up desktop', async () => {
    const before = serializeSession({ windows: [{ appId: 'about', x: 10, y: 40, width: 400, height: 230, z: 1, desktop: 1, unzoomed: null, data: {} }], currentDesktop: 1 });
    await db.writeValue(SESSION_KEY, before);
    store().closeAll();
    await new Promise((r) => setTimeout(r, SAVE_DELAY * 2));
    expect(await db.readValue(SESSION_KEY)).toBe(before);
  });

  it('flushes a pending save when the page is left', async () => {
    await restoreSession();
    const write = vi.spyOn(db, 'writeValue');
    store().open('about');
    expect(write).not.toHaveBeenCalled();
    window.dispatchEvent(new Event('pagehide'));
    expect(write).toHaveBeenCalledTimes(1);
    expect(parseSession(write.mock.calls[0]![1], known)?.windows.map((w) => w.appId)).toEqual(['about']);
  });

  it('ignores a malformed stored session and starts empty', async () => {
    await db.writeValue(SESSION_KEY, { windows: 'nope' });
    await restoreSession();
    expect(store().windows).toEqual([]);
  });

  it('carries on quietly when storage fails', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(db, 'readValue').mockRejectedValueOnce(new Error('blocked'));
    const write = vi.spyOn(db, 'writeValue');
    await restoreSession();
    store().open('about');
    window.dispatchEvent(new Event('pagehide'));
    // Nothing could be read, so nothing is written this visit.
    expect(write).not.toHaveBeenCalled();
    expect(store().windows).toHaveLength(1);

    stopSessionSaving();
    write.mockRejectedValue(new Error('full'));
    await restoreSession();
    store().open('finder');
    window.dispatchEvent(new Event('pagehide'));
    store().open('finder');
    window.dispatchEvent(new Event('pagehide'));
    await vi.waitFor(() => expect(write).toHaveBeenCalledTimes(2));
    await new Promise((r) => setTimeout(r, 0));
    expect(warn.mock.calls.filter((c) => String(c[0]).includes('could not be saved'))).toHaveLength(1);
  });
});
