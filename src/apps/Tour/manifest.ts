import type { AppManifest } from '../../core/applications/types';
import { Tour } from './Tour';

export const tourManifest: AppManifest = {
  id: 'tour',
  name: 'Tour',
  version: '0.1.0',
  icon: 'tour',
  description: 'A short guided tour of my work, opening real windows as it goes.',
  component: Tour,
  window: { width: 340, height: 280, minWidth: 240, minHeight: 160, resizable: true },
  singleInstance: true,
  // Window ids change when windows are reopened on the next visit, so forget the ones this opened.
  restoreData: (data) => ({ ...data, opened: [] }),
};
