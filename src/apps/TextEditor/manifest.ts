import type { AppManifest } from '../../core/applications/types';
import { TextEditor } from './TextEditor';

export const textEditorManifest: AppManifest = {
  id: 'text-editor',
  name: 'Text Editor',
  version: '0.1.0',
  icon: 'editor',
  description: 'Writes and edits plain text documents.',
  component: TextEditor,
  window: { width: 440, height: 320, minWidth: 240, minHeight: 160, resizable: true },
  fileTypes: ['txt'],
};
