import type { AppManifest } from '../../core/applications/types';
import { Find } from './Find';

export const findManifest: AppManifest = {
  id: 'find',
  name: 'Find',
  version: '0.1.0',
  icon: 'find',
  description: 'Finds items by name, and text documents by what they say.',
  component: Find,
  window: { width: 420, height: 300, minWidth: 300, minHeight: 200 },
  singleInstance: true,
};
