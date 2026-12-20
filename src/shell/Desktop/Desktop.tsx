import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { DesktopPets } from '../Pets/DesktopPets';
import { useSettingsStore } from '../../core/settings/settingsStore';
import { selectActiveWindow, useWindowStore } from '../../core/windows/windowStore';
import { useLongPress } from '../../hooks/useLongPress';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { useViewport } from '../../hooks/useViewport';
import { patternCss } from '../../themes/system7-classic/patterns';
import { desktopContextItems, openItem } from '../actions';
import { Window } from '../Window/Window';
import { clampIcon, defaultPosition, DESKTOP_ITEMS, snapPosition } from './desktopItems';
import { DesktopIcon } from './DesktopIcon';
import { useDesktopStore } from './desktopStore';
import { msToNextMinute, wallpaperCss, wallpaperFor } from './wallpaper';
import './wallpaper.css';
import '../touch.css';

const currentMinute = () => Math.floor(Date.now() / 60_000);
const noMinute = () => 0;
const noSubscription = () => () => {};

/** Wakes once at the start of each minute, while subscribed. */
function subscribeMinute(onChange: () => void): () => void {
  let timer: ReturnType<typeof setTimeout>;
  const arm = () => {
    timer = setTimeout(() => {
      onChange();
      arm();
    }, msToNextMinute(new Date()));
  };
  arm();
  return () => clearTimeout(timer);
}

/** The time-of-day wallpaper as a CSS background, redrawn each minute; null when turned off. */
function useWallpaper(enabled: boolean): string | null {
  const minute = useSyncExternalStore(enabled ? subscribeMinute : noSubscription, enabled ? currentMinute : noMinute);
  return useMemo(() => (enabled ? wallpaperCss(wallpaperFor(new Date(minute * 60_000))) : null), [enabled, minute]);
}

export function Desktop() {
  const vp = useViewport();
  const pattern = useSettingsStore((s) => s.settings.desktopPattern);
  const wallpaper = useWallpaper(useSettingsStore((s) => s.settings.dynamicWallpaper));
  const reducedMotion = useReducedMotion();
  const positions = useSettingsStore((s) => s.settings.iconPositions);
  const iconSize = useSettingsStore((s) => s.settings.iconSize);
  const update = useSettingsStore((s) => s.update);
  const windows = useWindowStore((s) => s.windows);
  const currentDesktop = useWindowStore((s) => s.currentDesktop);
  const activeId = useWindowStore((s) => selectActiveWindow(s)?.id);
  const { selectedIcon, select, openContextMenu } = useDesktopStore();

  useEffect(() => useWindowStore.getState().fitAll(), [vp]);
  // On touch screens, holding a finger on the desktop shows the menu a right-click would.
  const longPress = useLongPress();

  return (
    <main
      className={wallpaper ? `s7-desktop s7-desktop--wallpaper${reducedMotion ? '' : ' s7-desktop--wallpaper-fade'}` : 's7-desktop'}
      style={{ backgroundImage: wallpaper ?? patternCss(pattern) }}
      aria-label="Desktop"
      onPointerDown={(e) => {
        if (e.target !== e.currentTarget) return;
        select(null);
        if (e.button === 0) longPress.down(e, (x, y) => openContextMenu(x, y, desktopContextItems()));
      }}
      onPointerMove={(e) => longPress.move(e)}
      onPointerUp={() => longPress.up()}
      onPointerCancel={() => longPress.up()}
      onContextMenu={(e) => {
        if (e.target !== e.currentTarget) return;
        e.preventDefault();
        if (!longPress.claimContextMenu()) return;
        openContextMenu(e.clientX, e.clientY, desktopContextItems());
      }}
    >
      {DESKTOP_ITEMS.map((item) => {
        const pos = clampIcon(positions[item.id] ?? defaultPosition(item.id, vp, iconSize), vp, iconSize);
        return (
          <DesktopIcon
            key={item.id}
            item={item}
            size={iconSize}
            x={pos.x}
            y={pos.y}
            selected={selectedIcon === item.id}
            onSelect={() => select(item.id)}
            onOpen={() => openItem(item)}
            onDrop={(x, y) => update({ iconPositions: { ...positions, [item.id]: snapPosition({ x, y }, vp, iconSize) } })}
            onContextMenu={(x, y) => openContextMenu(x, y, [{ label: 'Open', action: () => openItem(item) }])}
          />
        );
      })}
      <DesktopPets />
      {windows.filter((w) => w.desktop === currentDesktop).map((w) => (
        <Window key={w.id} win={w} active={w.id === activeId} />
      ))}
    </main>
  );
}
