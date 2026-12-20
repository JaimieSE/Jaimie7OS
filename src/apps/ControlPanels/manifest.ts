import type { AppManifest } from '../../core/applications/types';
import { ControlPanels } from './ControlPanels';

export const controlPanelsManifest: AppManifest = {
  id: 'control-panels',
  name: 'Control Panels',
  version: '0.1.0',
  icon: 'panel',
  description: 'Change the theme, desktop pattern, pets and wallpaper, icon size, menu bar clock, menu blinking and sound.',
  component: ControlPanels,
  window: { width: 420, height: 680, minWidth: 300, minHeight: 220 },
  singleInstance: true,
};
