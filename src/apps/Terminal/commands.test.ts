import {
  applyChange, children, planCreateFolder, planMove, planRename, planTrash, ROOT, seedTree, TRASH, type Change, type Tree,
} from '../../core/filesystem/tree';
import { findChild } from '../../core/filesystem/resolve';
import { appendLog, MAX_CAT_CHARS, MAX_HISTORY, MAX_LOG_LINES, pushHistory, runCommand, tokenize, type CommandContext } from './commands';

const enc = (s: string) => new TextEncoder().encode(s);
const WELCOME = 'Welcome to SEVEN OS.\n\nSecond line.\n';

/** A small in-memory filesystem built from the real plan functions. */
function makeFs() {
  let n = 100;
  const newId = () => `00000000-0000-0000-0000-${String(n++).padStart(12, '0')}`;
  const seeded = seedTree(0, newId, enc(WELCOME).length);
  let tree: Tree = seeded.tree;
  const contents = new Map<string, Uint8Array>([[seeded.welcomeId, enc(WELCOME)]]);
  const apply = (c: Change) => {
    tree = applyChange(tree, c);
  };
  let cwd = ROOT;
  const fs = {
    createFolder: vi.fn(async (parentId: string, name?: string) => {
      const id = newId();
      apply(planCreateFolder(tree, parentId, id, 1, name));
      return id;
    }),
    rename: vi.fn(async (id: string, name: string) => apply(planRename(tree, id, name, 1))),
    move: vi.fn(async (id: string, toId: string, newName?: string) => apply(planMove(tree, id, toId, 1, newName))),
    trash: vi.fn(async (id: string) => apply(planTrash(tree, id, 1))),
    readFile: vi.fn(async (id: string) => contents.get(id) ?? new Uint8Array()),
  };
  const ctx = (): CommandContext => ({ tree, cwd, fs });
  /** Runs a command, follows cd, and returns its lines. */
  const run = async (input: string) => {
    const r = await runCommand(input, ctx());
    if (r.cwd) cwd = r.cwd;
    return r.lines;
  };
  const addFile = (parentId: string, name: string, bytes: Uint8Array, format: 'text' | 'binary' | 'png' = 'text') => {
    const id = newId();
    tree = applyChange(tree, { put: [{ id, parentId, name, kind: 'file', format, size: bytes.length, created: 0, modified: 0 }], remove: [] });
    contents.set(id, bytes);
    return id;
  };
  const idOf = (path: string[]) => {
    let id = ROOT;
    for (const name of path) id = findChild(tree, id, name)!.id;
    return id;
  };
  const names = (id: string) => children(tree, id).map((c) => c.name);
  return { fs, run, ctx, addFile, idOf, names, get tree() { return tree; }, get cwd() { return cwd; } };
}

describe('tokenize', () => {
  const words = (s: string) => {
    const t = tokenize(s);
    if (!t.ok) throw new Error(t.error);
    return t.words;
  };

  it('splits on whitespace', () => {
    expect(words('  ls   -l\tDocuments ')).toEqual(['ls', '-l', 'Documents']);
    expect(words('')).toEqual([]);
  });

  it('keeps quoted spaces and empty quotes', () => {
    expect(words('cd "System Folder"')).toEqual(['cd', 'System Folder']);
    expect(words("cd 'System Folder'")).toEqual(['cd', 'System Folder']);
    expect(words('echo "a"\'b\'c')).toEqual(['echo', 'abc']);
    expect(words('echo ""')).toEqual(['echo', '']);
  });

  it('handles backslash escapes', () => {
    expect(words('cd System\\ Folder')).toEqual(['cd', 'System Folder']);
    expect(words('echo "say \\"hi\\""')).toEqual(['echo', 'say "hi"']);
    expect(words("echo 'a\\b'")).toEqual(['echo', 'a\\b']);
    expect(words('echo \\$HOME')).toEqual(['echo', '$HOME']);
  });

  it('refuses unclosed quotes and a trailing backslash', () => {
    expect(tokenize('cd "System Folder')).toEqual({ ok: false, error: 'A quote isn\'t closed.' });
    expect(tokenize("echo 'x")).toEqual({ ok: false, error: 'A quote isn\'t closed.' });
    expect(tokenize('echo x\\')).toMatchObject({ ok: false });
  });

  it.each(['*', '?', '[', ']', '|', '&', ';', '<', '>', '$', '`'])('refuses an unquoted %s', (c) => {
    expect(tokenize(`ls a${c}b`)).toEqual({ ok: false, error: `"${c}" can't be used here. To use it in a name, put the name in quotes.` });
    expect(words(`echo "a${c}b"`)).toEqual(['echo', `a${c}b`]);
    expect(words(`echo 'a${c}b'`)).toEqual(['echo', `a${c}b`]);
  });
});

