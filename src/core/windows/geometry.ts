export const MENU_BAR_HEIGHT = 20;
export const TITLE_BAR_HEIGHT = 19;
/** Pixels of a window that must stay on screen so it can be dragged back. */
export const MIN_VISIBLE = 40;

export interface Rect { x: number; y: number; width: number; height: number }
export interface Size { width: number; height: number }

/** Keeps a window reachable: title bar below the menu bar, part of it on screen, size within limits. */
export function clampRect(r: Rect, min: Size, viewport: Size): Rect {
  // On screens smaller than an app's minimum, the screen wins so the window stays usable.
  const maxW = viewport.width;
  const maxH = Math.max(0, viewport.height - MENU_BAR_HEIGHT);
  const width = Math.round(Math.min(Math.max(r.width, min.width), maxW));
  const height = Math.round(Math.min(Math.max(r.height, min.height), maxH));
  // A window narrower than MIN_VISIBLE (only on a tiny screen) must stay wholly on screen.
  const visible = Math.min(MIN_VISIBLE, width);
  const x = Math.round(Math.min(Math.max(r.x, visible - width), viewport.width - visible));
  // On a screen too short for both limits, staying below the menu bar wins.
  const y = Math.round(Math.max(Math.min(r.y, viewport.height - TITLE_BAR_HEIGHT), MENU_BAR_HEIGHT));
  return { x, y, width, height };
}

export function viewportSize(): Size {
  return { width: window.innerWidth, height: window.innerHeight };
}
