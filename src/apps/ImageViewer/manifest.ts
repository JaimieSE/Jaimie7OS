import type { AppManifest } from '../../core/applications/types';
import { ImageViewer } from './ImageViewer';

export const imageViewerManifest: AppManifest = {
  id: 'image-viewer',
  name: 'Image Viewer',
  version: '0.1.0',
  icon: 'picture',
  description: 'Shows PNG, JPEG, GIF and WebP images.',
  component: ImageViewer,
  window: { width: 420, height: 340, minWidth: 200, minHeight: 140, resizable: true },
  fileTypes: ['png', 'jpg', 'jpeg', 'gif', 'webp'],
};
