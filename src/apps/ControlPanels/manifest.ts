import type { AppManifest } from '../../core/applications/types';
import { ControlPanels } from './ControlPanels';

export const controlPanelsManifest: AppManifest = {
  id: 'control-panels',
  name: 'Control Panels',
  version: '0.1.0',
  icon: 'panel',
  description: 'Change the desktop pattern, menu blinking and sound.',
  component: ControlPanels,
  window: { width: 360, height: 360, minWidth: 300, minHeight: 220 },
  singleInstance: true,
};
