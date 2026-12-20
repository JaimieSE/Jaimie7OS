import { FORMAT_LABELS, formatSize } from '../../core/filesystem/content';
import { findChild, pathOf, resolvePath, splitParent, type Resolved } from '../../core/filesystem/resolve';
import { checkName, children, FsError, isInside, ROOT, type FsNode, type Tree } from '../../core/filesystem/tree';

/**
 * The Terminal's parser and commands. Pure apart from the filesystem operations passed in,
 * so every command can be tested without the DOM. Input is never evaluated: it is split into
 * words here and the first word must be on the allowlist below.
 */
export const MAX_INPUT = 1024;
export const MAX_HISTORY = 100;
export const MAX_LOG_LINES = 500;
/** cat shows at most this many characters of a file. */
export const MAX_CAT_CHARS = 64 * 1024;

/** The filesystem operations commands may use (a subset of useFsStore). */
export interface FsOps {
  createFolder: (parentId: string, name?: string) => Promise<string>;
  rename: (id: string, name: string) => Promise<void>;
  move: (id: string, toId: string, newName?: string) => Promise<void>;
  trash: (id: string) => Promise<void>;
  readFile: (id: string) => Promise<Uint8Array>;
}

export interface CommandContext {
  /** The filesystem as it was when the command started. */
  tree: Tree;
  /** The current folder's id. */
  cwd: string;
  fs: FsOps;
}

export interface CommandResult {
  lines: string[];
  /** The new current folder, if the command changed it. */
  cwd?: string;
  /** True for clear: empty the log. */
  clear?: boolean;
}

export type Tokens = { ok: true; words: string[] } | { ok: false; error: string };

/** Characters with a meaning in real shells (globs, pipes, redirection, variables, substitution, chaining). Refused unless quoted. */
const SPECIAL = new Set(['*', '?', '[', ']', '|', '&', ';', '<', '>', '$', '`']);
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u0008\u000a-\u001f\u007f]/;

/** Splits input into words: whitespace between words, '…' and "…" for spaces, \ to escape the next character. */
export function tokenize(input: string): Tokens {
  const words: string[] = [];
  let word = '';
  let inWord = false;
  let quote: '"' | "'" | null = null;
  for (let i = 0; i < input.length; i++) {
    const c = input[i]!;
    if (quote === "'") {
      if (c === "'") quote = null;
      else word += c;
    } else if (quote === '"') {
      if (c === '"') quote = null;
      else if (c === '\\' && i + 1 < input.length) word += input[++i];
      else word += c;
    } else if (c === ' ' || c === '\t') {
      if (inWord) words.push(word);
      word = '';
      inWord = false;
    } else if (c === "'" || c === '"') {
      quote = c;
      inWord = true;
    } else if (c === '\\') {
      if (i + 1 >= input.length) return { ok: false, error: 'There\'s nothing after the "\\" to escape.' };
      word += input[++i];
      inWord = true;
    } else if (SPECIAL.has(c)) {
      return { ok: false, error: `"${c}" can't be used here. To use it in a name, put the name in quotes.` };
    } else {
      word += c;
      inWord = true;
    }
  }
  if (quote) return { ok: false, error: 'A quote isn\'t closed.' };
  if (inWord) words.push(word);
  return { ok: true, words };
}

/** Adds a command to the history: skips blanks and repeats, keeps the last 100. */
export function pushHistory(history: readonly string[], command: string): string[] {
  const trimmed = command.trim();
  if (trimmed === '' || history[history.length - 1] === trimmed) return [...history];
  return [...history, trimmed].slice(-MAX_HISTORY);
}

/** Appends lines to the log, keeping the last 500. */
export function appendLog<T>(log: readonly T[], lines: readonly T[]): T[] {
  return [...log, ...lines].slice(-MAX_LOG_LINES);
}

type Command = (args: string[], ctx: CommandContext) => Promise<CommandResult> | CommandResult;

const out = (...lines: string[]): CommandResult => ({ lines });
const resolve = (ctx: CommandContext, path: string): Resolved => resolvePath(ctx.tree, ctx.cwd, path);

