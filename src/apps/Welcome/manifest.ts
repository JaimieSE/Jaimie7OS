import type { AppManifest } from '../../core/applications/types';
import { Welcome } from './Welcome';

export const welcomeManifest: AppManifest = {
  id: 'welcome',
  name: 'Welcome',
  version: '0.1.0',
  icon: 'welcome',
  description: 'Who I am, what I have built and how to reach me.',
  component: Welcome,
  window: { width: 460, height: 520, minWidth: 260, minHeight: 200, resizable: true },
  singleInstance: true,
};
