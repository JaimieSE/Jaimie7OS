import type { ComponentType } from 'react';
import type { IconName } from '../../components/ui/icons';

export type WindowData = Record<string, unknown>;

/** One entry in a menu. 'separator' draws a dividing line. */
export type MenuItem =
  | 'separator'
  | { label: string; shortcut?: string; disabled?: boolean; checked?: boolean; action?: () => void };

/** Menus an app may add while one of its windows is active. */
export type AppMenuName = 'File' | 'View';

export interface AppContext {
  windowId: string;
  data: WindowData;
  setData: (patch: WindowData) => void;
}

export interface AppManifest {
  /** Lowercase id, e.g. 'control-panels'. Must be unique. */
  id: string;
  name: string;
  version: string;
  icon: IconName;
  description: string;
  component: ComponentType<AppContext>;
  window: { width: number; height: number; minWidth: number; minHeight: number; resizable?: boolean };
  /** Only one window at a time; launching again focuses it. */
  singleInstance?: boolean;
  /** Window title, if it depends on the window's data. Defaults to `name`. */
  title?: (data: WindowData) => string;
  /** Lowercase file extensions this app opens Finder opens matching files in this app with `{ fileId }`; the app must still check the file's format. */
  fileTypes?: string[];
  menus?: (ctx: AppContext) => Partial<Record<AppMenuName, MenuItem[]>>;
  /** True when closing this window would lose work. The shell then asks before closing. */
  hasUnsavedChanges?: (data: WindowData) => boolean;
  /**
   * Window data for a window reopened on the next visit (see core/windows/session.ts), or null to
   * leave it closed. Defaults to the data as it was. Use it to drop state that lived outside `data`.
   */
  restoreData?: (data: WindowData) => WindowData | null;
}
