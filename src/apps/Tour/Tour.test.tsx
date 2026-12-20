import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useCallback } from 'react';
import { registry } from '../../core/applications/registry';
import type { WindowData } from '../../core/applications/types';
import { useFsStore } from '../../core/filesystem/fsStore';
import { ROOT } from '../../core/filesystem/tree';
import { useNotificationStore } from '../../core/notifications/notificationStore';
import { db } from '../../core/persistence/db';
import { selectActiveWindow, useWindowStore } from '../../core/windows/windowStore';
import { parseProfile, PROFILE, type Profile } from '../../portfolio/profile';
import { DESKTOP_ITEMS } from '../../shell/Desktop/desktopItems';
import { APPS, registerApps } from '..';
import { tourManifest } from './manifest';
import { TourContent } from './Tour';
import { MAX_OPENED, tourState, tourSteps } from './tourSteps';

registerApps();

const fs = () => useFsStore.getState();
const windows = () => useWindowStore.getState().windows;
const enc = (s: string) => new TextEncoder().encode(s);

const PROFILE_FIXTURE: Profile = {
  ...parseProfile({
    name: 'Sam Lee',
    headline: 'I build robots.',
    lookingFor: 'Looking for work.',
    links: [{ label: 'GitHub', url: 'https://github.com/example' }, { label: 'Evil', url: 'javascript:alert(1)' }],
    simpleView: { label: 'Simple view', url: 'https://example.com/' },
  }),
  projects: [
    { name: 'Robot', folder: 'Robot', blurb: 'A robot that walks.', meta: 'Class 1', cover: 'robot.png', video: 'run.mp4' },
    { name: 'Arm', folder: 'Arm', blurb: 'An arm.', meta: 'Class 2', cover: 'arm.png', video: '' },
  ],
};

let ids: Record<string, string>;

async function seed() {
  const portfolio = await fs().createFolder(ROOT, 'Portfolio');
  const projects = await fs().createFolder(portfolio, 'Projects');
  const robot = await fs().createFolder(projects, 'Robot');
  const arm = await fs().createFolder(projects, 'Arm');
  ids = {
    portfolio,
    robotReadMe: await fs().addFile(robot, 'Read Me.txt', enc('Robot\n')),
    robotPicture: await fs().addFile(robot, 'robot.png', enc('x')),
    robotVideo: await fs().addFile(robot, 'run.mp4', enc('x')),
    armReadMe: await fs().addFile(arm, 'Read Me.txt', enc('Arm\n')),
    armPicture: await fs().addFile(arm, 'arm.png', enc('x')),
    about: await fs().addFile(portfolio, 'About Me.txt', enc('Hi\n')),
    skills: await fs().addFile(portfolio, 'Skills.txt', enc('Skills\n')),
    experience: await fs().addFile(portfolio, 'Experience.txt', enc('Work\n')),
  };
}

const NO_DATA: WindowData = {};

/** The Tour as the shell shows it: its data comes from the window store. */
function Harness({ id, profile = PROFILE_FIXTURE }: { id: string; profile?: Profile }) {
  const data = useWindowStore((s) => s.windows.find((w) => w.id === id)?.data ?? NO_DATA);
  const setData = useCallback((patch: WindowData) => useWindowStore.getState().setData(id, patch), [id]);
  return <TourContent windowId={id} data={data} setData={setData} profile={profile} />;
}

function openTour(data: WindowData = {}) {
  const id = useWindowStore.getState().open('tour', data)!;
  render(<Harness id={id} />);
  return id;
}

/** What the windows other than the Tour show: [app, file or folder id]. */
const others = (tourId: string) => windows().filter((w) => w.id !== tourId).map((w) => [w.appId, w.data.fileId ?? w.data.folderId]);

beforeEach(async () => {
  await Promise.all([db.kv.clear(), db.nodes.clear(), db.contents.clear()]);
  useFsStore.setState({ tree: {}, status: 'loading' });
  await fs().load();
  useWindowStore.setState({ windows: [], nextZ: 1, nextId: 1, currentDesktop: 1 });
  useNotificationStore.getState().clear();
});

