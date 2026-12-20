import type { AppManifest } from '../../core/applications/types';
import { useWindowStore } from '../../core/windows/windowStore';
import { TextEditor } from './TextEditor';
import { confirmRevert, editorState, saveDocument } from './textEditor';

export const textEditorManifest: AppManifest = {
  id: 'text-editor',
  name: 'Text Editor',
  version: '0.1.0',
  icon: 'editor',
  description: 'Writes and edits plain text documents.',
  component: TextEditor,
  window: { width: 440, height: 320, minWidth: 240, minHeight: 160, resizable: true },
  fileTypes: ['txt'],
  title: (data) => editorState(data).title,
  hasUnsavedChanges: (data) => data.dirty === true,
  menus: ({ windowId, data }) => {
    const { fileId, dirty } = editorState(data);
    return {
      File: [
        { label: 'New Text Document', action: () => useWindowStore.getState().open('text-editor') },
        { label: 'Save', shortcut: '⌥S', disabled: !dirty, action: () => void saveDocument(windowId) },
        { label: 'Revert to Saved…', disabled: !dirty || fileId === null, action: () => confirmRevert(windowId) },
      ],
    };
  },
};
