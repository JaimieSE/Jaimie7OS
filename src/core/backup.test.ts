import { makeBackup, MAX_BACKUP_BYTES, parseBackup, restoreBackup, serializeBackup } from './backup';
import { useFsStore } from './filesystem/fsStore';
import { FsError, ROOT, TRASH, type FsNode } from './filesystem/tree';
import { db } from './persistence/db';
import { DEFAULT_SETTINGS, type Settings } from './settings/settings';
import { useSettingsStore } from './settings/settingsStore';

const fs = () => useFsStore.getState();
const text = (s: string) => new TextEncoder().encode(s) as Uint8Array<ArrayBuffer>;
const sortById = (nodes: FsNode[]) => [...nodes].sort((a, b) => a.id.localeCompare(b.id));
const sortedTree = () => sortById(Object.values(fs().tree));
const asArrays = (m: Map<string, Uint8Array>) => new Map([...m].map(([k, v]) => [k, Array.from(v)]));
const SETTINGS: Settings = { ...DEFAULT_SETTINGS, desktopPattern: 'plain', menuBlinks: 3, soundEnabled: false };

async function resetAll() {
  await db.delete();
  await db.open();
  useFsStore.setState({ tree: {}, status: 'loading' });
  useSettingsStore.setState({ settings: DEFAULT_SETTINGS, storage: 'loading' });
}

/** A loaded disk with a folder, a text file and a binary file, plus non-default settings. */
async function populated() {
  await fs().load();
  const folder = await fs().createFolder(ROOT);
  await fs().rename(folder, 'Pictures');
  const bin = new Uint8Array(70_000).map((_, i) => (i * 7) % 256);
  bin[0] = 0; // binary
  await fs().addFile(folder, 'data.bin', bin);
  await fs().addFile(ROOT, 'note.txt', text('héllo'));
  await fs().trash(folder);
  useSettingsStore.setState({ settings: SETTINGS });
}

beforeEach(async () => {
  vi.restoreAllMocks();
  await resetAll();
});

