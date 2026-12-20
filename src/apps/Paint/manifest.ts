import type { AppManifest } from '../../core/applications/types';
import { Paint } from './Paint';
import { clearSelection, invertSelection, undoPaint } from './paintDocs';
import { exportPicture, PAINT_ID, savePicture } from './paintFile';
import { paintState, ZOOMS } from './paintState';

const ZOOM_LABELS = { 1: 'Actual Size', 2: 'Double Size', 4: 'Quadruple Size' } as const;

export const paintManifest: AppManifest = {
  id: PAINT_ID,
  name: 'Paint',
  version: '0.1.0',
  icon: 'paint',
  description: 'Draws one-bit black-and-white pictures.',
  component: Paint,
  window: { width: 600, height: 440, minWidth: 300, minHeight: 260, resizable: true },
  // No fileTypes: Image Viewer opens PNG files from Finder. Paint opens them with File > Open Picture….
  title: (data) => paintState(data).title,
  hasUnsavedChanges: (data) => data.dirty === true,
  // The picture and its Undo history live in memory (paintDocs.ts), so a reopened window starts clean:
  // it reads its file again, or shows a blank picture of the same size.
  restoreData: (data) => ({ ...data, dirty: false, canUndo: false, selection: null }),
  menus: ({ windowId, data, setData }) => {
    const { dirty, canUndo, selection, zoom } = paintState(data);
    return {
      File: [
        { label: 'New Picture…', action: () => setData({ panel: 'new' }) },
        { label: 'Open Picture…', action: () => setData({ panel: 'open' }) },
        { label: 'Save', shortcut: '⌥S', disabled: !dirty, action: () => void savePicture(windowId) },
        { label: 'Export…', action: () => void exportPicture(windowId) },
        'separator',
        // The shell's Edit > Undo is for text fields and Finder; Paint keeps its own.
        { label: 'Undo Paint', shortcut: '⌥U', disabled: !canUndo, action: () => undoPaint(windowId) },
        { label: 'Invert Selection', disabled: !selection, action: () => invertSelection(windowId) },
        { label: 'Clear Selection', disabled: !selection, action: () => clearSelection(windowId) },
      ],
      View: ZOOMS.map((z) => ({ label: ZOOM_LABELS[z], checked: zoom === z, action: () => setData({ zoom: z }) })),
    };
  },
};
