import type { AppContext } from '../../core/applications/types';
import { joinPath, parsePath } from '../../core/filesystem/path';
import { useWindowStore } from '../../core/windows/windowStore';
import { Icon } from '../../components/ui/icons';
import { showAlert } from '../../shell/Dialogs/alertStore';
import { findNode, type SampleNode } from './sampleData';

export type FinderView = 'icon' | 'list';

export function Finder({ data }: AppContext) {
  const parts = parsePath(data.path);
  const folder = parts && findNode(parts);
  const view: FinderView = data.view === 'list' ? 'list' : 'icon';

  if (!parts || !folder || folder.kind !== 'folder') {
    return <p className="s7-finder__empty">This folder can't be found.</p>;
  }
  const items = folder.children ?? [];

  const open = (node: SampleNode) => {
    if (node.kind === 'folder') {
      // System 7 opens each folder in its own window.
      useWindowStore.getState().open('finder', { path: joinPath([...parts, node.name]), view });
    } else {
      showAlert({
        message: `"${node.name}" can't be opened yet.`,
        detail: 'These are sample files. Opening documents arrives with the Text Editor in Phase 3.',
        buttons: [{ label: 'OK', isDefault: true }],
      });
    }
  };

  return (
    <div className="s7-finder">
      <div className="s7-finder__info">
        <span>{items.length} {items.length === 1 ? 'item' : 'items'}</span>
        <span>Sample files, read-only</span>
      </div>
      {items.length === 0 ? (
        <p className="s7-finder__empty">{folder.name === 'Trash' ? 'The Trash is empty.' : 'This folder is empty.'}</p>
      ) : view === 'icon' ? (
        <ul className="s7-finder__icons" aria-label={`${folder.name} contents`}>
          {items.map((n) => (
            <li key={n.name}>
              <button type="button" className="s7-finder__item" onDoubleClick={() => open(n)} onKeyDown={(e) => e.key === 'Enter' && open(n)}>
                <Icon name={n.kind} />
                <span className="s7-finder__name">{n.name}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <table className="s7-finder__list" aria-label={`${folder.name} contents`}>
          <thead>
            <tr><th>Name</th><th>Size</th><th>Kind</th></tr>
          </thead>
          <tbody>
            {items.map((n) => (
              <tr key={n.name} tabIndex={0} onDoubleClick={() => open(n)} onKeyDown={(e) => e.key === 'Enter' && open(n)}>
                <td><Icon name={n.kind} size={16} /> {n.name}</td>
                <td>{n.size ?? '–'}</td>
                <td>{n.kind}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
