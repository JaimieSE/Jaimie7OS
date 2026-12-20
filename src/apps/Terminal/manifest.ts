import type { AppManifest } from '../../core/applications/types';
import { Terminal } from './Terminal';

export const terminalManifest: AppManifest = {
  id: 'terminal',
  name: 'Terminal',
  version: '0.1.0',
  icon: 'terminal',
  description: 'Runs a few commands on the files in SEVEN OS.',
  component: Terminal,
  window: { width: 480, height: 300, minWidth: 280, minHeight: 160, resizable: true },
};
