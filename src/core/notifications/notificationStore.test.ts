import { cleanText, MAX_DETAIL, MAX_MESSAGE, MAX_SHOWN, NOTICE_MS, notify, useNotificationStore } from './notificationStore';

const notices = () => useNotificationStore.getState().notices;

beforeEach(() => {
  vi.useFakeTimers();
  useNotificationStore.getState().clear();
});
afterEach(() => vi.useRealTimers());

describe('notification store', () => {
  it('adds a notice and dismisses it', () => {
    const id = notify({ message: 'Backup saved.', detail: 'SEVEN OS backup.json' })!;
    expect(notices()).toEqual([{ id, message: 'Backup saved.', detail: 'SEVEN OS backup.json' }]);
    useNotificationStore.getState().dismiss(id);
    expect(notices()).toEqual([]);
  });

  it(`shows at most ${MAX_SHOWN}, dropping the oldest`, () => {
    for (let i = 1; i <= 5; i++) notify({ message: `n${i}` });
    expect(notices().map((n) => n.message)).toEqual(['n3', 'n4', 'n5']);
  });

  it('dismisses itself after about 5 seconds', () => {
    notify({ message: 'one' });
    vi.advanceTimersByTime(NOTICE_MS - 1);
    expect(notices()).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(notices()).toHaveLength(0);
  });

  it('waits while paused and starts again on resume', () => {
    const id = notify({ message: 'one' })!;
    useNotificationStore.getState().pause(id);
    vi.advanceTimersByTime(NOTICE_MS * 3);
    expect(notices()).toHaveLength(1);
    useNotificationStore.getState().resume(id);
    vi.advanceTimersByTime(NOTICE_MS - 1);
    expect(notices()).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(notices()).toHaveLength(0);
  });

  it('resume of a dismissed notice does nothing', () => {
    const id = notify({ message: 'one' })!;
    useNotificationStore.getState().dismiss(id);
    useNotificationStore.getState().resume(id);
    vi.advanceTimersByTime(NOTICE_MS * 2);
    expect(notices()).toEqual([]);
  });

  it('caps text, flattens control characters and ignores empty or malformed messages', () => {
    notify({ message: 'x'.repeat(500), detail: 'y'.repeat(500) });
    expect(notices()[0]!.message).toHaveLength(MAX_MESSAGE);
    expect(notices()[0]!.message.endsWith('…')).toBe(true);
    expect(notices()[0]!.detail).toHaveLength(MAX_DETAIL);
    expect(notify({ message: '  ' })).toBeNull();
    expect(notify({ message: 42 as unknown as string })).toBeNull();
    expect(notices()).toHaveLength(1);
    expect(cleanText('a\nb\u0007c', 10)).toBe('a b c');
    expect(cleanText({}, 10)).toBe('');
  });

  it('never touches the browser Notification API', () => {
    const requestPermission = vi.fn();
    const ctor = vi.fn();
    Object.assign(ctor, { requestPermission, permission: 'default' });
    vi.stubGlobal('Notification', ctor);
    try {
      notify({ message: 'hello' });
      vi.advanceTimersByTime(NOTICE_MS);
      expect(ctor).not.toHaveBeenCalled();
      expect(requestPermission).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
