import type { Language } from './languages';

/**
 * Pure tokenizers for syntax highlighting. Each one splits text into tokens whose texts,
 * joined, give back the input exactly. They only label text: nothing is run or rendered.
 * Every pattern is linear (no nested quantifiers), so hostile input can't make them slow.
 */

export type TokenType = 'plain' | 'keyword' | 'comment' | 'string' | 'number' | 'tag' | 'attr' | 'variable' | 'heading' | 'emphasis';
export interface Token { type: TokenType; text: string }

/** Highlighting covers at most this many characters (about 200 KB); the rest is shown as plain text. */
export const HIGHLIGHT_LIMIT = 200_000;

class Scanner {
  pos = 0;
  readonly tokens: Token[] = [];
  constructor(readonly text: string) {}
  get done() { return this.pos >= this.text.length; }
  peek(offset = 0) { return this.text[this.pos + offset] ?? ''; }
  /** Characters before the current position on its line, up to `n`. */
  before(n = 1) { return this.text.slice(Math.max(0, this.pos - n), this.pos); }
  atLineStart() { return this.pos === 0 || this.text[this.pos - 1] === '\n'; }
  push(type: TokenType, text: string) {
    if (text === '') return;
    this.pos += text.length;
    const last = this.tokens.at(-1);
    if (last && last.type === type) last.text += text;
    else this.tokens.push({ type, text });
  }
  /** Matches a sticky regex at the current position without consuming. */
  look(re: RegExp, at = this.pos): string | null {
    re.lastIndex = at;
    const m = re.exec(this.text);
    return m && m[0] !== '' ? m[0] : null;
  }
  /** Consumes a match of `re`. A function type is given the match and the position just after it. */
  eat(re: RegExp, type: TokenType | ((text: string, end: number) => TokenType)): boolean {
    const m = this.look(re);
    if (m === null) return false;
    this.push(typeof type === 'function' ? type(m, this.pos + m.length) : type, m);
    return true;
  }
  /** Consumes one character (both halves of a surrogate pair) as plain text. */
  char() {
    const code = this.text.charCodeAt(this.pos);
    this.push('plain', this.text.slice(this.pos, this.pos + (code >= 0xd800 && code <= 0xdbff ? 2 : 1)));
  }
}

const words = (s: string) => new Set(s.split(' '));
const word = (keywords: Set<string>) => (w: string): TokenType => (keywords.has(w) ? 'keyword' : 'plain');

const SPACE = /[ \t\r\n]+/y;
const NUMBER = /(?:0[xXbBoO][0-9a-fA-F_]+|\d[\d_]*(?:\.\d+)?(?:[eE][+-]?\d+)?|\.\d+(?:[eE][+-]?\d+)?)n?/y;
// A string ends at its closing quote or, unterminated, at the end of the line (a trailing backslash is kept in it).
const DQ_LINE = /"(?:[^"\\\n]|\\[^])*\\?"?/y;
const SQ_LINE = /'(?:[^'\\\n]|\\[^])*\\?'?/y;

/* JavaScript, TypeScript and JSON */

const JS_KEYWORDS = words(
  'abstract as async await break case catch class const continue debugger declare default delete do else enum export extends false finally for from function get if implements import in instanceof interface keyof let new null of private protected public readonly return satisfies set static super switch this throw true try type typeof undefined var void while with yield',
);
const JSON_KEYWORDS = words('true false null');

function tokenizeJs(text: string, keywords: Set<string>): Token[] {
  const s = new Scanner(text);
  const ident = word(keywords);
  while (!s.done) {
    if (
      s.eat(SPACE, 'plain') ||
      s.eat(/\/\/[^\n]*/y, 'comment') ||
      s.eat(/\/\*[^]*?(?:\*\/|$)/y, 'comment') ||
      s.eat(/`(?:[^`\\]|\\[^])*`?/y, 'string') ||
      s.eat(DQ_LINE, 'string') ||
      s.eat(SQ_LINE, 'string') ||
      s.eat(/[A-Za-z_$][\w$]*/y, ident) ||
      s.eat(NUMBER, 'number') ||
      s.eat(/[^\w\s$"'`/.]+/y, 'plain')
    )
      continue;
    s.char();
  }
  return s.tokens;
}

