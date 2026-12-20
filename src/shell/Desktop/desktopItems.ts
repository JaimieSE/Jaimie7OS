import type { WindowData } from '../../core/applications/types';
import type { IconName } from '../../components/ui/icons';
import { MENU_BAR_HEIGHT, type Size } from '../../core/windows/geometry';
import { ROOT, TRASH } from '../../core/filesystem/tree';

/** `dropFolderId`: items dragged onto this icon move into that folder. */
export interface DesktopItem { id: string; label: string; icon: IconName; appId: string; data?: WindowData; dropFolderId?: string }

export const DESKTOP_ITEMS: DesktopItem[] = [
  { id: 'hd', label: 'Seven HD', icon: 'disk', appId: 'finder', data: { folderId: ROOT }, dropFolderId: ROOT },
  { id: 'control-panels', label: 'Control Panels', icon: 'panel', appId: 'control-panels' },
  { id: 'about', label: 'About SEVEN OS', icon: 'info', appId: 'about' },
  { id: 'trash', label: 'Trash', icon: 'trash', appId: 'finder', data: { folderId: TRASH }, dropFolderId: TRASH },
];

export const GRID = 80;
export const ICON_WIDTH = 76;
export const ICON_HEIGHT = 56;
const MARGIN = 8;

/** System 7 layout: a column down the right edge, Trash in the bottom-right corner. */
export function defaultPosition(id: string, vp: Size) {
  const x = vp.width - ICON_WIDTH - MARGIN;
  if (id === 'trash') return { x, y: vp.height - ICON_HEIGHT - MARGIN };
  const i = DESKTOP_ITEMS.findIndex((d) => d.id === id);
  return { x, y: MENU_BAR_HEIGHT + MARGIN + i * GRID };
}

/** Snaps a dropped icon to the desktop grid and keeps it fully on screen. */
export function snapPosition(p: { x: number; y: number }, vp: Size) {
  const x = Math.round((p.x - MARGIN) / GRID) * GRID + MARGIN;
  const y = Math.round((p.y - MENU_BAR_HEIGHT - MARGIN) / GRID) * GRID + MENU_BAR_HEIGHT + MARGIN;
  return clampIcon({ x, y }, vp);
}

export function clampIcon(p: { x: number; y: number }, vp: Size) {
  return {
    x: Math.min(Math.max(p.x, 0), Math.max(0, vp.width - ICON_WIDTH)),
    y: Math.min(Math.max(p.y, MENU_BAR_HEIGHT), Math.max(MENU_BAR_HEIGHT, vp.height - ICON_HEIGHT)),
  };
}
