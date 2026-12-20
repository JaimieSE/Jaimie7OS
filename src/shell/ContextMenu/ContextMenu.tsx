import { useEffect } from 'react';
import { MenuList } from '../../components/ui/MenuList';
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
  const top = Math.min(contextMenu.y, window.innerHeight - contextMenu.items.length * 20 - 8);
  return (
    <div className="s7-context-menu" style={{ left, top }}>
      <MenuList label="Context menu" items={contextMenu.items} onClose={closeContextMenu} />
    </div>
  );
}
