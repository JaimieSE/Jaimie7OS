import { create } from 'zustand';
import { registry } from '../applications/registry';
import type { WindowData } from '../applications/types';
import { validDesktop } from './desktops';
import { clampRect, MENU_BAR_HEIGHT, viewportSize, type Rect } from './geometry';
import type { Session } from './session';
import { halfRect, type HalfSide } from './snap';

export interface WindowState extends Rect {
  id: string;
  appId: string;
  minWidth: number;
  minHeight: number;
  resizable: boolean;
  z: number;
  /** The desktop (1 to 4) the window is on. Only the current desktop's windows are shown. */
  desktop: number;
  /** Size and place before zooming, so the zoom box can restore it. */
  unzoomed: Rect | null;
  data: WindowData;
}

interface WindowStore {
  windows: WindowState[];
  nextZ: number;
  nextId: number;
  /** The desktop being shown, 1 to 4. */
  currentDesktop: number;
  /** Opens a window for a registered app. Returns null for unknown app ids. */
  open: (appId: string, data?: WindowData) => string | null;
  close: (id: string) => void;
  closeAll: () => void;
  focus: (id: string) => void;
  move: (id: string, x: number, y: number) => void;
  resize: (id: string, width: number, height: number) => void;
  toggleZoom: (id: string) => void;
  setData: (id: string, patch: WindowData) => void;
  /** Pulls every window back on screen, e.g. after the browser window shrinks. */
  fitAll: () => void;
  /** Fills the left or right half of the screen. Only resizable windows snap. */
  snap: (id: string, side: HalfSide) => void;
  /** Shows another desktop and pulls its windows back on screen. Invalid numbers mean desktop 1. */
  switchDesktop: (n: number) => void;
  /** Puts a window on another desktop. The current desktop stays shown. */
  moveToDesktop: (id: string, n: number) => void;
  /**
   * Reopens saved windows (from `parseSession`) in front of any open ones, with new ids.
   * Sizes and limits come from each app's current manifest and every rect is clamped to the screen.
   */
  restore: (session: Session) => void;
}

const CASCADE = 22;

