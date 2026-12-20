import { create } from 'zustand';
import { registry } from '../applications/registry';
import type { WindowData } from '../applications/types';
import { clampRect, MENU_BAR_HEIGHT, viewportSize, type Rect } from './geometry';

export interface WindowState extends Rect {
  id: string;
  appId: string;
  minWidth: number;
  minHeight: number;
  resizable: boolean;
  z: number;
  /** Size and place before zooming, so the zoom box can restore it. */
  unzoomed: Rect | null;
  data: WindowData;
}

interface WindowStore {
  windows: WindowState[];
  nextZ: number;
  nextId: number;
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

    open(appId, data = {}) {
      const app = registry.get(appId);
      if (!app) return null;
      const { windows, nextZ, nextId } = get();
      if (app.singleInstance) {
        const existing = windows.find((w) => w.appId === appId);
        if (existing) {
          get().focus(existing.id);
          return existing.id;
        }
      }
      const { width, height, minWidth, minHeight, resizable = true } = app.window;
      const offset = (windows.length % 8) * CASCADE;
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
        windows: [...windows, { id, appId, ...rect, minWidth, minHeight, resizable, z: nextZ, unzoomed: null, data }],
        nextZ: nextZ + 1,
        nextId: nextId + 1,
      });
      return id;
    },

    close: (id) => set((s) => ({ windows: s.windows.filter((w) => w.id !== id) })),
    closeAll: () => set({ windows: [] }),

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
  };
});

/** The focused window: the one with the highest z. */
export function selectActiveWindow(s: { windows: WindowState[] }): WindowState | undefined {
  return s.windows.reduce<WindowState | undefined>((top, w) => (!top || w.z > top.z ? w : top), undefined);
}