describe('backup', () => {
  it('limits restores to 200 MB', () => {
    expect(MAX_BACKUP_BYTES).toBe(200 * 1024 * 1024);
  });

  it('round-trips the tree, contents and settings', async () => {
    await populated();
    const json = await makeBackup();
    const parsed = parseBackup(json);
    expect(sortById(Object.values(parsed.tree))).toEqual(sortedTree());
    expect(asArrays(parsed.contents)).toEqual(asArrays(await fs().readAllContents()));
    expect(parsed.settings).toEqual(SETTINGS);
    // Serializing again gives the same file.
    const when = new Date(0);
    expect(serializeBackup(parsed, when)).toBe(serializeBackup({ ...parsed }, when));
  });

  it('restores into a fresh profile and produces the same tree', async () => {
    await populated();
    const json = await makeBackup();
    const treeBefore = sortedTree();
    const contentsBefore = asArrays(await fs().readAllContents());

    // A fresh browser profile: empty database, fresh stores.
    await resetAll();
    await fs().load();
    await restoreBackup(parseBackup(json));
    expect(useSettingsStore.getState().settings).toEqual(SETTINGS);

    // Reload from IndexedDB.
    useFsStore.setState({ tree: {}, status: 'loading' });
    useSettingsStore.setState({ settings: DEFAULT_SETTINGS, storage: 'loading' });
    await fs().load();
    await useSettingsStore.getState().load();
    expect(sortedTree()).toEqual(treeBefore);
    expect(asArrays(await fs().readAllContents())).toEqual(contentsBefore);
    expect(useSettingsStore.getState().settings).toEqual(SETTINGS);
  });

  it('a restore while storage is unavailable (corrupt stored data) repairs storage', async () => {
    await populated();
    const json = await makeBackup();
    const treeBefore = sortedTree();
    await resetAll();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    await db.nodes.put({ id: 'bad id' } as unknown as FsNode);
    await fs().load();
    expect(fs().status).toBe('unavailable');
    expect(warn).toHaveBeenCalled();

    await restoreBackup(parseBackup(json));
    expect(fs().status).toBe('ok');
    expect(sortById(await db.nodes.toArray())).toEqual(treeBefore);

    useFsStore.setState({ tree: {}, status: 'loading' });
    await fs().load();
    expect(fs().status).toBe('ok');
    expect(sortedTree()).toEqual(treeBefore);
    const note = Object.values(fs().tree).find((n) => n.name === 'note.txt')!;
    expect(new TextDecoder().decode(await fs().readFile(note.id))).toBe('héllo');
  });

  it('a restore while unavailable keeps the data in memory if storage still fails', async () => {
    await populated();
    const backup = parseBackup(await makeBackup());
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    useFsStore.setState({ status: 'unavailable' });
    vi.spyOn(db, 'transaction').mockRejectedValueOnce(new Error('blocked') as never);
    await restoreBackup(backup);
    expect(warn).toHaveBeenCalled();
    expect(fs().status).toBe('unavailable');
    expect(fs().tree).toBe(backup.tree);
    expect(useSettingsStore.getState().settings).toEqual(SETTINGS);
    const note = Object.values(backup.tree).find((n) => n.name === 'note.txt')!;
    expect(new TextDecoder().decode(await fs().readFile(note.id))).toBe('héllo');
  });

  it('cleans invalid settings in a backup rather than rejecting it', async () => {
    await populated();
    const raw = JSON.parse(await makeBackup());
    raw.settings = { desktopPattern: '"><script>', menuBlinks: 99 };
    expect(parseBackup(JSON.stringify(raw)).settings).toEqual(DEFAULT_SETTINGS);
  });

  it('restores a backup made before the customisation settings existed, with their defaults', async () => {
    await populated();
    const raw = JSON.parse(await makeBackup());
    raw.settings = { theme: 'system7-classic', desktopPattern: 'plain', menuBlinks: 3, soundEnabled: false, iconPositions: {} };
    await resetAll();
    await fs().load();
    await restoreBackup(parseBackup(JSON.stringify(raw)));
    expect(useSettingsStore.getState().settings).toEqual({ ...SETTINGS, iconSize: 'large', clockFormat: '12h', showSeconds: false, showClock: true });
  });

  it('round-trips the customisation settings', async () => {
    await populated();
    const custom: Settings = { ...SETTINGS, desktopPattern: 'confetti', iconSize: 'small', clockFormat: '24h', showSeconds: true, showClock: false };
    useSettingsStore.setState({ settings: custom });
    expect(parseBackup(await makeBackup()).settings).toEqual(custom);
  });
});

