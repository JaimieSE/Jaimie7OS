import type { MenuItem } from '../../core/applications/types';
import { DESKTOPS, nextDesktop } from '../../core/windows/desktops';
import { useWindowStore, type WindowState } from '../../core/windows/windowStore';

/** Special menu items for the active window: snap it to half the screen or send it to another desktop. */
export function windowArrangeItems(active: WindowState | undefined): MenuItem[] {
  const store = useWindowStore.getState();
  const canSnap = !!active?.resizable;
  const next = nextDesktop(store.currentDesktop);
  return [
    { label: 'Snap Window Left', disabled: !canSnap, action: () => active && useWindowStore.getState().snap(active.id, 'left') },
    { label: 'Snap Window Right', disabled: !canSnap, action: () => active && useWindowStore.getState().snap(active.id, 'right') },
    { label: `Move Window to Desktop ${next}`, disabled: !active, action: () => active && useWindowStore.getState().moveToDesktop(active.id, next) },
  ];
}

/** One checked item per desktop; choosing one shows it. */
export function desktopItems(): MenuItem[] {
  const current = useWindowStore.getState().currentDesktop;
  return DESKTOPS.map((n) => ({
    label: `Desktop ${n}`,
    checked: n === current,
    action: () => useWindowStore.getState().switchDesktop(n),
  }));
}
