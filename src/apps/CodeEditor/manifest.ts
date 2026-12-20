import type { AppManifest, MenuItem } from '../../core/applications/types';
import { useWindowStore } from '../../core/windows/windowStore';
import { confirmRevert } from '../TextEditor/textEditor';
import { CodeEditor } from './CodeEditor';
import { codeState, exportCode, saveCode } from './codeEditor';
import { CODE_FILE_TYPES, LANGUAGE_LABELS, LANGUAGES } from './languages';

export const codeEditorManifest: AppManifest = {
  id: 'code-editor',
  name: 'Code Editor',
  version: '0.1.0',
  icon: 'code',
  description: 'Edits code with syntax highlighting. Code is never run.',
  component: CodeEditor,
  window: { width: 520, height: 360, minWidth: 260, minHeight: 160, resizable: true },
  fileTypes: CODE_FILE_TYPES,
  title: (data) => codeState(data).title,
  hasUnsavedChanges: (data) => data.dirty === true,
  menus: ({ windowId, data, setData }) => {
    const { fileId, text, dirty, language, wrap } = codeState(data);
    const languages: MenuItem[] = LANGUAGES.map((l) => ({ label: LANGUAGE_LABELS[l], checked: l === language, action: () => setData({ language: l }) }));
    return {
      File: [
        { label: 'New Code Document', action: () => useWindowStore.getState().open('code-editor') },
        { label: 'Save', shortcut: '⌥S', disabled: !dirty, action: () => void saveCode(windowId) },
        { label: 'Revert to Saved…', disabled: !dirty || fileId === null, action: () => confirmRevert(windowId) },
        { label: 'Export…', shortcut: '⌥E', disabled: text === null, action: () => exportCode(windowId) },
      ],
      View: [...languages, 'separator', { label: 'Wrap Lines', checked: wrap, action: () => setData({ wrap: !wrap }) }],
    };
  },
};
