import type { WindowData } from '../../core/applications/types';
import type { IconName } from '../../components/ui/icons';
import { MENU_BAR_HEIGHT, type Size } from '../../core/windows/geometry';
import { ROOT, TRASH } from '../../core/filesystem/tree';
import type { IconSize } from '../../core/settings/settings';

/** `dropFolderId`: items dragged onto this icon move into that folder. */
export interface DesktopItem { id: string; label: string; icon: IconName; appId: string; data?: WindowData; dropFolderId?: string }

export const DESKTOP_ITEMS: DesktopItem[] = [
  { id: 'hd', label: 'Seven HD', icon: 'disk', appId: 'finder', data: { folderId: ROOT }, dropFolderId: ROOT },
  { id: 'control-panels', label: 'Control Panels', icon: 'panel', appId: 'control-panels' },
  { id: 'about', label: 'About SEVEN OS', icon: 'info', appId: 'about' },
  { id: 'welcome', label: 'Welcome', icon: 'welcome', appId: 'welcome' },
  { id: 'tour', label: 'Tour', icon: 'tour', appId: 'tour' },
  { id: 'trash', label: 'Trash', icon: 'trash', appId: 'finder', data: { folderId: TRASH }, dropFolderId: TRASH },
];

export const GRID = 80;
export const ICON_WIDTH = 76;
export const ICON_HEIGHT = 56;
const MARGIN = 8;

/** Grid pitch and icon box for each icon size. Small icons (16px) sit on a tighter grid. */
export const ICON_METRICS: Record<IconSize, { grid: number; width: number; height: number }> = {
  large: { grid: GRID, width: ICON_WIDTH, height: ICON_HEIGHT },
  small: { grid: 56, width: 64, height: 48 },
};

/** System 7 layout: a column down the right edge, Trash in the bottom-right corner. */
export function defaultPosition(id: string, vp: Size, size: IconSize = 'large') {
  const m = ICON_METRICS[size];
  const x = vp.width - m.width - MARGIN;
  if (id === 'trash') return { x, y: vp.height - m.height - MARGIN };
  const i = DESKTOP_ITEMS.findIndex((d) => d.id === id);
  return { x, y: MENU_BAR_HEIGHT + MARGIN + i * m.grid };
}

/** Snaps a dropped icon to the desktop grid and keeps it fully on screen. */
export function snapPosition(p: { x: number; y: number }, vp: Size, size: IconSize = 'large') {
  const { grid } = ICON_METRICS[size];
  const x = Math.round((p.x - MARGIN) / grid) * grid + MARGIN;
  const y = Math.round((p.y - MENU_BAR_HEIGHT - MARGIN) / grid) * grid + MENU_BAR_HEIGHT + MARGIN;
  return clampIcon({ x, y }, vp, size);
}

export function clampIcon(p: { x: number; y: number }, vp: Size, size: IconSize = 'large') {
  const m = ICON_METRICS[size];
  return {
    x: Math.min(Math.max(p.x, 0), Math.max(0, vp.width - m.width)),
    y: Math.min(Math.max(p.y, MENU_BAR_HEIGHT), Math.max(MENU_BAR_HEIGHT, vp.height - m.height)),
  };
}
