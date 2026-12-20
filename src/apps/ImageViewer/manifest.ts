import type { AppManifest } from '../../core/applications/types';
import { useWindowStore } from '../../core/windows/windowStore';
import { ImageViewer } from './ImageViewer';
import { viewerState } from './viewerState';

export const imageViewerManifest: AppManifest = {
  id: 'image-viewer',
  name: 'Image Viewer',
  version: '0.1.0',
  icon: 'picture',
  description: 'Shows PNG, JPEG, GIF and WebP images.',
  component: ImageViewer,
  window: { width: 420, height: 340, minWidth: 200, minHeight: 140, resizable: true },
  title: (data) => (typeof data.title === 'string' ? data.title : 'Image Viewer'),
  fileTypes: ['png', 'jpg', 'jpeg', 'gif', 'webp'],
  // No shortcuts: the shell's matcher only knows Option plus a letter, and the free letters don't suit these.
  menus: ({ data, setData }) => {
    const { fileId, scale } = viewerState(data);
    return {
      File: [
        {
          label: 'Edit in Photo Editor',
          disabled: fileId === null,
          action: () => {
            if (fileId) useWindowStore.getState().open('photo-editor', { fileId });
          },
        },
      ],
      View: [
        { label: 'Actual Size', checked: scale === 'actual', action: () => setData({ scale: 'actual' }) },
        { label: 'Fit in Window', checked: scale === 'fit', action: () => setData({ scale: 'fit' }) },
      ],
    };
  },
};