describe('history and log', () => {
  it('keeps the last 100 commands, skipping blanks and repeats', () => {
    let h: string[] = [];
    for (const c of ['ls', 'ls', '  ', 'pwd', ' ls ']) h = pushHistory(h, c);
    expect(h).toEqual(['ls', 'pwd', 'ls']);
    for (let i = 0; i < 150; i++) h = pushHistory(h, `echo ${i}`);
    expect(h).toHaveLength(MAX_HISTORY);
    expect(h[0]).toBe('echo 50');
    expect(h.at(-1)).toBe('echo 149');
  });

  it('keeps the last 500 log lines', () => {
    const log = appendLog(Array.from({ length: 499 }, (_, i) => i), [499, 500, 501]);
    expect(log).toHaveLength(MAX_LOG_LINES);
    expect(log[0]).toBe(2);
    expect(log.at(-1)).toBe(501);
  });
});

describe('runCommand', () => {
  it('refuses unknown commands, including object property names', async () => {
    const t = makeFs();
    expect(await t.run('foo')).toEqual(['"foo" isn\'t a command. Type help for a list.']);
    expect(await t.run('constructor')).toEqual(['"constructor" isn\'t a command. Type help for a list.']);
    expect(await t.run('__proto__')).toEqual(['"__proto__" isn\'t a command. Type help for a list.']);
    expect(await t.run('LS')).toEqual(['"LS" isn\'t a command. Type help for a list.']);
    expect(await t.run('sh -c ls')).toEqual(['"sh" isn\'t a command. Type help for a list.']);
    expect(await t.run('x'.repeat(100))).toEqual([`"${'x'.repeat(40)}…" isn't a command. Type help for a list.`]);
  });

  it('does nothing for blank input', async () => {
    expect(await makeFs().run('   ')).toEqual([]);
  });

  it('refuses over-long input and control characters', async () => {
    const t = makeFs();
    expect(await t.run(`echo ${'a'.repeat(1020)}`)).toEqual(['A command can\'t be longer than 1024 characters.']);
    expect(await t.run('echo a\u0000b')).toEqual(['A command can\'t contain control characters.']);
    expect(await t.run('echo a\nls')).toEqual(['A command can\'t contain control characters.']);
  });

  it('prints hostile text without running anything', async () => {
    const t = makeFs();
    expect(await t.run('$(rm -rf /)')).toEqual(['"$" can\'t be used here. To use it in a name, put the name in quotes.']);
    expect(await t.run('echo "<img src=x onerror=alert(1)>"')).toEqual(['<img src=x onerror=alert(1)>']);
    expect(await t.run('ls; rm Documents')).toEqual(['";" can\'t be used here. To use it in a name, put the name in quotes.']);
    expect(await t.run('cat Documents/Welcome.txt > x')).toEqual(['">" can\'t be used here. To use it in a name, put the name in quotes.']);
    expect(t.fs.trash).not.toHaveBeenCalled();
    expect(t.names(ROOT)).toEqual(['Documents', 'System Folder']);
  });

  it('help lists every command', async () => {
    const lines = (await makeFs().run('help')).join('\n');
    for (const c of ['help', 'ls', 'cd', 'pwd', 'cat', 'mkdir', 'rm', 'mv', 'echo', 'clear']) expect(lines).toContain(`  ${c}`);
  });

  it('echo prints its words and writes nothing', async () => {
    const t = makeFs();
    expect(await t.run('echo hello   "big world"')).toEqual(['hello big world']);
    expect(await t.run('echo')).toEqual(['']);
    expect(t.fs.createFolder).not.toHaveBeenCalled();
  });

  it('clear asks for the log to be emptied', async () => {
    const t = makeFs();
    expect(await runCommand('clear', t.ctx())).toEqual({ lines: [], clear: true });
    expect((await runCommand('clear x', t.ctx())).clear).toBeUndefined();
  });

  it('pwd and cd move around, never into the Trash', async () => {
    const t = makeFs();
    expect(await t.run('pwd')).toEqual(['/']);
    expect(await t.run('cd Documents')).toEqual([]);
    expect(await t.run('pwd')).toEqual(['/Documents']);
    expect(await t.run('cd ..')).toEqual([]);
    expect(await t.run('cd "system folder"')).toEqual([]);
    expect(await t.run('pwd')).toEqual(['/System Folder']);
    expect(await t.run('cd')).toEqual([]);
    expect(t.cwd).toBe(ROOT);
    expect(await t.run('cd ../../..')).toEqual([]);
    expect(t.cwd).toBe(ROOT);
    expect(await t.run('cd Trash')).toEqual(['"Trash" can\'t be found.']);
    expect(await t.run('cd /Trash')).toEqual(['"Trash" can\'t be found.']);
    expect(t.cwd).toBe(ROOT);
    expect(await t.run('cd Documents/Welcome.txt')).toEqual(['"Welcome.txt" isn\'t a folder.']);
    expect(await t.run('cd Nowhere')).toEqual(['"Nowhere" can\'t be found.']);
    expect(await t.run('cd a b')).toEqual(['Usage: cd [path]']);
    expect(await t.run('pwd x')).toEqual(['Usage: pwd']);
  });

  it('ls lists folders first, and -l shows kind and size', async () => {
    const t = makeFs();
    t.addFile(ROOT, 'Alpha.txt', enc('hi'));
    expect(await t.run('ls')).toEqual(['Documents', 'System Folder', 'Alpha.txt']);
    expect(await t.run('ls Documents')).toEqual(['Welcome.txt']);
    expect(await t.run('ls Documents/Welcome.txt')).toEqual(['Welcome.txt']);
    const long = await t.run('ls -l');
    expect(long).toHaveLength(3);
    expect(long[0]).toMatch(/^folder\s+-\s+Documents$/);
    expect(long[2]).toMatch(/^text document\s+2 bytes\s+Alpha\.txt$/);
    expect(await t.run('ls -a')).toEqual(['ls: "-a" isn\'t an option. Try ls -l.']);
    expect(await t.run('ls Trash')).toEqual(['"Trash" can\'t be found.']);
    expect(await t.run('ls a b')).toEqual(['Usage: ls [-l] [path]']);
  });

  it('ls never shows the Trash or what is in it', async () => {
    const t = makeFs();
    await t.run('rm Documents');
    expect(await t.run('ls')).toEqual(['System Folder']);
    expect(await t.run('ls /Documents')).toEqual(['"Documents" can\'t be found.']);
  });

  it('cat shows text files', async () => {
    const t = makeFs();
    expect(await t.run('cat Documents/Welcome.txt')).toEqual(['Welcome to SEVEN OS.', '', 'Second line.']);
    expect(await t.run('cat /documents/welcome.txt')).toEqual(['Welcome to SEVEN OS.', '', 'Second line.']);
    t.addFile(ROOT, 'crlf.txt', enc('a\r\nb'));
    expect(await t.run('cat crlf.txt')).toEqual(['a', 'b']);
    t.addFile(ROOT, 'html.txt', enc('<script>alert(1)</script>'));
    expect(await t.run('cat html.txt')).toEqual(['<script>alert(1)</script>']);
  });

  it('cat refuses folders, binary files and text that does not decode', async () => {
    const t = makeFs();
    t.addFile(ROOT, 'data.bin', new Uint8Array([0, 1, 2]), 'binary');
    t.addFile(ROOT, 'pic.png', new Uint8Array([0x89, 0x50]), 'png');
    t.addFile(ROOT, 'liar.txt', new Uint8Array([0xff, 0xfe, 0xfd]), 'text');
    expect(await t.run('cat data.bin')).toEqual(['"data.bin" isn\'t a text file.']);
    expect(await t.run('cat pic.png')).toEqual(['"pic.png" isn\'t a text file.']);
    expect(await t.run('cat liar.txt')).toEqual(['"liar.txt" isn\'t a text file.']);
    expect(await t.run('cat Documents')).toEqual(['"Documents" is a folder.']);
    expect(await t.run('cat')).toEqual(['Usage: cat path']);
    expect(t.fs.readFile).toHaveBeenCalledTimes(1);
  });

  it('cat caps long files at 64 KB', async () => {
    const t = makeFs();
    t.addFile(ROOT, 'big.txt', enc('x'.repeat(MAX_CAT_CHARS + 10)));
    const lines = await t.run('cat big.txt');
    expect(lines).toEqual(['x'.repeat(MAX_CAT_CHARS), '…']);
    t.addFile(ROOT, 'exact.txt', enc('y'.repeat(MAX_CAT_CHARS)));
    expect(await t.run('cat exact.txt')).toEqual(['y'.repeat(MAX_CAT_CHARS)]);
  });

  it('cat reports a damaged file as a line', async () => {
    const t = makeFs();
    const { FsError } = await import('../../core/filesystem/tree');
    t.fs.readFile.mockRejectedValueOnce(new FsError('The contents of "Welcome.txt" are missing or damaged.'));
    expect(await t.run('cat Documents/Welcome.txt')).toEqual(['The contents of "Welcome.txt" are missing or damaged.']);
  });

  it('mkdir makes a named folder, also by path', async () => {
    const t = makeFs();
    expect(await t.run('mkdir Projects')).toEqual([]);
    expect(t.names(ROOT)).toEqual(['Documents', 'Projects', 'System Folder']);
    expect(await t.run('mkdir "Documents/Old Letters"')).toEqual([]);
    expect(t.names(t.idOf(['Documents']))).toEqual(['Old Letters', 'Welcome.txt']);
    await t.run('cd Documents');
    expect(await t.run('mkdir ../Archive')).toEqual([]);
    expect(t.names(ROOT)).toContain('Archive');
  });

  it('mkdir refuses clashes, bad names and missing folders', async () => {
    const t = makeFs();
    expect(await t.run('mkdir documents')).toEqual(['There\'s already an item named "documents" there.']);
    expect(await t.run('mkdir Nope/New')).toEqual(['"Nope" can\'t be found.']);
    expect(await t.run('mkdir Documents/Welcome.txt/New')).toEqual(['"Welcome.txt" isn\'t a folder.']);
    expect(await t.run('mkdir /')).toEqual(['Seven HD already exists.']);
    expect(await t.run('mkdir ..')).toEqual(['".." is reserved. Choose another name.']);
    expect(await t.run('mkdir Trash/New')).toEqual(['"Trash" can\'t be found.']);
    expect(await t.run(`mkdir ${'n'.repeat(256)}`)).toMatchObject([expect.stringMatching(/isn't a valid name/)]);
    expect(await t.run('mkdir')).toEqual(['Usage: mkdir path']);
    expect(t.fs.createFolder).not.toHaveBeenCalled();
  });

  it('mkdir creates and names the folder in one step, so a failure leaves nothing behind', async () => {
    const t = makeFs();
    const { FsError } = await import('../../core/filesystem/tree');
    t.fs.createFolder.mockRejectedValueOnce(new FsError('The disk couldn\'t be updated.'));
    expect(await t.run('mkdir Projects')).toEqual(['The disk couldn\'t be updated.']);
    expect(t.names(ROOT)).toEqual(['Documents', 'System Folder']);
    expect(t.fs.rename).not.toHaveBeenCalled();
  });

  it('rm moves items to the Trash and never deletes', async () => {
    const t = makeFs();
    const welcome = t.idOf(['Documents', 'Welcome.txt']);
    expect(await t.run('rm Documents/Welcome.txt')).toEqual(['Moved "Welcome.txt" to the Trash.']);
    expect(t.tree[welcome]).toMatchObject({ parentId: TRASH, trashedFrom: t.idOf(['Documents']) });
    expect(await t.run('rm Documents/Welcome.txt')).toEqual(['"Welcome.txt" can\'t be found.']);
  });

  it('rm refuses Seven HD, options and the Trash', async () => {
    const t = makeFs();
    expect(await t.run('rm /')).toEqual(['Seven HD can\'t be moved to the Trash.']);
    expect(await t.run('rm ..')).toEqual(['Seven HD can\'t be moved to the Trash.']);
    expect(await t.run('rm -rf /')).toEqual(['rm: "-rf" isn\'t an option. rm always moves items to the Trash.']);
    expect(await t.run('rm Trash')).toEqual(['"Trash" can\'t be found.']);
    expect(await t.run('rm')).toEqual(['Usage: rm path']);
    expect(t.fs.trash).not.toHaveBeenCalled();
  });

  it('rm of the current folder steps out to its parent', async () => {
    const t = makeFs();
    await t.run('mkdir Documents/Inner');
    await t.run('cd Documents/Inner');
    expect(await t.run('rm ..')).toEqual(['Moved "Documents" to the Trash.']);
    expect(t.cwd).toBe(ROOT);
  });

  it('mv renames in place, including a change of case', async () => {
    const t = makeFs();
    const docs = t.idOf(['Documents']);
    expect(await t.run('mv Documents Letters')).toEqual([]);
    expect(t.tree[docs]!.name).toBe('Letters');
    expect(await t.run('mv letters LETTERS')).toEqual([]);
    expect(t.tree[docs]!.name).toBe('LETTERS');
    expect(await t.run('mv LETTERS LETTERS')).toEqual([]);
    expect(t.fs.rename).toHaveBeenCalledTimes(2);
  });

  it('mv moves into an existing folder', async () => {
    const t = makeFs();
    expect(await t.run('mv Documents/Welcome.txt "System Folder"')).toEqual([]);
    expect(t.names(t.idOf(['System Folder']))).toEqual(['Welcome.txt']);
    expect(await t.run('mv "System Folder/Welcome.txt" /')).toEqual([]);
    expect(t.names(ROOT)).toContain('Welcome.txt');
  });

  it('mv moves and renames to a new path', async () => {
    const t = makeFs();
    const welcome = t.idOf(['Documents', 'Welcome.txt']);
    expect(await t.run('mv Documents/Welcome.txt "/System Folder/Hello.txt"')).toEqual([]);
    expect(t.tree[welcome]).toMatchObject({ parentId: t.idOf(['System Folder']), name: 'Hello.txt' });
  });

  it('mv moves and renames in one step when the old name is taken at the destination', async () => {
    const t = makeFs();
    t.addFile(ROOT, 'Welcome.txt', enc('other'));
    const welcome = t.idOf(['Documents', 'Welcome.txt']);
    expect(await t.run('mv Documents/Welcome.txt /Old.txt')).toEqual([]);
    expect(t.tree[welcome]).toMatchObject({ parentId: ROOT, name: 'Old.txt' });
    expect(t.fs.move).toHaveBeenCalledWith(welcome, ROOT, 'Old.txt');
    expect(t.fs.rename).not.toHaveBeenCalled();
  });

  it('mv refuses clashes, missing items, Seven HD and moves into itself', async () => {
    const t = makeFs();
    t.addFile(ROOT, 'a.txt', enc('a'));
    t.addFile(t.idOf(['Documents']), 'a.txt', enc('b'));
    expect(await t.run('mv a.txt Documents/Welcome.txt')).toEqual(['There\'s already an item named "Welcome.txt" there.']);
    expect(await t.run('mv a.txt Documents')).toEqual(['There\'s already an item named "a.txt" there.']);
    expect(await t.run('mv Nope x')).toEqual(['"Nope" can\'t be found.']);
    expect(await t.run('mv / x')).toEqual(['Seven HD can\'t be moved.']);
    expect(await t.run('mv Documents Documents/Sub')).toEqual(['"Documents" can\'t be moved into itself.']);
    expect(await t.run('mv Documents "System Folder/../Documents/x/y"')).toEqual(['"x" can\'t be found.']);
    expect(await t.run('mv a.txt Trash')).toEqual([]);
    // "Trash" is not the Trash: it is a new name in Seven HD.
    expect(t.names(TRASH)).toEqual([]);
    expect(t.names(ROOT)).toContain('Trash');
    expect(await t.run('mv Documents /Trash/x')).toEqual(['"Trash" isn\'t a folder.']);
    expect(t.names(TRASH)).toEqual([]);
    expect(await t.run('mv a')).toEqual(['Usage: mv source destination']);
  });

  it('mv into a file is refused', async () => {
    const t = makeFs();
    expect(await t.run('mv "System Folder" Documents/Welcome.txt/x')).toEqual(['"Welcome.txt" isn\'t a folder.']);
  });
});