describe('Tour', () => {
  it('is registered, single-instance, with its own icon on the desktop', () => {
    expect(APPS).toContain(tourManifest);
    expect(registry.get('tour')).toBe(tourManifest);
    expect(tourManifest.singleInstance).toBe(true);
    expect(DESKTOP_ITEMS).toContainEqual(expect.objectContaining({ id: 'tour', appId: 'tour', icon: 'tour' }));
    const first = useWindowStore.getState().open('tour');
    expect(useWindowStore.getState().open('tour')).toBe(first);
  });

  it('forgets the windows it opened when it is reopened on another visit', () => {
    expect(tourManifest.restoreData?.({ step: 2, placed: true, opened: [{ id: 'win-3', ref: 'x' }] })).toEqual({ step: 2, placed: true, opened: [] });
  });

  it('moves itself to the bottom right once, clear of the desktop icons', () => {
    const id = openTour();
    const w = windows().find((x) => x.id === id)!;
    expect(w.x + w.width).toBe(window.innerWidth - 96);
    expect(w.y + w.height).toBe(window.innerHeight - 12);
    expect(w.data.placed).toBe(true);
  });

  it('steps through, opening real windows and closing the last step\'s', async () => {
    await seed();
    const user = userEvent.setup();
    const id = openTour();
    expect(screen.getByRole('heading', { name: 'Welcome' })).toBeInTheDocument();
    expect(screen.getByText('Step 1 of 6')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Back' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Next' })).toHaveFocus();
    expect(others(id)).toEqual([]);

    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByRole('heading', { name: 'Robot' })).toBeInTheDocument();
    expect(screen.getByText('Step 2 of 6')).toBeInTheDocument();
    expect(screen.getByText('A robot that walks.')).toBeInTheDocument();
    expect(others(id)).toEqual([['text-editor', ids.robotReadMe], ['video-player', ids.robotVideo]]);
    // The Tour stays in front, with Next focused.
    expect(selectActiveWindow(useWindowStore.getState())?.id).toBe(id);
    expect(screen.getByRole('button', { name: 'Next' })).toHaveFocus();

    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByRole('heading', { name: 'Arm' })).toBeInTheDocument();
    expect(others(id)).toEqual([['text-editor', ids.armReadMe], ['image-viewer', ids.armPicture]]);

    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByRole('heading', { name: 'About me' })).toBeInTheDocument();
    expect(others(id)).toEqual([['text-editor', ids.about], ['text-editor', ids.skills], ['text-editor', ids.experience]]);

    await user.click(screen.getByRole('button', { name: 'Back' }));
    expect(screen.getByText('Step 3 of 6')).toBeInTheDocument();
    expect(others(id)).toEqual([['text-editor', ids.armReadMe], ['image-viewer', ids.armPicture]]);

    await user.click(screen.getByRole('button', { name: 'Next' }));
    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByRole('heading', { name: 'Where it all lives' })).toBeInTheDocument();
    expect(others(id)).toEqual([['finder', ids.portfolio]]);

    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByText('Step 6 of 6')).toBeInTheDocument();
    expect(others(id)).toEqual([]);
    const links = within(screen.getByRole('list', { name: 'Links' })).getAllByRole('link');
    expect(links.map((l) => l.textContent)).toEqual(['GitHub', 'Simple view']);
    for (const a of links) expect(a).toHaveAttribute('rel', 'noopener noreferrer');

    await user.click(screen.getByRole('button', { name: 'Done' }));
    expect(windows()).toEqual([]);
  });

  it('leaves alone windows the visitor already had, edited, or that now show something else', async () => {
    await seed();
    const user = userEvent.setup();
    const store = useWindowStore.getState();
    const mine = store.open('text-editor', { fileId: ids.robotReadMe })!;
    const id = openTour();
    await user.click(screen.getByRole('button', { name: 'Next' }));
    // The visitor's Read Me came forward but isn't the Tour's to close; the video is.
    const tracked = windows().find((w) => w.id === id)!.data.opened;
    expect(tracked).toEqual([{ id: expect.any(String), ref: ids.robotVideo }]);
    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(windows().some((w) => w.id === mine)).toBe(true);
    expect(windows().some((w) => w.data.fileId === ids.robotVideo)).toBe(false);

    // Step 3's Read Me gets edited; its picture's window is reused for another file.
    const readMe = windows().find((w) => w.data.fileId === ids.armReadMe)!;
    const picture = windows().find((w) => w.data.fileId === ids.armPicture)!;
    store.setData(readMe.id, { dirty: true, text: 'Edited' });
    store.setData(picture.id, { fileId: ids.robotPicture });
    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(windows().some((w) => w.id === readMe.id)).toBe(true);
    expect(windows().some((w) => w.id === picture.id)).toBe(true);
  });

  it('copes with data from an earlier visit', async () => {
    await seed();
    const user = userEvent.setup();
    const stranger = useWindowStore.getState().open('text-editor', { fileId: ids.about })!;
    // An old id that now belongs to another window, and junk.
    const id = openTour({ step: 1, placed: true, opened: [{ id: stranger, ref: 'some-other-file' }, 'junk', { id: 7 }] });
    expect(screen.getByText('Step 2 of 6')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(windows().some((w) => w.id === stranger)).toBe(true);
    expect(windows().find((w) => w.id === id)!.data.step).toBe(2);
  });

  it('says once that the Portfolio folder is missing, and still steps on', async () => {
    const user = userEvent.setup();
    openTour();
    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByText('Step 2 of 6')).toBeInTheDocument();
    expect(useNotificationStore.getState().notices.map((n) => n.message)).toEqual(['The Portfolio folder can\'t be found.']);
  });
});

