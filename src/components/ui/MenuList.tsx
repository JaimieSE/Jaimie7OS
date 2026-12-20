import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import type { MenuItem } from '../../core/applications/types';
import { useSettingsStore } from '../../core/settings/settingsStore';

const BLINK_MS = 70;

interface Props {
  items: MenuItem[];
  label: string;
  onClose: () => void;
  /** Left/Right arrow keys, to move to the neighbouring menu. */
  onNavigate?: (dir: -1 | 1) => void;
}

/** A pull-down or context menu. Chosen items flash per the Menu Blinking setting, then run. */
export function MenuList({ items, label, onClose, onNavigate }: Props) {
  const blinks = useSettingsStore((s) => s.settings.menuBlinks);
  const [blinking, setBlinking] = useState<number | null>(null);
  const [flashOn, setFlashOn] = useState(false);
  const ref = useRef<HTMLUListElement>(null);

  // A menu closed mid-blink (a click outside) must not run the item later.
  const blinkTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  useEffect(() => () => {
    if (blinkTimer.current !== null) clearInterval(blinkTimer.current);
  }, []);

  useEffect(() => {
    ref.current?.querySelector<HTMLElement>('[role^="menuitem"]:not([aria-disabled="true"])')?.focus();
  }, []);

  function choose(index: number) {
    const item = items[index];
    if (!item || item === 'separator' || item.disabled || blinking !== null) return;
    if (blinks === 0) {
      onClose();
      item.action?.();
      return;
    }
    setBlinking(index);
    let step = 0;
    const timer = setInterval(() => {
      step++;
      setFlashOn(step % 2 === 1);
      if (step >= blinks * 2) {
        clearInterval(timer);
        blinkTimer.current = null;
        onClose();
        item.action?.();
      }
    }, BLINK_MS);
    blinkTimer.current = timer;
  }

  function onKeyDown(e: KeyboardEvent) {
    const enabled = [...(ref.current?.querySelectorAll<HTMLElement>('[role^="menuitem"]:not([aria-disabled="true"])') ?? [])];
    const at = enabled.indexOf(document.activeElement as HTMLElement);
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const next = e.key === 'ArrowDown' ? at + 1 : at - 1;
      enabled[(next + enabled.length) % enabled.length]?.focus();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      onNavigate?.(e.key === 'ArrowLeft' ? -1 : 1);
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      choose(Number((document.activeElement as HTMLElement).dataset.index));
    }
  }

  return (
    <ul ref={ref} className="s7-menu" role="menu" aria-label={label} onKeyDown={onKeyDown}>
      {items.map((item, i) =>
        item === 'separator' ? (
          <li key={i} role="separator" className="s7-menu__separator" />
        ) : (
          <li
            key={i}
            data-index={i}
            role={item.checked === undefined ? 'menuitem' : 'menuitemcheckbox'}
            aria-checked={item.checked}
            aria-disabled={item.disabled || undefined}
            tabIndex={-1}
            className={`s7-menu__item ${blinking === i && !flashOn ? 's7-menu__item--hilite' : ''}`}
            onClick={() => choose(i)}
          >
            <span className="s7-menu__check" aria-hidden="true">{item.checked ? '✓' : ''}</span>
            <span className="s7-menu__label">{item.label}</span>
            {item.shortcut && <span className="s7-menu__shortcut">{item.shortcut}</span>}
          </li>
        ),
      )}
    </ul>
  );
}
