import { useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { Icon } from '../../components/ui/icons';
import { dropIntoProps } from '../../core/filesystem/fileDrag';
import type { IconSize } from '../../core/settings/settings';
import { claimTapOpen, isTouchLike, useLongPress } from '../../hooks/useLongPress';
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
  // How the last press was made, and whether it became a drag: a tap with a finger opens the icon.
  const press = useRef({ touch: false, moved: false });
  const longPress = useLongPress();

  function onPointerDown(e: ReactPointerEvent<HTMLButtonElement>) {
    press.current = { touch: isTouchLike(e.pointerType), moved: false };
    if (e.button !== 0) return;
    onSelect();
    longPress.down(e, (px, py) => {
      onSelect();
      onContextMenu(px, py);
    });
    const el = e.currentTarget;
    const { clientX: sx, clientY: sy, pointerId } = e;
    el.setPointerCapture(pointerId);
    let moved = false;
    const move = (ev: PointerEvent) => {
      longPress.move(ev);
      const dx = ev.clientX - sx;
      const dy = ev.clientY - sy;
      if (!moved && Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
      if (!moved) longPress.up();
      moved = true;
      press.current.moved = true;
      setDrag({ dx, dy });
    };
    const end = (ev: PointerEvent) => {
      longPress.up();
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
      onClick={() => {
        // Like a phone: one tap selects and opens. A mouse still needs a double-click.
        const { touch, moved } = press.current;
        if (touch && !moved && !longPress.fired() && claimTapOpen(`icon:${item.id}`)) onOpen();
      }}
      onDoubleClick={() => !press.current.touch && onOpen()}
      onFocus={onSelect}
      onKeyDown={(e) => {
        if (e.key !== 'Enter') return;
        e.preventDefault();
        onOpen();
      }}
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
        if (!longPress.claimContextMenu()) return;
        onSelect();
        onContextMenu(e.clientX, e.clientY);
      }}
    >
      <Icon name={item.icon} size={size === 'small' ? 16 : 32} />
      <span className="s7-desktop-icon__label">{item.label}</span>
    </button>
  );
}
