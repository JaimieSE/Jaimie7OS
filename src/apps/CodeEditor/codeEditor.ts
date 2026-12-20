import type { WindowData } from '../../core/applications/types';
import { downloadBytes } from '../../core/filesystem/hostFiles';
import { useWindowStore } from '../../core/windows/windowStore';
import { editorState, saveDocument, type EditorState } from '../TextEditor/textEditor';
import { isLanguage, languageForName, NEW_EXTENSION, type Language } from './languages';

/**
 * Code Editor state and pure editing helpers. Reading, saving and Revert to Saved are shared with
 * Text Editor (`../TextEditor/textEditor.ts`); this adds the language and line wrapping.
 */

/** A new document is JavaScript until View > Language says otherwise; it is saved as untitled.<extension>. */
export const DEFAULT_LANGUAGE: Language = 'javascript';

export interface CodeState extends EditorState {
  /** The language used for highlighting: the View > Language choice, else worked out from the file name. */
  language: Language;
  wrap: boolean;
}

/** Reads a Code Editor window's data, which is untrusted. Anything unexpected falls back to defaults. */
export function codeState(data: WindowData): CodeState {
  const base = editorState(data);
  const language = isLanguage(data.language) ? data.language : base.fileId === null ? DEFAULT_LANGUAGE : languageForName(base.title);
  return { ...base, language, wrap: data.wrap === true };
}

/** The name a document is saved or exported under when it has no file yet. */
export const newFileName = (language: Language) => `untitled.${NEW_EXTENSION[language]}`;

const findData = (windowId: string) => useWindowStore.getState().windows.find((w) => w.id === windowId)?.data;

/** File > Save. A new document goes into Documents, named for its language. */
export function saveCode(windowId: string): Promise<void> {
  const data = findData(windowId);
  if (!data) return Promise.resolve();
  return saveDocument(windowId, newFileName(codeState(data).language));
}

/**
 * File > Export…: downloads the text in the window, as shown (including unsaved changes), through the
 * same path as Finder's Export (application/octet-stream, so the browser never renders it).
 */
export function exportCode(windowId: string) {
  const data = findData(windowId);
  if (!data) return;
  const { fileId, text, title, language } = codeState(data);
  if (text === null) return;
  downloadBytes(fileId === null ? newFileName(language) : title, text);
}

/* Pure editing helpers. Positions are UTF-16 offsets, as in textarea selections. */

export const INDENT = '  ';

const lineStartOf = (text: string, pos: number) => text.lastIndexOf('\n', pos - 1) + 1;

/** The 1-based line and column of `pos`. Columns count characters, so an emoji is one column. */
export function caretPosition(text: string, pos: number): { line: number; column: number } {
  const at = Math.max(0, Math.min(Number.isFinite(pos) ? Math.floor(pos) : 0, text.length));
  let line = 1;
  for (let i = text.indexOf('\n'); i !== -1 && i < at; i = text.indexOf('\n', i + 1)) line++;
  const column = [...text.slice(lineStartOf(text, at), at)].length + 1;
  return { line, column };
}

/** What Enter inserts at `pos`: a line break plus the current line's leading spaces and tabs, up to `pos`. */
export function newlineWithIndent(text: string, pos: number): string {
  const start = lineStartOf(text, pos);
  const indent = /^[ \t]*/.exec(text.slice(start, pos))?.[0] ?? '';
  return `\n${indent}`;
}

export interface Replacement { from: number; to: number; insert: string; select: boolean }

/**
 * What Tab does: inserts two spaces, or, if the selection spans lines, indents each of those lines
 * by two spaces and keeps them selected.
 */
export function indentSelection(text: string, start: number, end: number): Replacement {
  if (!text.slice(start, end).includes('\n')) return { from: start, to: end, insert: INDENT, select: false };
  const from = lineStartOf(text, start);
  // A selection ending just after a line break doesn't include the next line.
  const to = text[end - 1] === '\n' ? end - 1 : end;
  return { from, to, insert: text.slice(from, to).replace(/^/gm, INDENT), select: true };
}
