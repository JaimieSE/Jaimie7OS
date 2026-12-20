import { useEffect, useRef, useState } from 'react';
import type { AppContext } from '../../core/applications/types';
import { FORMAT_LABELS, formatSize } from '../../core/filesystem/content';
import { useFsStore } from '../../core/filesystem/fsStore';
import { useWindowStore } from '../../core/windows/windowStore';
import { Button, Checkbox } from '../../components/ui/controls';
import { Icon } from '../../components/ui/icons';
import { showAlert } from '../../shell/Dialogs/alertStore';
import { openItem } from '../Finder/finderActions';
import { MAX_QUERY, MAX_RESULTS, MAX_SCAN_BYTES, normalizeQuery, searchTree, type SearchMatch, type SearchResult } from './search';
import './find.css';

/** Wait this long after the last key press before searching. */
export const DEBOUNCE_MS = 250;

/** Reads Find's window data, which is untrusted. */
export function findState(data: AppContext['data']) {
  return {
    query: typeof data.query === 'string' ? data.query.slice(0, MAX_QUERY) : '',
    includeTrash: data.includeTrash === true,
  };
}

type Search = { status: 'idle' } | { status: 'searching' } | { status: 'done'; result: SearchResult };

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

function statusText(search: Search): string {
  if (search.status === 'idle') return 'Type part of a name, or a word in a text document.';
  if (search.status === 'searching') return 'Searching…';
  const { matches, tooManyResults, tooManyBytes } = search.result;
  const parts = [matches.length === 0 ? 'No items found.' : `${plural(matches.length, 'item', 'items')} found.`];
  if (tooManyResults) parts.push(`Only the first ${MAX_RESULTS} are shown.`);
  if (tooManyBytes) parts.push(`Some documents weren't searched because only ${formatSize(MAX_SCAN_BYTES)} of text is read.`);
  return parts.join(' ');
}

const kindOf = (m: SearchMatch) => (m.kind === 'folder' ? 'folder' : FORMAT_LABELS[m.format ?? 'binary']);

/** Finds the live item for a result, or tells the user it has gone. */
function liveNode(m: SearchMatch) {
  const node = useFsStore.getState().tree[m.id];
  if (!node) showAlert({ message: `"${m.name}" can't be found.`, detail: 'It may have been moved to the Trash and emptied.', buttons: [{ label: 'OK', isDefault: true }] });
  return node;
}

export function openResult(m: SearchMatch) {
  const node = liveNode(m);
  if (node) openItem(node, 'icon');
}

export function showInFinder(m: SearchMatch) {
  const node = liveNode(m);
  if (node?.parentId) useWindowStore.getState().open('finder', { folderId: node.parentId, selected: node.id });
}

export function Find({ windowId, data, setData }: AppContext) {
  const { query, includeTrash } = findState(data);
  const tree = useFsStore((s) => s.tree);
  const revisions = useFsStore((s) => s.revisions);
  const [search, setSearch] = useState<Search>({ status: 'idle' });
  const [activeId, setActiveId] = useState<string | null>(null);
  const listRef = useRef<HTMLUListElement>(null);

  // Each new query, option or change on disk cancels the search in progress and starts again after a pause.
  useEffect(() => {
    const q = normalizeQuery(query);
    if (q === '') return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      setSearch({ status: 'searching' });
      void searchTree(tree, q, (id) => useFsStore.getState().readFile(id), { includeTrash, signal: controller.signal }).then((result) => {
        if (!result.cancelled && !controller.signal.aborted) setSearch({ status: 'done', result });
      });
    }, DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, includeTrash, tree, revisions]);

  const shown: Search = normalizeQuery(query) === '' ? { status: 'idle' } : search;
  const matches = shown.status === 'done' ? shown.result.matches : [];
  const active = matches.find((m) => m.id === activeId) ?? matches[0];
  const optionId = (m: SearchMatch) => `${windowId}-result-${m.id}`;

  useEffect(() => {
    if (active) document.getElementById(optionId(active))?.scrollIntoView?.({ block: 'nearest' });
  });

  const onListKey = (e: React.KeyboardEvent) => {
    if (!active) return;
    const i = matches.indexOf(active);
    const to = (j: number) => {
      e.preventDefault();
      const next = matches[Math.max(0, Math.min(matches.length - 1, j))];
      if (next) setActiveId(next.id);
    };
    if (e.key === 'ArrowDown') to(i + 1);
    else if (e.key === 'ArrowUp') to(i - 1);
    else if (e.key === 'Home') to(0);
    else if (e.key === 'End') to(matches.length - 1);
    else if (e.key === 'Enter') {
      e.preventDefault();
      openResult(active);
    }
  };

  return (
    <div className="s7-find">
      <div className="s7-find__bar">
        <label className="s7-find__label">
          Find:
          <input
            type="search"
            className="s7-find__input"
            aria-label="Find"
            value={query}
            maxLength={MAX_QUERY}
            autoFocus
            onChange={(e) => setData({ query: e.target.value })}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown' && matches.length) {
                e.preventDefault();
                listRef.current?.focus();
              } else if (e.key === 'Enter' && active) {
                e.preventDefault();
                openResult(active);
              }
            }}
          />
        </label>
        <Checkbox label="Include the Trash" checked={includeTrash} onChange={(e) => setData({ includeTrash: e.target.checked })} />
      </div>
      <p className="s7-find__status" role="status">{statusText(shown)}</p>
      <ul
        ref={listRef}
        className="s7-find__results"
        role="listbox"
        aria-label="Results"
        tabIndex={0}
        aria-activedescendant={active ? optionId(active) : undefined}
        onKeyDown={onListKey}
      >
        {matches.map((m) => (
          <li
            key={m.id}
            id={optionId(m)}
            role="option"
            aria-selected={m === active}
            className="s7-find__result"
            onClick={() => setActiveId(m.id)}
            onDoubleClick={() => openResult(m)}
          >
            <Icon name={m.kind === 'folder' ? 'folder' : 'document'} size={16} />
            <span className="s7-find__text">
              <span className="s7-find__name">{m.name}</span>
              <span className="s7-find__meta">{kindOf(m)} · {m.path}</span>
              {m.snippet && (
                <span className="s7-find__snippet">
                  {m.snippet.before}
                  <b>{m.snippet.match}</b>
                  {m.snippet.after}
                </span>
              )}
            </span>
          </li>
        ))}
      </ul>
      <div className="s7-find__actions">
        <Button disabled={!active} onClick={() => active && showInFinder(active)}>Show in Finder</Button>
        <Button isDefault disabled={!active} onClick={() => active && openResult(active)}>Open</Button>
      </div>
    </div>
  );
}