/** The item at `path`, or an error line. */
function lookup(ctx: CommandContext, path: string): FsNode | string {
  const r = resolve(ctx, path);
  if (!r.ok) return r.error;
  return ctx.tree[r.id] ?? 'That item can\'t be found.';
}

function usage(name: string, ...forms: string[]): CommandResult {
  return out(`Usage: ${forms.map((f) => `${name} ${f}`.trim()).join(' or ')}`);
}

/** Splits leading "-x" options from the other arguments. */
function options(args: string[]) {
  const flags = args.filter((a) => a.startsWith('-') && a.length > 1);
  return { flags, rest: args.filter((a) => !flags.includes(a)) };
}

const HELP: [string, string][] = [
  ['help', 'Show this list.'],
  ['ls [-l] [path]', 'List a folder. -l shows kind and size.'],
  ['cd [path]', 'Go to a folder. With no path, go to Seven HD.'],
  ['pwd', 'Show the current folder.'],
  ['cat path', 'Show a text file.'],
  ['mkdir path', 'Make a new folder.'],
  ['rm path', 'Move an item to the Trash.'],
  ['mv source destination', 'Rename an item, or move it into a folder.'],
  ['echo text', 'Show some text.'],
  ['clear', 'Clear the window.'],
];

const COMMANDS: Record<string, Command> = {
  help: () =>
    out(
      'Commands:',
      ...HELP.map(([form, what]) => `  ${form.padEnd(22)} ${what}`),
      'Put names with spaces in quotes: cd "System Folder"',
    ),

  pwd: (args, ctx) => (args.length ? usage('pwd', '') : out(pathOf(ctx.tree, ctx.cwd) ?? '/')),

  echo: (args) => out(args.join(' ')),

  clear: (args) => (args.length ? usage('clear', '') : { lines: [], clear: true }),

  cd: (args, ctx) => {
    if (args.length > 1) return usage('cd', '[path]');
    const target = lookup(ctx, args[0] ?? '/');
    if (typeof target === 'string') return out(target);
    if (target.kind !== 'folder') return out(`"${target.name}" isn't a folder.`);
    return { lines: [], cwd: target.id };
  },

  ls: (args, ctx) => {
    const { flags, rest } = options(args);
    const bad = flags.find((f) => f !== '-l');
    if (bad) return out(`ls: "${bad}" isn't an option. Try ls -l.`);
    if (rest.length > 1) return usage('ls', '[-l] [path]');
    const target = lookup(ctx, rest[0] ?? '.');
    if (typeof target === 'string') return out(target);
    const items = target.kind === 'folder' ? children(ctx.tree, target.id) : [target];
    if (!flags.length) return out(...items.map((n) => n.name));
    return out(
      ...items.map((n) => {
        const kind = n.kind === 'folder' ? 'folder' : FORMAT_LABELS[n.format ?? 'binary'];
        const size = n.kind === 'folder' ? '-' : formatSize(n.size);
        return `${kind.padEnd(14)} ${size.padStart(9)}  ${n.name}`;
      }),
    );
  },

  cat: async (args, ctx) => {
    if (args.length !== 1) return usage('cat', 'path');
    const target = lookup(ctx, args[0]!);
    if (typeof target === 'string') return out(target);
    if (target.kind === 'folder') return out(`"${target.name}" is a folder.`);
    const notText = `"${target.name}" isn't a text file.`;
    if (target.format !== 'text') return out(notText);
    let text: string;
    try {
      text = new TextDecoder('utf-8', { fatal: true }).decode(await ctx.fs.readFile(target.id));
    } catch (err) {
      return out(err instanceof FsError ? err.message : notText);
    }
    const capped = text.length > MAX_CAT_CHARS;
    const lines = (capped ? text.slice(0, MAX_CAT_CHARS) : text).split(/\r?\n/);
    if (!capped && lines.length > 1 && lines[lines.length - 1] === '') lines.pop();
    if (capped) lines.push('…');
    return out(...lines);
  },

  mkdir: async (args, ctx) => {
    if (args.length !== 1) return usage('mkdir', 'path');
    const split = splitParent(args[0]!);
    if (!split.ok) return out(split.error);
    const parent = lookup(ctx, split.parent);
    if (typeof parent === 'string') return out(parent);
    if (parent.kind !== 'folder') return out(`"${parent.name}" isn't a folder.`);
    const name = checkName(split.name);
    if (findChild(ctx.tree, parent.id, name)) return out(`There's already an item named "${name}" there.`);
    await ctx.fs.createFolder(parent.id, name);
    return out();
  },

  rm: async (args, ctx) => {
    const { flags, rest } = options(args);
    if (flags.length) return out(`rm: "${flags[0]}" isn't an option. rm always moves items to the Trash.`);
    if (rest.length !== 1) return usage('rm', 'path');
    const target = lookup(ctx, rest[0]!);
    if (typeof target === 'string') return out(target);
    if (target.id === ROOT) return out('Seven HD can\'t be moved to the Trash.');
    await ctx.fs.trash(target.id);
    const lines = [`Moved "${target.name}" to the Trash.`];
    // If the current folder went to the Trash with it, step out to where the item was.
    if (isInside(ctx.tree, ctx.cwd, target.id)) return { lines, cwd: target.parentId ?? ROOT };
    return { lines };
  },

  mv: async (args, ctx) => {
    if (args.length !== 2) return usage('mv', 'source destination');
    const source = lookup(ctx, args[0]!);
    if (typeof source === 'string') return out(source);
    if (source.id === ROOT) return out('Seven HD can\'t be moved.');
    const dest = resolve(ctx, args[1]!);

    if (dest.ok) {
      const target = ctx.tree[dest.id]!;
      if (target.id === source.id) {
        // Same item, perhaps typed with different capitals: a rename.
        const split = splitParent(args[1]!);
        if (split.ok && split.name !== source.name && split.name.toLocaleLowerCase() === source.name.toLocaleLowerCase()) {
          await ctx.fs.rename(source.id, split.name);
        }
        return out();
      }
      if (target.kind !== 'folder') return out(`There's already an item named "${target.name}" there.`);
      await ctx.fs.move(source.id, target.id);
      return out();
    }

    // The destination doesn't exist: its folder must, and the last part is the new name.
    const split = splitParent(args[1]!);
    if (!split.ok) return out(split.error);
    const parent = lookup(ctx, split.parent);
    if (typeof parent === 'string') return out(parent);
    if (parent.kind !== 'folder') return out(`"${parent.name}" isn't a folder.`);
    const name = checkName(split.name);
    if (parent.id === source.parentId) {
      await ctx.fs.rename(source.id, name);
      return out();
    }
    if (isInside(ctx.tree, parent.id, source.id)) return out(`"${source.name}" can't be moved into itself.`);
    if (findChild(ctx.tree, parent.id, name)) return out(`There's already an item named "${name}" there.`);
    await ctx.fs.move(source.id, parent.id, name);
    return out();
  },
};

export const COMMAND_NAMES = Object.keys(COMMANDS);

/** Runs one line of input. Errors come back as lines; nothing is thrown. */
export async function runCommand(input: string, ctx: CommandContext): Promise<CommandResult> {
  if (input.length > MAX_INPUT) return out(`A command can't be longer than ${MAX_INPUT} characters.`);
  if (CONTROL.test(input)) return out('A command can\'t contain control characters.');
  const tokens = tokenize(input);
  if (!tokens.ok) return out(tokens.error);
  const [name, ...args] = tokens.words;
  if (name === undefined) return out();
  const command = Object.hasOwn(COMMANDS, name) ? COMMANDS[name] : undefined;
  if (!command) return out(`"${name.length > 40 ? `${name.slice(0, 40)}…` : name}" isn't a command. Type help for a list.`);
  try {
    return await command(args, ctx);
  } catch (err) {
    return out(err instanceof FsError ? err.message : 'That didn\'t work.');
  }
}
