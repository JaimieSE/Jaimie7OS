import type { AppManifest } from '../../core/applications/types';
import { About } from './About';

export const aboutManifest: AppManifest = {
  id: 'about',
  name: 'About SEVEN OS',
  version: '0.1.0',
  icon: 'info',
  description: 'Version and system information.',
  component: About,
  window: { width: 400, height: 230, minWidth: 400, minHeight: 230, resizable: false },
  singleInstance: true,
};
