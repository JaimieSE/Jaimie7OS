import { useEffect } from 'react';
import { MenuList } from '../../components/ui/MenuList';
import { MENU_BAR_HEIGHT } from '../../core/windows/geometry';
import { useDesktopStore } from '../Desktop/desktopStore';

export function ContextMenu() {
  const { contextMenu, closeContextMenu } = useDesktopStore();

  useEffect(() => {
    if (!contextMenu) return;
    const outside = (e: PointerEvent) => !(e.target as HTMLElement).closest('.s7-context-menu') && closeContextMenu();
    window.addEventListener('pointerdown', outside, true);
    return () => window.removeEventListener('pointerdown', outside, true);
  }, [contextMenu, closeContextMenu]);

  if (!contextMenu) return null;
  // Keep the menu on screen near the right and bottom edges.
  const left = Math.min(contextMenu.x, window.innerWidth - 200);
  // A long menu on a short screen starts just below the menu bar rather than off the top.
  // Rows are taller on touch screens (touch.css).
  const row = typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches ? 36 : 20;
  const top = Math.max(MENU_BAR_HEIGHT, Math.min(contextMenu.y, window.innerHeight - contextMenu.items.length * row - 8));
  return (
    <div className="s7-context-menu" style={{ left, top }}>
      <MenuList label="Context menu" items={contextMenu.items} onClose={closeContextMenu} />
    </div>
  );
}