export const useWindowStore = create<WindowStore>()((set, get) => {
  const update = (id: string, fn: (w: WindowState) => Partial<WindowState>) =>
    set((s) => ({ windows: s.windows.map((w) => (w.id === id ? { ...w, ...fn(w) } : w)) }));
  const clamp = (w: WindowState, r: Rect) =>
    clampRect(r, { width: w.minWidth, height: w.minHeight }, viewportSize());

  return {
    windows: [],
    nextZ: 1,
    nextId: 1,
    currentDesktop: 1,

    open(appId, data = {}) {
      const app = registry.get(appId);
      if (!app) return null;
      const { windows, nextZ, nextId, currentDesktop } = get();
      if (app.singleInstance) {
        const existing = windows.find((w) => w.appId === appId);
        if (existing) {
          // Open on another desktop: go there rather than hide it or open a second one.
          if (existing.desktop !== currentDesktop) get().switchDesktop(existing.desktop);
          get().focus(existing.id);
          return existing.id;
        }
      }
      const { width, height, minWidth, minHeight, resizable = true } = app.window;
      const offset = (windows.filter((w) => w.desktop === currentDesktop).length % 8) * CASCADE;
      const vp = viewportSize();
      const size = clampRect({ x: 0, y: MENU_BAR_HEIGHT, width, height }, { width: minWidth, height: minHeight }, vp);
      // Open fully on screen: cascade from the top left, shifted left if the screen is narrow.
      const rect = clampRect(
        { ...size, x: Math.max(0, Math.min(48 + offset, vp.width - size.width)), y: MENU_BAR_HEIGHT + 32 + offset },
        { width: minWidth, height: minHeight },
        vp,
      );
      const id = `win-${nextId}`;
      set({
        windows: [...windows, { id, appId, ...rect, minWidth, minHeight, resizable, z: nextZ, desktop: currentDesktop, unzoomed: null, data }],
        nextZ: nextZ + 1,
        nextId: nextId + 1,
      });
      return id;
    },

    close: (id) => set((s) => ({ windows: s.windows.filter((w) => w.id !== id) })),
    closeAll: () => set({ windows: [], currentDesktop: 1 }),

    focus(id) {
      const { windows, nextZ } = get();
      const top = windows.reduce((m, w) => Math.max(m, w.z), 0);
      const target = windows.find((w) => w.id === id);
      if (!target || target.z === top) return;
      set({ nextZ: nextZ + 1 });
      update(id, () => ({ z: nextZ }));
    },

    move: (id, x, y) => update(id, (w) => clamp(w, { x, y, width: w.width, height: w.height })),
    resize: (id, width, height) => update(id, (w) => ({ ...clamp(w, { x: w.x, y: w.y, width, height }), unzoomed: null })),

    toggleZoom(id) {
      update(id, (w) => {
        if (w.unzoomed) return { ...clamp(w, w.unzoomed), unzoomed: null };
        const vp = viewportSize();
        const full = clamp(w, { x: 4, y: MENU_BAR_HEIGHT + 4, width: vp.width - 8, height: vp.height - MENU_BAR_HEIGHT - 8 });
        return { ...full, unzoomed: { x: w.x, y: w.y, width: w.width, height: w.height } };
      });
    },

    setData: (id, patch) => update(id, (w) => ({ data: { ...w.data, ...patch } })),
    fitAll: () => set((s) => ({ windows: s.windows.map((w) => ({ ...w, ...clamp(w, w) })) })),

    snap: (id, side) =>
      update(id, (w) => (w.resizable ? { ...halfRect(side, { width: w.minWidth, height: w.minHeight }, viewportSize()), unzoomed: null } : {})),

    switchDesktop(n) {
      const desktop = validDesktop(n);
      set((s) => ({
        currentDesktop: desktop,
        // The screen may have changed size since this desktop was last shown.
        windows: s.windows.map((w) => (w.desktop === desktop ? { ...w, ...clamp(w, w) } : w)),
      }));
    },

    moveToDesktop: (id, n) => update(id, (w) => ({ ...clamp(w, w), desktop: validDesktop(n) })),

    restore(session) {
      let { nextZ, nextId } = get();
      const windows = [...get().windows];
      for (const saved of [...session.windows].sort((a, b) => a.z - b.z)) {
        const app = registry.get(saved.appId);
        if (!app || (app.singleInstance && windows.some((w) => w.appId === app.id))) continue;
        let data: WindowData | null;
        try {
          data = app.restoreData ? app.restoreData(saved.data) : saved.data;
        } catch {
          data = null;
        }
        if (typeof data !== 'object' || data === null || Array.isArray(data)) continue;
        const { minWidth, minHeight, resizable = true } = app.window;
        const min = { width: minWidth, height: minHeight };
        const vp = viewportSize();
        windows.push({
          id: `win-${nextId}`,
          appId: app.id,
          ...clampRect(resizable ? saved : { ...saved, width: app.window.width, height: app.window.height }, min, vp),
          minWidth,
          minHeight,
          resizable,
          z: nextZ,
          desktop: validDesktop(saved.desktop),
          unzoomed: saved.unzoomed && resizable ? clampRect(saved.unzoomed, min, vp) : null,
          data,
        });
        nextZ += 1;
        nextId += 1;
      }
      set({ windows, nextZ, nextId, currentDesktop: validDesktop(session.currentDesktop) });
    },
  };
});

/** The focused window: the one with the highest z on the current desktop. */
export function selectActiveWindow(s: { windows: WindowState[]; currentDesktop: number }): WindowState | undefined {
  return s.windows.reduce<WindowState | undefined>(
    (top, w) => (w.desktop === s.currentDesktop && (!top || w.z > top.z) ? w : top),
    undefined,
  );
}
