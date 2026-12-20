import type { AppManifest } from '../../core/applications/types';
import { Shortcuts } from './Shortcuts';

export const shortcutsManifest: AppManifest = {
  id: 'shortcuts',
  name: 'Keyboard Shortcuts',
  version: '0.1.0',
  icon: 'keyboard',
  description: 'Lists every Option-key shortcut.',
  component: Shortcuts,
  window: { width: 340, height: 320, minWidth: 260, minHeight: 160 },
  singleInstance: true,
};
