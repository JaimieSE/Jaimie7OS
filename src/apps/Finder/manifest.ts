import type { AppManifest } from '../../core/applications/types';
import { parsePath } from '../../core/filesystem/path';
import { Finder } from './Finder';

export const finderManifest: AppManifest = {
  id: 'finder',
  name: 'Finder',
  version: '0.1.0',
  icon: 'folder',
  description: 'Browse folders and files.',
  component: Finder,
  window: { width: 420, height: 280, minWidth: 220, minHeight: 140 },
  title: (data) => {
    const parts = parsePath(data.path);
    return parts?.length ? parts[parts.length - 1]! : 'Seven HD';
  },
  menus: ({ data, setData }) => ({
    View: [
      { label: 'by Icon', checked: data.view !== 'list', action: () => setData({ view: 'icon' }) },
      { label: 'by Name', checked: data.view === 'list', action: () => setData({ view: 'list' }) },
    ],
  }),
};
