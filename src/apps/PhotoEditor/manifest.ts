import type { AppManifest } from '../../core/applications/types';
import { PhotoEditor } from './PhotoEditor';
import { APP_NAME, photoState } from './photoState';
import { exportPhoto, savePhoto, undoAdjustment } from './session';

export const photoEditorManifest: AppManifest = {
  id: 'photo-editor',
  name: APP_NAME,
  version: '0.1.0',
  icon: 'photo',
  description: 'Adjusts PNG, JPEG, GIF and WebP photos.',
  component: PhotoEditor,
  window: { width: 560, height: 440, minWidth: 360, minHeight: 260, resizable: true },
  // No fileTypes: Image Viewer opens images from the Finder. Use File > Open Photo… or Image Viewer's File > Edit in Photo Editor.
  title: (data) => photoState(data).title,
  hasUnsavedChanges: (data) => photoState(data).dirty,
  // Pixels and Undo history live in memory (session.ts), so a reopened window reads its file again, clean.
  restoreData: (data) => ({ ...data, dirty: false, canUndo: false, brightness: 0, contrast: 0 }),
  menus: ({ windowId, data, setData }) => {
    const { fileId, dirty, canUndo, scale } = photoState(data);
    return {
      File: [
        { label: 'Open Photo…', action: () => setData({ choosing: true }) },
        { label: 'Save', shortcut: '⌥S', disabled: !dirty, action: () => void savePhoto(windowId) },
        { label: 'Export…', disabled: fileId === null, action: () => void exportPhoto(windowId) },
        'separator',
        { label: 'Undo Adjustment', shortcut: '⌥U', disabled: !canUndo, action: () => void undoAdjustment(windowId) },
      ],
      View: [
        { label: 'Fit in Window', checked: scale === 'fit', action: () => setData({ scale: 'fit' }) },
        { label: 'Actual Size', checked: scale === 'actual', action: () => setData({ scale: 'actual' }) },
      ],
    };
  },
};
