import type { DragEvent } from 'react';
import { useFsStore } from '../core/filesystem/fsStore';
import { attempt } from './Dialogs/alertStore';

/** The drag data type for SEVEN OS items, so drops from outside the browser are ignored. */
export const ITEM_DRAG_TYPE = 'application/x-seven-os-item';

export function dragItemProps(id: string) {
  return {
    draggable: true,
    onDragStart: (e: DragEvent) => {
      e.dataTransfer.setData(ITEM_DRAG_TYPE, id);
      e.dataTransfer.effectAllowed = 'move';
    },
  };
}

/** Makes an element a drop target that moves dragged items into a folder (the Trash included). */
export function dropIntoProps(folderId: string) {
  return {
    onDragOver: (e: DragEvent) => {
      if (!e.dataTransfer.types.includes(ITEM_DRAG_TYPE)) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
    },
    onDrop: (e: DragEvent) => {
      const id = e.dataTransfer.getData(ITEM_DRAG_TYPE);
      if (!id) return;
      e.preventDefault();
      e.stopPropagation();
      if (id !== folderId) void attempt(() => useFsStore.getState().move(id, folderId));
    },
  };
}
