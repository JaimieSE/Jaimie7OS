import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import type { AppContext } from '../../core/applications/types';
import { useFsStore } from '../../core/filesystem/fsStore';
import { pathOf } from '../../core/filesystem/resolve';
import { ROOT, type Tree } from '../../core/filesystem/tree';
import { appendLog, MAX_INPUT, pushHistory, runCommand } from './commands';
import './terminal.css';

interface Line { key: number; text: string }

/** The window's current folder: `data.cwd` if it is a folder outside the Trash, else Seven HD. */
export function cwdOf(tree: Tree, data: AppContext['data']): string {
  const id = data.cwd;
  return typeof id === 'string' && tree[id]?.kind === 'folder' && pathOf(tree, id) !== null ? id : ROOT;
}

const GREETING = 'SEVEN OS Terminal. Type help for a list of commands.';

export function Terminal({ data, setData }: AppContext) {
  const tree = useFsStore((s) => s.tree);
  const cwd = cwdOf(tree, data);
  const prompt = `${pathOf(tree, cwd) ?? '/'} >`;

  const nextKey = useRef(1);
  const [log, setLog] = useState<Line[]>([{ key: 0, text: GREETING }]);
  const [input, setInput] = useState('');
  const [history, setHistory] = useState<string[]>([]);
  /** Position while stepping through history; history.length means the line being typed. */
  const [cursor, setCursor] = useState(0);
  const draft = useRef('');
  const busy = useRef(false);
  const logRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const el = logRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [log]);

  const lines = (texts: string[]) => texts.map((text) => ({ key: nextKey.current++, text }));

  async function submit() {
    if (busy.current) return;
    busy.current = true;
    const command = input;
    const echoed = lines([`${prompt} ${command}`]);
    setInput('');
    const nextHistory = pushHistory(history, command);
    setHistory(nextHistory);
    setCursor(nextHistory.length);
    draft.current = '';
    try {
      const fs = useFsStore.getState();
      const result = await runCommand(command, {
        tree: fs.tree,
        cwd,
        fs: { createFolder: fs.createFolder, rename: fs.rename, move: fs.move, trash: fs.trash, readFile: fs.readFile },
      });
      if (result.clear) setLog([]);
      else setLog((l) => appendLog(l, [...echoed, ...lines(result.lines)]));
      if (result.cwd !== undefined && result.cwd !== cwd) setData({ cwd: result.cwd });
    } finally {
      busy.current = false;
    }
  }

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Enter') {
      e.preventDefault();
      void submit();
    } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault();
      const next = Math.min(history.length, Math.max(0, cursor + (e.key === 'ArrowUp' ? -1 : 1)));
      if (next === cursor) return;
      if (cursor === history.length) draft.current = input;
      setCursor(next);
      setInput(next === history.length ? draft.current : (history[next] ?? ''));
    }
  }

  return (
    <div className="s7-terminal">
      <div
        ref={logRef}
        className="s7-terminal__log"
        role="log"
        aria-live="polite"
        aria-label="Terminal output"
        onMouseUp={() => {
          // Keep typing in the command line, unless the user is selecting text to copy.
          if (!window.getSelection()?.toString()) inputRef.current?.focus();
        }}
      >
        {log.map((l) => (
          <div key={l.key} className="s7-terminal__line">
            {l.text}
          </div>
        ))}
      </div>
      <div className="s7-terminal__prompt">
        <span aria-hidden="true">{prompt}</span>
        <input
          ref={inputRef}
          className="s7-terminal__input"
          aria-label="Command"
          type="text"
          value={input}
          maxLength={MAX_INPUT}
          autoComplete="off"
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          autoFocus
          onChange={(e) => {
            setInput(e.target.value);
            setCursor(history.length);
          }}
          onKeyDown={onKeyDown}
        />
      </div>
    </div>
  );
}
