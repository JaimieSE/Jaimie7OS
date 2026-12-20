import { registerApps } from '../apps';
import { useFsStore } from '../core/filesystem/fsStore';
import { ROOT } from '../core/filesystem/tree';
import { useNotificationStore } from '../core/notifications/notificationStore';
import { db } from '../core/persistence/db';
import { MENU_BAR_HEIGHT } from '../core/windows/geometry';
import { useWindowStore } from '../core/windows/windowStore';
import manifestJson from '../../public/portfolio/manifest.json';
import { findPortfolioItem, openPortfolioItem, openPortfolioItems, openProject, projectPaths, tilePositions } from './open';
import { PROFILE, type Project } from './profile';

registerApps();

const fs = () => useFsStore.getState();
const windows = () => useWindowStore.getState().windows;
const notices = () => useNotificationStore.getState().notices.map((n) => n.message);
const enc = (s: string) => new TextEncoder().encode(s);

const ROBOT: Project = { name: 'Robot', folder: 'Robot', blurb: 'A robot.', meta: 'Class', cover: 'robot.png', video: '' };
let ids: Record<string, string>;

/** Seven HD > Portfolio > Projects > Robot > Read Me.txt, robot.png; Portfolio > About Me.txt. */
async function seed() {
  const portfolio = await fs().createFolder(ROOT, 'Portfolio');
  const projects = await fs().createFolder(portfolio, 'Projects');
  const robot = await fs().createFolder(projects, 'Robot');
  const readMe = await fs().addFile(robot, 'Read Me.txt', enc('Robot\n'));
  const picture = await fs().addFile(robot, 'robot.png', enc('not really a picture'));
  const about = await fs().addFile(portfolio, 'About Me.txt', enc('Hi.\n'));
  ids = { portfolio, projects, robot, readMe, picture, about };
}

beforeEach(async () => {
  await Promise.all([db.kv.clear(), db.nodes.clear(), db.contents.clear()]);
  useFsStore.setState({ tree: {}, status: 'loading' });
  await fs().load();
  useWindowStore.setState({ windows: [], nextZ: 1, nextId: 1, currentDesktop: 1 });
  useNotificationStore.getState().clear();
});

describe('findPortfolioItem', () => {
  it('finds items by name, ignoring case; [] is the folder itself', async () => {
    await seed();
    expect(findPortfolioItem([])?.id).toBe(ids.portfolio);
    expect(findPortfolioItem(['projects', 'ROBOT', 'read me.txt'])?.id).toBe(ids.readMe);
    expect(findPortfolioItem(['About Me.txt'])?.id).toBe(ids.about);
  });

  it.each([[['Nope']], [['About Me.txt', 'x']], [['..']], [['a/b']], [['']], [['bad\u0000']], [Array(20).fill('Projects')]])('finds nothing at %j', async (path) => {
    await seed();
    expect(findPortfolioItem(path)).toBeUndefined();
  });

  it('finds nothing without a Portfolio folder', () => {
    expect(findPortfolioItem([])).toBeUndefined();
  });
});

describe('openPortfolioItem', () => {
  it('opens folders in Finder and files in their app, once', async () => {
    await seed();
    const folder = openPortfolioItem(['Projects']);
    const text = openPortfolioItem(['Projects', 'Robot', 'Read Me.txt']);
    const picture = openPortfolioItem(['Projects', 'Robot', 'robot.png']);
    expect(windows().map((w) => [w.id, w.appId, w.data])).toEqual([
      [folder, 'finder', { folderId: ids.projects }],
      [text, 'text-editor', { fileId: ids.readMe }],
      [picture, 'image-viewer', { fileId: ids.picture }],
    ]);
    // Asking again brings the same window forward.
    expect(openPortfolioItem(['projects', 'robot', 'read me.txt'])).toBe(text);
    expect(openPortfolioItem(['Projects'])).toBe(folder);
    expect(windows()).toHaveLength(3);
  });

  it('says what can\'t be found and suggests Restore Portfolio', async () => {
    expect(openPortfolioItem(['About Me.txt'])).toBeNull();
    await seed();
    expect(openPortfolioItem(['Projects', 'Gone.txt'])).toBeNull();
    expect(notices()).toEqual(['The Portfolio folder can\'t be found.', '"Gone.txt" can\'t be found in the Portfolio folder.']);
    expect(useNotificationStore.getState().notices.every((n) => n.detail?.includes('Restore Portfolio'))).toBe(true);
    expect(windows()).toEqual([]);
  });

  it('says so when no app opens the file', async () => {
    await seed();
    await fs().addFile(ids.portfolio!, 'notes.xyz', enc('x'));
    expect(openPortfolioItem(['notes.xyz'])).toBeNull();
    expect(notices()).toEqual(['There\'s no application that can open "notes.xyz".']);
  });
});

describe('openPortfolioItems and openProject', () => {
  it('opens a project\'s Read Me and cover side by side, returning only new windows', async () => {
    await seed();
    const already = openPortfolioItem(['Projects', 'Robot', 'Read Me.txt']);
    const opened = openProject(ROBOT);
    expect(opened).toHaveLength(1);
    expect(opened).not.toContain(already);
    expect(windows().find((w) => w.id === opened[0])).toMatchObject({ appId: 'image-viewer', x: 16, y: MENU_BAR_HEIGHT + 16 });
  });

  it('gives one message, not one per item, when the Portfolio folder is gone', () => {
    expect(openPortfolioItems([['A.txt'], ['B.txt'], ['C.txt']])).toEqual([]);
    expect(notices()).toEqual(['The Portfolio folder can\'t be found.']);
    expect(openPortfolioItems([])).toEqual([]);
  });

  it('lists the Read Me, cover and video of a project', () => {
    expect(projectPaths(ROBOT)).toEqual([['Projects', 'Robot', 'Read Me.txt'], ['Projects', 'Robot', 'robot.png']]);
    expect(projectPaths({ ...ROBOT, cover: '', video: 'v.mp4' })).toEqual([['Projects', 'Robot', 'Read Me.txt'], ['Projects', 'Robot', 'v.mp4']]);
  });

  it('every shipped project names files the shipped portfolio has', () => {
    const shipped = new Set(manifestJson.items.map((i) => i.path.join('/')));
    expect(PROFILE.projects.length).toBeGreaterThan(0);
    for (const p of PROFILE.projects) for (const path of projectPaths(p)) expect(shipped).toContain(path.join('/'));
  });
});

describe('tilePositions', () => {
  const vp = { width: 1000, height: 700 };
  it('puts windows side by side from the top left', () => {
    expect(tilePositions([{ width: 400, height: 300 }, { width: 300, height: 300 }], vp)).toEqual([
      { x: 16, y: MENU_BAR_HEIGHT + 16 },
      { x: 428, y: MENU_BAR_HEIGHT + 16 },
    ]);
  });
  it('cascades a window that doesn\'t fit beside the last', () => {
    expect(tilePositions([{ width: 600, height: 300 }, { width: 600, height: 300 }], vp)).toEqual([
      { x: 16, y: MENU_BAR_HEIGHT + 16 },
      { x: 40, y: MENU_BAR_HEIGHT + 40 },
    ]);
  });
  it('handles nothing and a tiny screen', () => {
    expect(tilePositions([], vp)).toEqual([]);
    expect(tilePositions([{ width: 400, height: 300 }], { width: 200, height: 200 })).toEqual([{ x: 16, y: MENU_BAR_HEIGHT + 16 }]);
  });
});