/* CSS */

/** At-rules whose blocks hold declarations; other at-rule blocks (such as @media) hold rules. */
const DECLARATION_AT_RULES = words('@font-face @page @property @counter-style @font-palette-values @viewport');

function tokenizeCss(text: string): Token[] {
  const s = new Scanner(text);
  // For each open block: true if it holds declarations (property: value), false if it holds rules.
  const blocks: boolean[] = [];
  let atRule: string | null = null;
  while (!s.done) {
    const c = s.peek();
    if (c === '{') {
      blocks.push(atRule === null || DECLARATION_AT_RULES.has(atRule));
      atRule = null;
    } else if (c === '}') {
      blocks.pop();
      atRule = null;
    } else if (c === ';') atRule = null;
    const inDeclarations = blocks.at(-1) === true;
    const at = s.look(/@[\w-]+/y);
    if (at !== null) {
      atRule = at.toLowerCase();
      s.push('keyword', at);
      continue;
    }
    if (
      s.eat(SPACE, 'plain') ||
      s.eat(/\/\*[^]*?(?:\*\/|$)/y, 'comment') ||
      s.eat(DQ_LINE, 'string') ||
      s.eat(SQ_LINE, 'string') ||
      s.eat(/#[\w-]+/y, inDeclarations ? 'number' : 'plain') ||
      s.eat(/-?(?:\d+(?:\.\d+)?|\.\d+)(?:[a-zA-Z]+|%)?/y, 'number') ||
      s.eat(/!important\b/y, 'keyword') ||
      // In a declaration block, a name followed by a colon is a property.
      s.eat(/-?[A-Za-z_][\w-]*/y, (_, end) => (inDeclarations && s.look(/[ \t]*:/y, end) !== null ? 'attr' : 'plain'))
    )
      continue;
    s.char();
  }
  return s.tokens;
}

/* HTML, XML and SVG */

function tokenizeMarkup(text: string, html: boolean): Token[] {
  const s = new Scanner(text);
  while (!s.done) {
    if (s.eat(/<!--[^]*?(?:-->|$)/y, 'comment') || s.eat(/<!\[CDATA\[[^]*?(?:\]\]>|$)/y, 'string') || s.eat(/<[!?][^>]*>?/y, 'keyword')) continue;
    const open = s.look(/<\/?[A-Za-z][\w:.-]*/y);
    if (open !== null) {
      const closing = open[1] === '/';
      const name = open.slice(closing ? 2 : 1);
      s.push('plain', closing ? '</' : '<');
      s.push('tag', name);
      // Attributes, up to the end of the tag.
      while (!s.done && s.peek() !== '>') {
        if (
          s.eat(SPACE, 'plain') ||
          s.eat(/"[^"]*"?/y, 'string') ||
          s.eat(/'[^']*'?/y, 'string') ||
          s.eat(/=[ \t]*[^\s"'=<>`]+/y, 'string') ||
          s.eat(/[^\s"'>/=]+/y, 'attr')
        )
          continue;
        s.char();
      }
      if (s.peek() === '>') s.push('plain', '>');
      // In HTML, <script> and <style> hold raw text, highlighted as JavaScript and CSS (never run).
      const raw = name.toLowerCase();
      if (html && !closing && (raw === 'script' || raw === 'style')) {
        const closeTag = raw === 'script' ? /<\/script/gi : /<\/style/gi;
        closeTag.lastIndex = s.pos;
        const end = closeTag.exec(text)?.index ?? -1;
        const body = text.slice(s.pos, end < 0 ? text.length : end);
        for (const t of raw === 'script' ? tokenizeJs(body, JS_KEYWORDS) : tokenizeCss(body)) s.push(t.type, t.text);
      }
      continue;
    }
    if (s.eat(/&#?[\w]+;?/y, 'variable') || s.eat(/[^<&]+/y, 'plain')) continue;
    s.char();
  }
  return s.tokens;
}

/* Python */

const PY_KEYWORDS = words(
  'False None True and as assert async await break case class continue def del elif else except finally for from global if import in is lambda match nonlocal not or pass raise return self try while with yield',
);

function tokenizePython(text: string): Token[] {
  const s = new Scanner(text);
  const ident = word(PY_KEYWORDS);
  while (!s.done) {
    if (
      s.eat(SPACE, 'plain') ||
      s.eat(/#[^\n]*/y, 'comment') ||
      s.eat(/[rRbBuUfF]{0,2}(?:"""[^]*?(?:"""|$)|'''[^]*?(?:'''|$)|"(?:[^"\\\n]|\\[^])*"?|'(?:[^'\\\n]|\\[^])*'?)/y, 'string') ||
      s.eat(/@[A-Za-z_][\w.]*/y, 'variable') ||
      s.eat(/[A-Za-z_]\w*/y, ident) ||
      s.eat(NUMBER, 'number') ||
      s.eat(/[^\w\s"'#@.]+/y, 'plain')
    )
      continue;
    s.char();
  }
  return s.tokens;
}

/* Shell */

const SH_KEYWORDS = words('if then else elif fi for while until do done case esac function in select return export local readonly unset break continue exit');

function tokenizeShell(text: string): Token[] {
  const s = new Scanner(text);
  const ident = word(SH_KEYWORDS);
  while (!s.done) {
    // A # starts a comment only at the start of a word.
    const wordStart = s.pos === 0 || /[\s;|&()]/.test(s.before());
    if (wordStart && s.eat(/#[^\n]*/y, 'comment')) continue;
    if (
      s.eat(SPACE, 'plain') ||
      s.eat(/'[^']*'?/y, 'string') ||
      s.eat(/"(?:[^"\\]|\\[^])*"?/y, 'string') ||
      s.eat(/\$(?:\{[^}\n]*\}?|[A-Za-z_]\w*|[0-9@*#?$!-])/y, 'variable') ||
      s.eat(/[A-Za-z_][\w-]*/y, ident) ||
      s.eat(/\\[^]/y, 'plain') ||
      s.eat(/[^\s'"$#A-Za-z_\\]+/y, 'plain')
    )
      continue;
    s.char();
  }
  return s.tokens;
}

/* YAML */

const YAML_WORDS = words('true false null yes no on off True False Null TRUE FALSE NULL ~');

function tokenizeYaml(text: string): Token[] {
  const s = new Scanner(text);
  let lineStart = -1;
  while (!s.done) {
    if (s.atLineStart() && lineStart !== s.pos) {
      lineStart = s.pos;
      if (s.eat(/(?:---|\.\.\.)(?=[ \t]|\n|$)/y, 'keyword')) continue;
      s.eat(/[ \t]+/y, 'plain');
      while (s.eat(/-(?=[ \t])/y, 'keyword')) s.eat(/[ \t]+/y, 'plain');
      // A key: text up to ": " or ":" at the end of the line.
      if (s.eat(/[^\s#'"{}[\],&*!|>%@`:-][^:\n#]*?(?=:(?:[ \t]|\n|$))/y, 'attr') || s.eat(/-[^\s:#][^:\n#]*?(?=:(?:[ \t]|\n|$))/y, 'attr')) continue;
      continue;
    }
    const wordStart = s.pos === 0 || /[\s[{,]/.test(s.before());
    if (wordStart && s.eat(/#[^\n]*/y, 'comment')) continue;
    if (
      s.eat(/[ \t\r]+/y, 'plain') ||
      s.eat(/\n/y, 'plain') ||
      s.eat(DQ_LINE, 'string') ||
      s.eat(/'(?:[^'\n]|'')*'?/y, 'string') ||
      s.eat(/[&*!][^\s,[\]{}]*/y, 'variable') ||
      s.eat(/-?(?:\d+(?:\.\d+)?|\.\d+)(?=[\s,\]}]|$)/y, 'number') ||
      s.eat(/[^\s#,[\]{}:"']+/y, (w) => (YAML_WORDS.has(w) ? 'keyword' : 'plain'))
    )
      continue;
    s.char();
  }
  return s.tokens;
}

/* Markdown */

function tokenizeMarkdown(text: string): Token[] {
  const s = new Scanner(text);
  while (!s.done) {
    if (s.atLineStart()) {
      const fence = s.look(/[ ]{0,3}(?:```|~~~)/y);
      if (fence !== null) {
        const mark = fence.trim();
        // The fenced block runs to a line holding the same fence, or to the end.
        const close = text.indexOf(`\n${mark}`, s.pos + fence.length);
        const lineEnd = close < 0 ? -1 : text.indexOf('\n', close + 1);
        const end = close < 0 ? text.length : lineEnd < 0 ? text.length : lineEnd;
        s.push('string', text.slice(s.pos, end));
        continue;
      }
      if (s.eat(/[ ]{0,3}#{1,6}(?=[ \t]|\n|$)[^\n]*/y, 'heading')) continue;
      if (s.eat(/[ ]{0,3}>/y, 'keyword')) continue;
      if (s.eat(/[ \t]*(?:[-*+]|\d{1,9}[.)])(?=[ \t])/y, 'keyword')) continue;
    }
    if (
      s.eat(/[^\n*_`[\\]+/y, 'plain') ||
      s.eat(/\n/y, 'plain') ||
      s.eat(/\\[^\n]/y, 'plain') ||
      s.eat(/`[^`\n]+`/y, 'string') ||
      s.eat(/\*\*[^*\n]+\*\*|__[^_\n]+__/y, 'keyword') ||
      s.eat(/\*[^*\n]+\*|_[^_\n]+_/y, 'emphasis') ||
      s.eat(/\[[^[\]\n]*\]\([^()\n]*\)/y, 'string')
    )
      continue;
    s.char();
  }
  return s.tokens;
}

/** Splits `text` into tokens for `language`. The tokens' texts joined always equal `text`. */
export function tokenize(text: string, language: Language): Token[] {
  switch (language) {
    case 'javascript':
    case 'typescript':
      return tokenizeJs(text, JS_KEYWORDS);
    case 'json':
      return tokenizeJs(text, JSON_KEYWORDS);
    case 'css':
      return tokenizeCss(text);
    case 'html':
      return tokenizeMarkup(text, true);
    case 'xml':
      return tokenizeMarkup(text, false);
    case 'python':
      return tokenizePython(text);
    case 'shell':
      return tokenizeShell(text);
    case 'yaml':
      return tokenizeYaml(text);
    case 'markdown':
      return tokenizeMarkdown(text);
    case 'plain':
      return text === '' ? [] : [{ type: 'plain', text }];
  }
}

/**
 * Splits text for display so very large files stay responsive: `head`, whole lines up to
 * HIGHLIGHT_LIMIT characters, is highlighted; `rest`, after the line break that ends `head`, is shown
 * as plain text. `head` is null when the first line alone is over the limit.
 */
export function splitAtLimit(text: string): { head: string | null; rest: string | null } {
  if (text.length <= HIGHLIGHT_LIMIT) return { head: text, rest: null };
  const nl = text.lastIndexOf('\n', HIGHLIGHT_LIMIT);
  return nl < 0 ? { head: null, rest: text } : { head: text.slice(0, nl), rest: text.slice(nl + 1) };
}

/** Splits tokens into lines (without the line breaks). There is always one more line than there are breaks. */
export function splitLines(tokens: readonly Token[]): Token[][] {
  const lines: Token[][] = [[]];
  for (const t of tokens) {
    const parts = t.text.split('\n');
    parts.forEach((part, i) => {
      if (i > 0) lines.push([]);
      if (part !== '') lines.at(-1)!.push({ type: t.type, text: part });
    });
  }
  return lines;
}
