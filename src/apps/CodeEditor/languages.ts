/**
 * Languages the Code Editor knows. A language is only a hint for highlighting:
 * the editor never runs, renders or interprets the text.
 */
export const LANGUAGES = ['javascript', 'typescript', 'json', 'css', 'html', 'xml', 'python', 'markdown', 'shell', 'yaml', 'plain'] as const;
export type Language = (typeof LANGUAGES)[number];

export const LANGUAGE_LABELS: Record<Language, string> = {
  javascript: 'JavaScript', typescript: 'TypeScript', json: 'JSON', css: 'CSS', html: 'HTML', xml: 'XML',
  python: 'Python', markdown: 'Markdown', shell: 'Shell Script', yaml: 'YAML', plain: 'Plain Text',
};

/** The extension a new document gets when it is first saved in this language. */
export const NEW_EXTENSION: Record<Language, string> = {
  javascript: 'js', typescript: 'ts', json: 'json', css: 'css', html: 'html', xml: 'xml',
  python: 'py', markdown: 'md', shell: 'sh', yaml: 'yml', plain: 'txt',
};

const BY_EXTENSION: Readonly<Record<string, Language>> = {
  js: 'javascript', mjs: 'javascript', cjs: 'javascript', jsx: 'javascript',
  ts: 'typescript', tsx: 'typescript', json: 'json', css: 'css',
  html: 'html', htm: 'html', xml: 'xml', svg: 'xml',
  py: 'python', md: 'markdown', sh: 'shell', yml: 'yaml', yaml: 'yaml',
};

/** Extensions the Code Editor opens from Finder. `txt` stays with Text Editor. */
export const CODE_FILE_TYPES = Object.keys(BY_EXTENSION);

export const isLanguage = (v: unknown): v is Language => typeof v === 'string' && (LANGUAGES as readonly string[]).includes(v);

/** Works out the language from a file name's extension, ignoring case. Unknown extensions are plain text. */
export function languageForName(name: string): Language {
  const dot = name.lastIndexOf('.');
  if (dot <= 0) return 'plain';
  const ext = name.slice(dot + 1).toLowerCase();
  return Object.hasOwn(BY_EXTENSION, ext) ? BY_EXTENSION[ext]! : 'plain';
}
