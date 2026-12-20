import { useEffect, useState } from 'react';
import type { AppContext } from '../../core/applications/types';
import { useFsStore } from '../../core/filesystem/fsStore';
import { useWindowStore } from '../../core/windows/windowStore';
import { editorState, readText } from './textEditor';
import './textEditor.css';

export function TextEditor({ windowId, data, setData }: AppContext) {
  const { fileId, text, dirty, title } = editorState(data);
  const node = useFsStore((s) => (fileId === null ? undefined : s.tree[fileId]));
  const [problem, setProblem] = useState<string | null>(null);

  // The title follows the file's name, so a rename in Finder shows here too.
  const name = node?.kind === 'file' ? node.name : null;
  useEffect(() => {
    if (name !== null && data.title !== name) setData({ title: name });
  }, [name, data.title, setData]);

  // Read the file once, when the window opens. Later edits live in the window's data until Save.
  useEffect(() => {
    if (fileId === null || text !== null) return;
    let cancelled = false;
    void readText(fileId).then((r) => {
      if (cancelled) return;
      if (r.ok) useWindowStore.getState().setData(windowId, { text: r.text, dirty: false });
      else setProblem(r.message);
    });
    return () => {
      cancelled = true;
    };
  }, [windowId, fileId, text]);

  if (text === null) {
    return <p className="s7-editor__message">{problem ?? 'Opening…'}</p>;
  }
  return (
    <div className="s7-editor">
      <textarea
        className="s7-editor__text"
        aria-label={title}
        value={text}
        spellCheck={false}
        autoFocus
        onChange={(e) => setData({ text: e.target.value, dirty: true })}
      />
      <p className="s7-editor__status" role="status">{dirty ? 'Unsaved changes' : ''}</p>
    </div>
  );
}
