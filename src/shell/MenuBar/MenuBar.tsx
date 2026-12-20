import { useEffect, useRef, useState } from 'react';
import { registry } from '../../core/applications/registry';
import { useFsStore } from '../../core/filesystem/fsStore';
import { TRASH } from '../../core/filesystem/tree';
import type { ClockFormat } from '../../core/settings/settings';
import { useSettingsStore } from '../../core/settings/settingsStore';
import { selectActiveWindow, useWindowStore } from '../../core/windows/windowStore';
import { Icon } from '../../components/ui/icons';
import { MenuList } from '../../components/ui/MenuList';
import { useDesktopStore } from '../Desktop/desktopStore';
import { useAlertStore } from '../../core/dialogs/alertStore';
import { formatClock } from './clock';
import { buildMenus, appMenusOf, findShortcut, typesCharacter, withCurrentEdit } from './menus';

function Clock() {
  const { showClock, clockFormat, showSeconds } = useSettingsStore((s) => s.settings);
  return showClock ? <Ticker format={clockFormat} seconds={showSeconds} /> : null;
}

function Ticker({ format, seconds }: { format: ClockFormat; seconds: boolean }) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), seconds ? 1000 : 15_000);
    return () => clearInterval(t);
  }, [seconds]);
  return <time dateTime={now.toISOString()}>{formatClock(now, format, seconds)}</time>;
}

export function MenuBar() {
  const active = useWindowStore(selectActiveWindow);
  const desktop = useWindowStore((s) => s.currentDesktop);
  const hasSelectedIcon = useDesktopStore((s) => s.selectedIcon !== null);
  const trashHasItems = useFsStore((s) => Object.values(s.tree).some((n) => n.parentId === TRASH));
  const [open, setOpen] = useState<number | null>(null);
  const barRef = useRef<HTMLElement>(null);
  const menus = buildMenus(active, hasSelectedIcon, trashHasItems);

  // Option-key shortcuts. Option avoids the browser's own Ctrl/Cmd shortcuts.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!e.altKey || e.ctrlKey || e.metaKey || useAlertStore.getState().alert) return;
      const item = findShortcut(typesCharacter(e) ? appMenusOf(active) : withCurrentEdit(menus, active), e.code);
      if (!item) return;
      e.preventDefault();
      item.action?.();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [menus, active]);

  useEffect(() => {
    if (open === null) return;
    const outside = (e: PointerEvent) => !barRef.current?.contains(e.target as Node) && setOpen(null);
    window.addEventListener('pointerdown', outside, true);
    return () => window.removeEventListener('pointerdown', outside, true);
  }, [open]);

  const close = () => {
    setOpen(null);
    (barRef.current?.querySelector(`[data-menu-index="${open}"]`) as HTMLElement | null)?.focus();
  };

  return (
    <nav ref={barRef} className="s7-menubar" aria-label="Menu bar">
      <ul className="s7-menubar__menus" role="menubar">
        {menus.map((m, i) => (
          <li key={m.id} className="s7-menubar__entry">
            <button
              type="button"
              role="menuitem"
              aria-haspopup="menu"
              aria-expanded={open === i}
              aria-label={m.id === 'system' ? 'System' : undefined}
              data-menu-index={i}
              className={`s7-menubar__title ${open === i ? 's7-menubar__title--open' : ''}`}
              onPointerDown={(e) => {
                e.preventDefault();
                setOpen(open === i ? null : i);
              }}
              onPointerEnter={() => open !== null && setOpen(i)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowDown') {
                  e.preventDefault();
                  setOpen(i);
                }
              }}
            >
              {m.id === 'system' ? <Icon name="seven" size={16} /> : m.label}
              <span className="s7-hit" aria-hidden="true" />
            </button>
            {open === i && (
              <MenuList
                key={i}
                label={m.id === 'system' ? 'System' : m.label}
                items={m.items}
                onClose={close}
                onNavigate={(dir) => setOpen((i + dir + menus.length) % menus.length)}
              />
            )}
          </li>
        ))}
      </ul>
      <div className="s7-menubar__status">
        <span className="s7-menubar__desktop" role="status" aria-live="polite">
          Desktop {desktop}
        </span>
        <Clock />
        <span className="s7-menubar__app" aria-label="Active application">
          {active ? registry.get(active.appId)?.name : 'Finder'}
        </span>
      </div>
    </nav>
  );
}
