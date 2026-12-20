import { claimTapOpen, createLongPress, DOUBLE_TAP_MS, isTouchLike, LONG_PRESS_MS, resetTapOpen } from './useLongPress';

const touch = (x: number, y: number, pointerId = 1) => ({ pointerType: 'touch', clientX: x, clientY: y, pointerId });

beforeEach(() => {
  vi.useFakeTimers();
  resetTapOpen();
});
afterEach(() => vi.useRealTimers());

describe('createLongPress', () => {
  it('fires once, where the press started, after the delay', () => {
    const fn = vi.fn();
    const lp = createLongPress();
    lp.down(touch(40, 50), fn);
    vi.advanceTimersByTime(LONG_PRESS_MS - 1);
    expect(fn).not.toHaveBeenCalled();
    expect(lp.fired()).toBe(false);
    lp.move(touch(45, 53));
    vi.advanceTimersByTime(1);
    expect(fn).toHaveBeenCalledTimes(1);
    expect(fn).toHaveBeenCalledWith(40, 50);
    expect(lp.fired()).toBe(true);
    vi.advanceTimersByTime(LONG_PRESS_MS * 4);
    lp.up();
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('works for a pen too', () => {
    const fn = vi.fn();
    createLongPress().down({ pointerType: 'pen', clientX: 1, clientY: 1 }, fn);
    vi.advanceTimersByTime(LONG_PRESS_MS);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('is cancelled by moving more than 10px', () => {
    const fn = vi.fn();
    const lp = createLongPress();
    lp.down(touch(0, 0), fn);
    lp.move(touch(8, 8));
    vi.advanceTimersByTime(LONG_PRESS_MS);
    expect(fn).not.toHaveBeenCalled();
    expect(lp.fired()).toBe(false);
  });

  it('ignores moves of other pointers', () => {
    const fn = vi.fn();
    const lp = createLongPress();
    lp.down(touch(0, 0, 1), fn);
    lp.move(touch(100, 100, 2));
    vi.advanceTimersByTime(LONG_PRESS_MS);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('is cancelled by lifting the finger', () => {
    const fn = vi.fn();
    const lp = createLongPress();
    lp.down(touch(0, 0), fn);
    vi.advanceTimersByTime(LONG_PRESS_MS - 100);
    lp.up();
    vi.advanceTimersByTime(LONG_PRESS_MS);
    expect(fn).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('never fires for a mouse', () => {
    const fn = vi.fn();
    const lp = createLongPress();
    lp.down({ pointerType: 'mouse', clientX: 0, clientY: 0 }, fn);
    vi.advanceTimersByTime(LONG_PRESS_MS * 2);
    expect(fn).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('ignores malformed presses', () => {
    const fn = vi.fn();
    const lp = createLongPress();
    lp.down({ pointerType: 'touch', clientX: NaN, clientY: 0 }, fn);
    lp.down({ pointerType: '', clientX: 0, clientY: 0 }, fn);
    lp.move(touch(Infinity, 0));
    vi.advanceTimersByTime(LONG_PRESS_MS);
    expect(fn).not.toHaveBeenCalled();
  });

  it("a new press clears the last one's fired state", () => {
    const lp = createLongPress();
    lp.down(touch(0, 0), () => {});
    vi.advanceTimersByTime(LONG_PRESS_MS);
    expect(lp.fired()).toBe(true);
    lp.down(touch(0, 0), () => {});
    expect(lp.fired()).toBe(false);
  });

  it("drops the browser's own contextmenu after a long press, but not a later right-click", () => {
    let now = 0;
    const fn = vi.fn();
    const lp = createLongPress(() => now);
    lp.down(touch(0, 0), fn);
    vi.advanceTimersByTime(LONG_PRESS_MS);
    expect(lp.claimContextMenu()).toBe(false);
    now += 2000;
    expect(lp.claimContextMenu()).toBe(true);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('lets a contextmenu that comes first win, and then stays quiet', () => {
    const fn = vi.fn();
    const lp = createLongPress();
    lp.down(touch(0, 0), fn);
    vi.advanceTimersByTime(300);
    expect(lp.claimContextMenu()).toBe(true);
    expect(lp.fired()).toBe(true);
    vi.advanceTimersByTime(LONG_PRESS_MS);
    expect(fn).not.toHaveBeenCalled();
  });

  it('always lets mouse right-clicks through, even in quick succession', () => {
    const lp = createLongPress();
    lp.down({ pointerType: 'mouse', clientX: 0, clientY: 0 }, () => {});
    expect(lp.claimContextMenu()).toBe(true);
    lp.down({ pointerType: 'mouse', clientX: 0, clientY: 0 }, () => {});
    expect(lp.claimContextMenu()).toBe(true);
    expect(lp.fired()).toBe(false);
  });

  it('dispose stops a pending press', () => {
    const fn = vi.fn();
    const lp = createLongPress();
    lp.down(touch(0, 0), fn);
    lp.dispose();
    vi.advanceTimersByTime(LONG_PRESS_MS);
    expect(fn).not.toHaveBeenCalled();
  });
});

describe('isTouchLike', () => {
  it('is true only for touch and pen', () => {
    expect(isTouchLike('touch')).toBe(true);
    expect(isTouchLike('pen')).toBe(true);
    expect(isTouchLike('mouse')).toBe(false);
    expect(isTouchLike('')).toBe(false);
    expect(isTouchLike(undefined)).toBe(false);
  });
});

describe('claimTapOpen', () => {
  it('lets the first tap open and drops the second tap of a double tap', () => {
    expect(claimTapOpen('a', 1000)).toBe(true);
    expect(claimTapOpen('a', 1000 + DOUBLE_TAP_MS - 1)).toBe(false);
    expect(claimTapOpen('a', 1000 + DOUBLE_TAP_MS)).toBe(true);
  });

  it('lets quick taps on different things each open', () => {
    expect(claimTapOpen('a', 1000)).toBe(true);
    expect(claimTapOpen('b', 1001)).toBe(true);
    expect(claimTapOpen('a', 1002)).toBe(true);
  });

  it('is not fooled by a clock that goes backwards', () => {
    expect(claimTapOpen('a', 5000)).toBe(true);
    expect(claimTapOpen('a', 100)).toBe(true);
  });
});