describe('parseBackup rejects malformed input', () => {
  let good: Record<string, unknown>;
  let fileId: string;

  beforeEach(async () => {
    await populated();
    good = JSON.parse(await makeBackup());
    fileId = (good.items as FsNode[]).find((n) => n.name === 'note.txt')!.id;
  });

  const edit = (fn: (b: Record<string, unknown>) => void) => {
    const copy = structuredClone(good);
    fn(copy);
    return JSON.stringify(copy);
  };
  const contents = (b: Record<string, unknown>) => b.contents as Record<string, unknown>;

  const cases: [string, () => string, RegExp][] = [
    ['not JSON', () => '{nope', /isn't a SEVEN OS backup/],
    ['empty text', () => '', /isn't a SEVEN OS backup/],
    ['JSON null', () => 'null', /isn't a SEVEN OS backup/],
    ['an array', () => '[]', /isn't a SEVEN OS backup/],
    ['the wrong format', () => edit((b) => { b.format = 'other'; }), /isn't a SEVEN OS backup/],
    ['the wrong version', () => edit((b) => { b.version = 2; }), /version/],
    ['a string version', () => edit((b) => { b.version = '1'; }), /version/],
    ['missing items', () => edit((b) => { delete b.items; }), /malformed/],
    ['an invalid item id', () => edit((b) => { (b.items as FsNode[])[0]!.id = '../etc'; }), /invalid id/],
    ['an item with a bad name', () => edit((b) => { (b.items as FsNode[]).find((n) => n.id === fileId)!.name = '..'; }), /invalid name/],
    ['no Trash', () => edit((b) => { b.items = (b.items as FsNode[]).filter((n) => n.id !== TRASH); }), /missing|doesn't exist/],
    ['no contents object', () => edit((b) => { delete b.contents; }), /no file contents/],
    ['contents as an array', () => edit((b) => { b.contents = []; }), /no file contents/],
    ['missing content for a file', () => edit((b) => { delete contents(b)[fileId]; }), /missing the contents of "note.txt"/],
    ['non-string content', () => edit((b) => { contents(b)[fileId] = 123; }), /missing the contents/],
    ['content of the wrong length', () => edit((b) => { contents(b)[fileId] = btoa('hi'); }), /damaged/],
    ['invalid base64', () => edit((b) => { contents(b)[fileId] = '***<script>'; }), /damaged/],
    ['base64 of impossible length', () => edit((b) => { contents(b)[fileId] = 'a'; }), /damaged/],
    ['unpadded base64', () => edit((b) => { contents(b)[fileId] = 'abcde'; }), /damaged/],
    ['padding in the middle', () => edit((b) => { contents(b)[fileId] = 'a=bc'; }), /damaged/],
    ['badly padded base64', () => edit((b) => { contents(b)[fileId] = 'aGVsbG8==='; }), /damaged/],
    ['extra content with no file', () => edit((b) => { contents(b)['00000000-0000-0000-0000-000000000000'] = ''; }), /belong to no file/],
    ['content for a folder', () => edit((b) => { contents(b)[ROOT] = ''; }), /belong to no file/],
  ];

  it.each(cases)('rejects %s', (_label, make, msg) => {
    const input = make();
    expect(() => parseBackup(input)).toThrow(FsError);
    expect(() => parseBackup(input)).toThrow(msg);
  });

  it('a rejected restore leaves existing data unchanged', async () => {
    const treeBefore = sortedTree();
    const nodesBefore = sortById(await db.nodes.toArray());
    const contentsBefore = await db.contents.count();
    for (const [, make] of cases) {
      expect(() => restoreBackup(parseBackup(make()))).toThrow(FsError);
    }
    expect(sortedTree()).toEqual(treeBefore);
    expect(sortById(await db.nodes.toArray())).toEqual(nodesBefore);
    expect(await db.contents.count()).toBe(contentsBefore);
    expect(useSettingsStore.getState().settings).toEqual(SETTINGS);
  });

  it('a restore whose write fails while storage is ok throws and changes nothing', async () => {
    const backup = parseBackup(JSON.stringify(good));
    const nodesBefore = sortById(await db.nodes.toArray());
    const contentsBefore = await db.contents.count();
    const treeBefore = fs().tree;
    vi.spyOn(db.contents, 'bulkAdd').mockRejectedValueOnce(new Error('quota'));
    await expect(restoreBackup(backup)).rejects.toThrow(FsError);
    expect(fs().status).toBe('ok');
    expect(fs().tree).toBe(treeBefore);
    expect(sortById(await db.nodes.toArray())).toEqual(nodesBefore);
    expect(await db.contents.count()).toBe(contentsBefore);
    expect(useSettingsStore.getState().settings).toEqual(SETTINGS);
  });

  it('says the backup could not be saved when the transaction fails', async () => {
    const backup = parseBackup(JSON.stringify(good));
    vi.spyOn(db, 'transaction').mockRejectedValueOnce(new Error('quota') as never);
    await expect(restoreBackup(backup)).rejects.toThrow("The backup couldn't be saved. Nothing was changed.");
    // A retry once storage works again succeeds.
    await expect(restoreBackup(backup)).resolves.toBeUndefined();
    expect(fs().tree).toBe(backup.tree);
  });
});
