import { registry } from '../core/applications/registry';
import type { WindowData } from '../core/applications/types';
import { useFsStore } from '../core/filesystem/fsStore';
import { isValidName } from '../core/filesystem/path';
import { children, type FsNode, type Tree } from '../core/filesystem/tree';
import { notify } from '../core/notifications/notificationStore';
import { MENU_BAR_HEIGHT, viewportSize, type Size } from '../core/windows/geometry';
import { useWindowStore } from '../core/windows/windowStore';
import type { Project } from './profile';
import { findPortfolio } from './seed';

/**
 * Opens things in the visitor's copy of the portfolio by name, for the Welcome
 * window's project cards and the Tour. Names come from profile.json, so they are
 * checked like any other name, and looked up in the tree, ignoring case.
 */

export const RESTORE_HINT = 'Choose Restore Portfolio in Welcome to get a fresh copy.';
const MAX_DEPTH = 8;

/** The node at `path` inside the Portfolio folder (`[]` is the folder itself), if there is one. */
export function findPortfolioItem(path: readonly string[], tree: Tree = useFsStore.getState().tree): FsNode | undefined {
  if (path.length > MAX_DEPTH || !path.every((p) => typeof p === 'string' && isValidName(p))) return undefined;
  let node = findPortfolio(tree);
  for (const name of path) {
    if (node?.kind !== 'folder') return undefined;
    const lower = name.toLocaleLowerCase();
    node = children(tree, node.id).find((n) => n.name.toLocaleLowerCase() === lower);
  }
  return node;
}

/** Brings an existing window forward, on its own desktop. */
function bringForward(id: string) {
  const store = useWindowStore.getState();
  const w = store.windows.find((x) => x.id === id);
  if (!w) return;
  if (w.desktop !== store.currentDesktop) store.switchDesktop(w.desktop);
  store.focus(id);
}

/** A window of `appId` already showing this folder or file, so it isn't opened twice. */
function existingWindow(appId: string, data: WindowData): string | undefined {
  const key = 'folderId' in data ? 'folderId' : 'fileId';
  return useWindowStore.getState().windows.find((w) => w.appId === appId && w.data[key] === data[key])?.id;
}

/** How to open a node: Finder for folders, the app registered for a file's extension. */
function opener(node: FsNode): { appId: string; data: WindowData } | null {
  if (node.kind === 'folder') return { appId: 'finder', data: { folderId: node.id } };
  const app = registry.forFile(node.name);
  return app ? { appId: app.id, data: { fileId: node.id } } : null;
}

/**
 * Opens the folder or file at `path` inside the Portfolio folder: a folder in Finder, a file
 * in the app for its extension. A window already showing it comes forward instead.
 * Returns the window's id, or null (after saying why) if it can't be found or opened.
 */
export function openPortfolioItem(path: readonly string[]): string | null {
  const node = findPortfolioItem(path);
  const name = path[path.length - 1];
  if (!node) {
    if (!findPortfolio()) notify({ message: 'The Portfolio folder can\'t be found.', detail: RESTORE_HINT });
    else notify({ message: `"${typeof name === 'string' ? name : ''}" can't be found in the Portfolio folder.`, detail: RESTORE_HINT });
    return null;
  }
  const how = opener(node);
  if (!how) {
    notify({ message: `There's no application that can open "${node.name}".` });
    return null;
  }
  const existing = existingWindow(how.appId, how.data);
  if (existing) {
    bringForward(existing);
    return existing;
  }
  return useWindowStore.getState().open(how.appId, how.data);
}

/** A project's Read Me, cover picture and video (if any), as paths inside the Portfolio folder. */
export function projectPaths(project: Project): string[][] {
  const dir = ['Projects', project.folder];
  return [[...dir, 'Read Me.txt'], ...[project.cover, project.video].filter(Boolean).map((f) => [...dir, f])];
}

const GAP = 12;

/**
 * Where to put windows of these sizes so they sit side by side from the top left, rather than
 * cascade on top of each other. A window that doesn't fit beside the last one cascades instead.
 */
export function tilePositions(sizes: readonly Size[], vp: Size): { x: number; y: number }[] {
  let x = 16;
  return sizes.map((s, i) => {
    const fits = x + s.width <= vp.width;
    const at = fits ? { x, y: MENU_BAR_HEIGHT + 16 } : { x: 16 + i * 24, y: MENU_BAR_HEIGHT + 16 + i * 24 };
    x = fits ? x + s.width + GAP : x;
    return at;
  });
}

/** Moves these windows (ids that no longer exist are skipped) into tiles. Moves are clamped by the store. */
export function tileWindows(ids: readonly string[]) {
  const store = useWindowStore.getState();
  const wins = ids.map((id) => store.windows.find((w) => w.id === id)).filter((w) => w !== undefined);
  tilePositions(wins, viewportSize()).forEach((p, i) => store.move(wins[i]!.id, p.x, p.y));
}

/**
 * Opens several items side by side. Returns the ids of the windows this opened, leaving out
 * ones that were already open, so a caller can later close only its own.
 */
export function openPortfolioItems(paths: readonly (readonly string[])[]): string[] {
  if (paths.length === 0) return [];
  if (!findPortfolio()) {
    // One message, not one per item.
    notify({ message: 'The Portfolio folder can\'t be found.', detail: RESTORE_HINT });
    return [];
  }
  const before = new Set(useWindowStore.getState().windows.map((w) => w.id));
  const opened = paths.map((p) => openPortfolioItem(p)).filter((id): id is string => id !== null && !before.has(id));
  tileWindows(opened);
  return opened;
}

/** Opens a project's Read Me, cover picture and video side by side (see openPortfolioItems). */
export const openProject = (project: Project): string[] => openPortfolioItems(projectPaths(project));
