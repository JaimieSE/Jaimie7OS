import type { AppManifest, MenuItem } from '../../core/applications/types';
import { useFsStore } from '../../core/filesystem/fsStore';
import { isInside, TRASH } from '../../core/filesystem/tree';
import { undoable } from '../../core/filesystem/undoStore';
import { attempt } from '../../shell/Dialogs/alertStore';
import { Finder, finderState } from './Finder';
import { exportItem, importInto, newFolder, openItem } from './finderActions';

export const finderManifest: AppManifest = {
  id: 'finder',
  name: 'Finder',
  version: '0.1.0',
  icon: 'folder',
  description: 'Browse, organise, import and export your files.',
  component: Finder,
  window: { width: 420, height: 280, minWidth: 220, minHeight: 140 },
  title: (data) => (typeof data.title === 'string' ? data.title : 'Seven HD'),
  menus: ({ data, setData }) => {
    const fs = useFsStore.getState();
    const { folderId, view, selected } = finderState(data);
    const item = selected ? fs.tree[selected] : undefined;
    const inTrash = isInside(fs.tree, folderId, TRASH);
    const file: MenuItem[] = [
      { label: 'New Folder', shortcut: '⌥F', disabled: inTrash, action: () => void newFolder(folderId).then((id) => id && setData({ selected: id, renaming: id })) },
      { label: 'Open Item', disabled: !item, action: () => item && openItem(item, view) },
      { label: 'Rename', shortcut: '⌥R', disabled: !item, action: () => item && setData({ renaming: item.id }) },
      folderId === TRASH
        ? { label: 'Put Away', shortcut: '⌥Y', disabled: !item, action: () => item && void attempt(() => undoable.restore(item.id)) }
        : { label: 'Move to Trash', shortcut: '⌥T', disabled: !item || inTrash, action: () => item && void attempt(() => undoable.trash(item.id)) },
      'separator',
      { label: 'Import…', shortcut: '⌥I', disabled: inTrash, action: () => void importInto(folderId) },
      { label: 'Export…', shortcut: '⌥E', disabled: item?.kind !== 'file', action: () => item && void exportItem(item) },
    ];
    return {
      File: file,
      View: [
        { label: 'by Icon', checked: view === 'icon', action: () => setData({ view: 'icon' }) },
        { label: 'by Name', checked: view === 'list', action: () => setData({ view: 'list' }) },
      ],
    };
  },
};
