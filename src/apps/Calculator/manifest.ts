import type { AppManifest } from '../../core/applications/types';
import { Calculator } from './Calculator';

export const calculatorManifest: AppManifest = {
  id: 'calculator',
  name: 'Calculator',
  version: '0.1.0',
  icon: 'calculator',
  description: 'Does simple arithmetic.',
  component: Calculator,
  window: { width: 200, height: 260, minWidth: 200, minHeight: 260, resizable: false },
  singleInstance: true,
};
