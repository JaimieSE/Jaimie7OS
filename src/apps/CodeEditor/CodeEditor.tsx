import { memo, useEffect, useId, useRef, useState, type CSSProperties, type KeyboardEvent, type SyntheticEvent } from 'react';
import type { AppContext } from '../../core/applications/types';
import { useFsStore } from '../../core/filesystem/fsStore';
import { useWindowStore } from '../../core/windows/windowStore';
import { readText } from '../TextEditor/textEditor';
import { caretPosition, codeState, indentSelection, newlineWithIndent, type Replacement } from './codeEditor';
import { LANGUAGE_LABELS, type Language } from './languages';
import { splitAtLimit, splitLines, tokenize, type Token } from './tokenize';
import './codeEditor.css';

/** How long typing must pause before the text is highlighted again. */
export const HIGHLIGHT_DELAY_MS = 150;

interface Highlighted { text: string; language: Language; lines: string[]; tokens: Token[][] }

function highlightHead(text: string, language: Language): Highlighted {
  return { text, language, lines: text.split('\n'), tokens: splitLines(tokenize(text, language)) };
}

/** Highlights `text` after a pause in typing, so each keystroke stays cheap. */
function useHighlight(text: string, language: Language): Highlighted {
  const [done, setDone] = useState(() => highlightHead(text, language));
  useEffect(() => {
    if (done.text === text && done.language === language) return;
    const t = setTimeout(() => setDone(highlightHead(text, language)), HIGHLIGHT_DELAY_MS);
    return () => clearTimeout(t);
  }, [text, language, done]);
  return done;
}

/**
 * One line of the highlighted copy. Its number sits in the gutter. An empty line holds a space so
 * it keeps its height. Text is rendered by React as text nodes: nothing in it is ever parsed as HTML.
 */
const Line = memo(function Line({ n, text, tokens }: { n: number; text: string; tokens: Token[] | null }) {
  return (
    <span className="s7-code__line">
      <span className="s7-code__num">{n}</span>
      {tokens
        ? tokens.map((t, i) => (
            <span key={i} className={t.type === 'plain' ? undefined : `s7-code__tok--${t.type}`}>
              {t.text}
            </span>
          ))
        : text}
      {text === '' ? ' ' : null}
    </span>
  );
});

/** Lines of `text`, reusing the last highlighting for lines that haven't changed since (matched from the start and the end). */
function displayLines(lines: string[], done: Highlighted): (Token[] | null)[] {
  const offset = done.lines.length - lines.length;
  return lines.map((line, i) => {
    if (done.lines[i] === line) return done.tokens[i] ?? null;
    const j = i + offset;
    return j >= 0 && done.lines[j] === line ? (done.tokens[j] ?? null) : null;
  });
}

/** Replaces part of the textarea's value as typing would, so React's onChange sees it (as the Edit menu does). */
function apply(field: HTMLTextAreaElement, r: Replacement) {
  field.setRangeText(r.insert, r.from, r.to, r.select ? 'select' : 'end');
  field.dispatchEvent(new Event('input', { bubbles: true }));
}

const caretOf = (f: HTMLTextAreaElement) => (f.selectionDirection === 'backward' ? f.selectionStart : f.selectionEnd);

export function CodeEditor({ windowId, data, setData }: AppContext) {
  const { fileId, text, dirty, title, language, wrap } = codeState(data);
  const node = useFsStore((s) => (fileId === null ? undefined : s.tree[fileId]));
  const [problem, setProblem] = useState<string | null>(null);
  const [caret, setCaret] = useState(0);
  // After Escape, the next Tab moves focus out of the editor instead of indenting.
  const leaving = useRef(false);
  const hintId = useId();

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

  const value = text ?? '';
  const { head, rest } = splitAtLimit(value);
  const done = useHighlight(head ?? '', language);

  if (text === null) {
    return <p className="s7-code__message">{problem ?? 'Opening…'}</p>;
  }

  const lines = head === null ? [] : head.split('\n');
  const tokens = displayLines(lines, done);
  const { line, column } = caretPosition(value, caret);
  const track = (e: SyntheticEvent<HTMLTextAreaElement>) => setCaret(caretOf(e.currentTarget));

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Shift') return;
    const wasLeaving = leaving.current;
    leaving.current = e.key === 'Escape';
    if (e.altKey || e.ctrlKey || e.metaKey || e.nativeEvent.isComposing) return;
    const field = e.currentTarget;
    const { selectionStart: start, selectionEnd: end } = field;
    if (e.key === 'Tab' && !e.shiftKey && !wasLeaving) {
      e.preventDefault();
      apply(field, indentSelection(field.value, start, end));
    } else if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      apply(field, { from: start, to: end, insert: newlineWithIndent(field.value, start), select: false });
    }
  };

  return (
    <div className={`s7-code${wrap ? ' s7-code--wrap' : ''}`}>
      <div className="s7-code__scroll">
        <div className="s7-code__body" style={{ '--s7-code-gutter': `${String(lines.length).length + 2}ch` } as CSSProperties}>
          <pre className="s7-code__view" aria-hidden="true">
            {lines.map((l, i) => (
              <Line key={i} n={i + 1} text={l} tokens={tokens[i] ?? null} />
            ))}
            {rest !== null && (
              <span className="s7-code__line s7-code__rest">{rest === '' || rest.endsWith('\n') ? `${rest} ` : rest}</span>
            )}
          </pre>
          <textarea
            className="s7-code__input"
            aria-label={title}
            aria-describedby={hintId}
            value={value}
            wrap={wrap ? 'soft' : 'off'}
            spellCheck={false}
            autoCapitalize="off"
            autoComplete="off"
            autoCorrect="off"
            autoFocus
            onChange={(e) => {
              setData({ text: e.target.value, dirty: true });
              track(e);
            }}
            onKeyDown={onKeyDown}
            onSelect={track}
            onKeyUp={track}
            onMouseUp={track}
            onFocus={() => (leaving.current = false)}
          />
        </div>
      </div>
      <p className="s7-code__status">
        <span>{`Line ${line}, Column ${column}`}</span>
        <span>{LANGUAGE_LABELS[language]}</span>
        <span role="status">{dirty ? 'Unsaved changes' : ''}</span>
      </p>
      <p id={hintId} hidden>
        Tab indents. Shift-Tab moves to the previous control; Escape, then Tab, moves to the next.
      </p>
    </div>
  );
}