describe('tourState', () => {
  it.each([
    [{}, 0],
    [{ step: 3 }, 3],
    [{ step: 6 }, 0],
    [{ step: -1 }, 0],
    [{ step: 1.5 }, 0],
    [{ step: '2' }, 0],
    [{ step: Number.NaN }, 0],
  ])('reads the step from %j', (data, step) => expect(tourState(data, 6).step).toBe(step));

  it('keeps only well-formed opened entries, and not too many', () => {
    const many = Array.from({ length: 30 }, (_, i) => ({ id: `win-${i}`, ref: 'r' }));
    expect(tourState({ opened: many }, 6).opened).toHaveLength(MAX_OPENED);
    expect(tourState({ opened: [{ id: 'a', ref: 'b' }, { id: '', ref: 'b' }, { id: 'a' }, { id: 'a', ref: 'x'.repeat(500) }, null, 5] }, 6).opened).toEqual([{ id: 'a', ref: 'b' }]);
    expect(tourState({ opened: 'nope', placed: 'yes' }, 6)).toEqual({ step: 0, opened: [], placed: false });
  });
});

describe('tourSteps', () => {
  it('has six steps for the shipped profile, starting with Lite3 and its video', () => {
    const steps = tourSteps(PROFILE);
    expect(steps).toHaveLength(6);
    expect(steps[1]!.title).toBe('Lite3 Autonomous Rescue Robot');
    expect(steps[1]!.open).toEqual([
      ['Projects', 'Lite3 Autonomous Rescue Robot', 'Read Me.txt'],
      ['Projects', 'Lite3 Autonomous Rescue Robot', 'lite3-stairs.mp4'],
    ]);
    expect(steps[5]!.links).toBe(true);
  });

  it('leaves out project steps when there are no projects', () => {
    const steps = tourSteps(parseProfile({}));
    expect(steps.map((s) => s.title)).toEqual(['Welcome', 'About me', 'Where it all lives', 'Say hello']);
    expect(steps[0]!.body[0]).toBe('Hi. This tour opens my work for you, one window at a time.');
  });
});
