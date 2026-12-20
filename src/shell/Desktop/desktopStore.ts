import { create } from 'zustand';
import type { MenuItem } from '../../core/applications/types';

interface DesktopStore {
  selectedIcon: string | null;
  contextMenu: { x: number; y: number; items: MenuItem[] } | null;
  phase: 'starting' | 'running' | 'shut-down';
  select: (id: string | null) => void;
  openContextMenu: (x: number, y: number, items: MenuItem[]) => void;
  closeContextMenu: () => void;
  setPhase: (phase: DesktopStore['phase']) => void;
}

export const useDesktopStore = create<DesktopStore>()((set) => ({
  selectedIcon: null,
  contextMenu: null,
  phase: 'starting',
  select: (selectedIcon) => set({ selectedIcon }),
  openContextMenu: (x, y, items) => set({ contextMenu: { x, y, items } }),
  closeContextMenu: () => set({ contextMenu: null }),
  setPhase: (phase) => set({ phase }),
}));
