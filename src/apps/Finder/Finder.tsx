import { useEffect, useRef } from 'react';
import type { AppContext } from '../../core/applications/types';
import { FORMAT_LABELS, formatSize } from '../../core/filesystem/content';
import { useFsStore } from '../../core/filesystem/fsStore';
import { undoable } from '../../core/filesystem/undoStore';
import { children, ROOT, TRASH, type FsNode } from '../../core/filesystem/tree';
import { useSettingsStore } from '../../core/settings/settingsStore';
import { Icon } from '../../components/ui/icons';
import { attempt } from '../../core/dialogs/alertStore';
import { dragItemProps, dropIntoProps } from '../../core/filesystem/fileDrag';
import { claimTapOpen, isTouchLike, useLongPress } from '../../hooks/useLongPress';
import { openItem } from './finderActions';

export type FinderView = 'icon' | 'list';

/** Reads Finder's window data, which is untrusted: anything unexpected falls back to safe defaults. */
export function finderState(data: AppContext['data']) {
  const tree = useFsStore.getState().tree;
  const folderId = typeof data.folderId === 'string' ? data.folderId : ROOT;
  const selected = typeof data.selected === 'string' && tree[data.selected]?.parentId === folderId ? data.selected : null;
  return {
    folderId,
    view: (data.view === 'list' ? 'list' : 'icon') as FinderView,
    selected,
    renaming: selected !== null && data.renaming === selected ? selected : null,
  };
}

function RenameField({ node, onDone }: { node: FsNode; onDone: () => void }) {
  const ref = useRef<HTMLInputElement>(null);
  const done = useRef(false);
  useEffect(() => ref.current?.select(), []);
  const finish = (save: boolean) => {
    if (done.current) return;
    done.current = true;
    const name = ref.current?.value ?? node.name;
    onDone();
    if (save && name !== node.name) void attempt(() => undoable.rename(node.id, name));
  };
  return (
    <input
      ref={ref}
      className="s7-finder__rename"
      aria-label={`New name for ${node.name}`}
      defaultValue={node.name}
      maxLength={255}
      autoFocus
      onKeyDown={(e) => {
        e.stopPropagation();
        // preventDefault stops the same key press from also clicking an alert's default button.
        if (e.key === 'Enter' || e.key === 'Escape') e.preventDefault();
        if (e.key === 'Enter') finish(true);
        if (e.key === 'Escape') finish(false);
      }}
      onBlur={() => finish(true)}
    />
  );
}

export function Finder({ data, setData }: AppContext) {
  const tree = useFsStore((s) => s.tree);
  const status = useFsStore((s) => s.status);
  const iconPx = useSettingsStore((s) => (s.settings.iconSize === 'small' ? 16 : 32));
  const { folderId, view, selected, renaming } = finderState(data);
  // On touch screens a tap selects and opens; holding a finger on an item only selects it (for Edit > Cut).
  const touch = useRef(false);
  const longPress = useLongPress();
  const folder = tree[folderId];
  const title = folder?.name ?? 'Seven HD';

  useEffect(() => {
    if (data.title !== title) setData({ title });
  }, [data.title, title, setData]);

  if (!folder || folder.kind !== 'folder') {
    return <p className="s7-finder__empty">This folder can't be found.</p>;
  }
  const items = children(tree, folderId);
  const select = (id: string | null) => id !== selected && setData({ selected: id, renaming: null });

  const itemProps = (n: FsNode) => ({
    'data-item-id': n.id,
    'aria-selected': n.id === selected,
    ...(renaming === n.id ? {} : dragItemProps(n.id)),
    ...(n.kind === 'folder' ? dropIntoProps(n.id) : {}),
    onPointerDown: (e: React.PointerEvent) => {
      touch.current = isTouchLike(e.pointerType);
      if (e.button === 0 && renaming !== n.id) longPress.down(e, () => setData({ selected: n.id, renaming: null }));
    },
    onPointerMove: (e: React.PointerEvent) => longPress.move(e),
    onPointerUp: () => longPress.up(),
    onPointerCancel: () => longPress.up(),
    onClick: () => {
      select(n.id);
      if (touch.current && renaming !== n.id && !longPress.fired() && claimTapOpen(`finder:${n.id}`)) openItem(n, view);
    },
    onFocus: () => select(n.id),
    onDoubleClick: () => !touch.current && openItem(n, view),
    onKeyDown: (e: React.KeyboardEvent) => {
      if (e.key !== 'Enter' || renaming === n.id) return;
      e.preventDefault();
      openItem(n, view);
    },
  });
  const name = (n: FsNode) =>
    renaming === n.id ? <RenameField node={n} onDone={() => setData({ renaming: null })} /> : <span className="s7-finder__name">{n.name}</span>;

  return (
    <div className="s7-finder" {...dropIntoProps(folderId)} onClick={(e) => e.target === e.currentTarget && select(null)}>
      <div className="s7-finder__info">
        <span>{items.length} {items.length === 1 ? 'item' : 'items'}</span>
        <span>{status === 'unavailable' ? "Changes won't be saved" : folderId === TRASH ? 'Drag items here to throw them away' : ''}</span>
      </div>
      {items.length === 0 ? (
        <p className="s7-finder__empty">{folderId === TRASH ? 'The Trash is empty.' : 'This folder is empty.'}</p>
      ) : view === 'icon' ? (
        <ul className={`s7-finder__icons ${iconPx === 16 ? 's7-finder__icons--small' : ''}`} aria-label={`${folder.name} contents`}>
          {items.map((n) => (
            <li key={n.id}>
              {renaming === n.id ? (
                <div className="s7-finder__item" {...itemProps(n)}>
                  <Icon name={n.kind === 'folder' ? 'folder' : 'document'} size={iconPx} />
                  {name(n)}
                </div>
              ) : (
                <button type="button" className="s7-finder__item" {...itemProps(n)}>
                  <Icon name={n.kind === 'folder' ? 'folder' : 'document'} size={iconPx} />
                  {name(n)}
                </button>
              )}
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
              <tr key={n.id} tabIndex={0} {...itemProps(n)}>
                <td><Icon name={n.kind === 'folder' ? 'folder' : 'document'} size={16} /> {name(n)}</td>
                <td>{n.kind === 'file' ? formatSize(n.size) : '–'}</td>
                <td>{n.kind === 'folder' ? 'folder' : FORMAT_LABELS[n.format ?? 'binary']}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
