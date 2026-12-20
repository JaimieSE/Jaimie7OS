import { useEffect } from 'react';
import { useSettingsStore } from '../../core/settings/settingsStore';
import { selectActiveWindow, useWindowStore } from '../../core/windows/windowStore';
import { useViewport } from '../../hooks/useViewport';
import { patternCss } from '../../themes/system7-classic/patterns';
import { desktopContextItems, openItem } from '../actions';
import { Window } from '../Window/Window';
import { clampIcon, defaultPosition, DESKTOP_ITEMS, snapPosition } from './desktopItems';
import { DesktopIcon } from './DesktopIcon';
import { useDesktopStore } from './desktopStore';

export function Desktop() {
  const vp = useViewport();
  const pattern = useSettingsStore((s) => s.settings.desktopPattern);
  const positions = useSettingsStore((s) => s.settings.iconPositions);
  const iconSize = useSettingsStore((s) => s.settings.iconSize);
  const update = useSettingsStore((s) => s.update);
  const windows = useWindowStore((s) => s.windows);
  const currentDesktop = useWindowStore((s) => s.currentDesktop);
  const activeId = useWindowStore((s) => selectActiveWindow(s)?.id);
  const { selectedIcon, select, openContextMenu } = useDesktopStore();

  useEffect(() => useWindowStore.getState().fitAll(), [vp]);

  return (
    <main
      className="s7-desktop"
      style={{ backgroundImage: patternCss(pattern) }}
      aria-label="Desktop"
      onPointerDown={(e) => e.target === e.currentTarget && select(null)}
      onContextMenu={(e) => {
        if (e.target !== e.currentTarget) return;
        e.preventDefault();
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
      {windows.filter((w) => w.desktop === currentDesktop).map((w) => (
        <Window key={w.id} win={w} active={w.id === activeId} />
      ))}
    </main>
  );
}
