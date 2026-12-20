import { useState, type PointerEvent as ReactPointerEvent } from 'react';
import { Icon } from '../../components/ui/icons';
import { dropIntoProps } from '../../core/filesystem/fileDrag';
import type { IconSize } from '../../core/settings/settings';
import type { DesktopItem } from './desktopItems';

interface Props {
  item: DesktopItem;
  size?: IconSize;
  x: number;
  y: number;
  selected: boolean;
  onSelect: () => void;
  onOpen: () => void;
  onDrop: (x: number, y: number) => void;
  onContextMenu: (x: number, y: number) => void;
}

const DRAG_THRESHOLD = 4;

export function DesktopIcon({ item, size = 'large', x, y, selected, onSelect, onOpen, onDrop, onContextMenu }: Props) {
  const [drag, setDrag] = useState<{ dx: number; dy: number } | null>(null);

  function onPointerDown(e: ReactPointerEvent<HTMLButtonElement>) {
    if (e.button !== 0) return;
    onSelect();
    const el = e.currentTarget;
    const { clientX: sx, clientY: sy, pointerId } = e;
    el.setPointerCapture(pointerId);
    let moved = false;
    const move = (ev: PointerEvent) => {
      const dx = ev.clientX - sx;
      const dy = ev.clientY - sy;
      if (!moved && Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
      moved = true;
      setDrag({ dx, dy });
    };
    const end = (ev: PointerEvent) => {
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', end);
      el.removeEventListener('pointercancel', end);
      setDrag(null);
      if (moved && ev.type === 'pointerup') onDrop(x + ev.clientX - sx, y + ev.clientY - sy);
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
  }

  return (
    <button
      type="button"
      className={`s7-desktop-icon s7-desktop-icon--${size} ${selected ? 's7-desktop-icon--selected' : ''} ${drag ? 's7-desktop-icon--dragging' : ''}`}
      style={{ left: x + (drag?.dx ?? 0), top: y + (drag?.dy ?? 0) }}
      data-icon-id={item.id}
      {...(item.dropFolderId ? dropIntoProps(item.dropFolderId) : {})}
      onPointerDown={onPointerDown}
      onDoubleClick={onOpen}
      onFocus={onSelect}
      onKeyDown={(e) => {
        if (e.key !== 'Enter') return;
        e.preventDefault();
        onOpen();
      }}
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onSelect();
        onContextMenu(e.clientX, e.clientY);
      }}
    >
      <Icon name={item.icon} size={size === 'small' ? 16 : 32} />
      <span className="s7-desktop-icon__label">{item.label}</span>
    </button>
  );
}
