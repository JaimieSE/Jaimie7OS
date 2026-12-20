import { useEffect, useState } from 'react';

/** How long a finger must rest before a press counts as a long press (a right-click on touch screens). */
export const LONG_PRESS_MS = 500;
/** Moving further than this, in CSS pixels, turns a press into a drag or a scroll. */
export const LONG_PRESS_SLOP = 10;
/** A second tap this soon after a tap opened something is the rest of a double tap, not another open. */
export const DOUBLE_TAP_MS = 500;
/** A context menu event this soon after a long press is the browser's own copy of it. */
const DUPLICATE_MENU_MS = 1000;

/** Touch and pen act as fingers: a tap opens, a long press shows the context menu. Mouse stays as it was. */
export const isTouchLike = (pointerType: string | undefined) => pointerType === 'touch' || pointerType === 'pen';

export interface PressPoint {
  pointerType: string;
  clientX: number;
  clientY: number;
  pointerId?: number;
}

export interface LongPress {
  /** Starts watching a press, to call onLongPress with where it started. Mouse presses are ignored. */
  down(e: PressPoint, onLongPress: (x: number, y: number) => void): void;
  /** Cancels the press once it moves further than LONG_PRESS_SLOP. */
  move(e: PressPoint): void;
  /** Lifting the finger, or the browser cancelling the press, stops the wait. */
  up(): void;
  /** True once the current (or just finished) press has shown its menu: its tap must not also open. */
  fired(): boolean;
  /**
   * Call from a contextmenu handler. Returns false when the menu for this press is already showing
   * (Android Chrome fires contextmenu on a long press too); otherwise claims the press and returns true.
   */
  claimContextMenu(): boolean;
  /** Stops any pending timer, for unmounting. */
  dispose(): void;
}

/**
 * Watches touch and pen presses and calls the press's onLongPress, once, with where it started when
 * it stays within LONG_PRESS_SLOP pixels for LONG_PRESS_MS. Pure apart from setTimeout, so it is unit-testable.
 */
export function createLongPress(now: () => number = Date.now): LongPress {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let start: { x: number; y: number; id: number | undefined } | null = null;
  let firedThisPress = false;
  let firedAt = -Infinity;

  const stop = () => {
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
    start = null;
  };
  const markFired = () => {
    firedThisPress = true;
    firedAt = now();
  };

  return {
    down(e, onLongPress) {
      stop();
      firedThisPress = false;
      if (!isTouchLike(e.pointerType) || !Number.isFinite(e.clientX) || !Number.isFinite(e.clientY)) return;
      const s = { x: e.clientX, y: e.clientY, id: e.pointerId };
      start = s;
      timer = setTimeout(() => {
        stop();
        markFired();
        onLongPress(s.x, s.y);
      }, LONG_PRESS_MS);
    },
    move(e) {
      if (!start || (e.pointerId !== undefined && start.id !== undefined && e.pointerId !== start.id)) return;
      if (Math.hypot(e.clientX - start.x, e.clientY - start.y) > LONG_PRESS_SLOP) stop();
    },
    up: stop,
    fired: () => firedThisPress,
    claimContextMenu() {
      if (firedThisPress && now() - firedAt < DUPLICATE_MENU_MS) return false;
      // A finger's press is claimed so its tap doesn't also open; a mouse right-click has no tap to suppress.
      if (start) {
        stop();
        markFired();
      }
      return true;
    },
    dispose: stop,
  };
}

/**
 * Remembers what a tap last opened and when, so the second tap of a double tap on the same thing
 * doesn't open it again (the dblclick some browsers add is ignored for touch anyway).
 * Returns true if this tap may open `key`.
 */
let lastTapOpen: { key: string; at: number } | null = null;
export function claimTapOpen(key: string, now: number = Date.now()): boolean {
  if (lastTapOpen?.key === key && now >= lastTapOpen.at && now - lastTapOpen.at < DOUBLE_TAP_MS) return false;
  lastTapOpen = { key, at: now };
  return true;
}
/** For tests. */
export function resetTapOpen() {
  lastTapOpen = null;
}

/** A LongPress for a component; its timer stops when the component unmounts. */
export function useLongPress(): LongPress {
  const [press] = useState(() => createLongPress());
  useEffect(() => () => press.dispose(), [press]);
  return press;
}
