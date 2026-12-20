import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { registry } from '../../core/applications/registry';
import { useFsStore } from '../../core/filesystem/fsStore';
import { ROOT } from '../../core/filesystem/tree';
import { useNotificationStore } from '../../core/notifications/notificationStore';
import { db } from '../../core/persistence/db';
import { useWindowStore } from '../../core/windows/windowStore';
import { DESKTOP_ITEMS } from '../../shell/Desktop/desktopItems';
import { parseProfile, PROFILE } from '../../portfolio/profile';
import { APPS, registerApps } from '..';
import { welcomeManifest } from './manifest';
import { Welcome, WelcomeContent } from './Welcome';

registerApps();

beforeEach(async () => {
  await Promise.all([db.kv.clear(), db.nodes.clear(), db.contents.clear()]);
  useFsStore.setState({ tree: {}, status: 'loading' });
  await useFsStore.getState().load();
  useWindowStore.setState({ windows: [], nextZ: 1, nextId: 1 });
  useNotificationStore.getState().clear();
});

describe('Welcome', () => {
  it('is registered, single-instance, and on the desktop', () => {
    expect(APPS).toContain(welcomeManifest);
    expect(registry.get('welcome')).toBe(welcomeManifest);
    expect(welcomeManifest.singleInstance).toBe(true);
    expect(DESKTOP_ITEMS).toContainEqual(expect.objectContaining({ id: 'welcome', appId: 'welcome' }));
    const store = useWindowStore.getState();
    const first = store.open('welcome');
    expect(useWindowStore.getState().open('welcome')).toBe(first);
  });

  it('shows the portfolio owner, the figures and the photo from the site itself', () => {
    render(<Welcome />);
    expect(screen.getByRole('heading', { name: PROFILE.name })).toBeInTheDocument();
    expect(screen.getByText('I wire robots together, then make them think.')).toBeInTheDocument();
    const stats = screen.getByRole('list', { name: 'At a glance' });
    expect(within(stats).getAllByRole('listitem')).toHaveLength(4);
    const photo = screen.getByRole('img', { name: PROFILE.name });
    expect(photo.getAttribute('src')).toBe(`${import.meta.env.BASE_URL}portfolio/photo.jpg`);
  });

  it('opens every link in a new tab without an opener or referrer, and only https: or mailto:', () => {
    render(<Welcome />);
    const links = screen.getAllByRole('link');
    expect(links.map((l) => l.textContent)).toEqual(expect.arrayContaining(['LinkedIn', 'GitHub', 'Email', 'Simple view', 'DalLegs poster']));
    for (const a of links) {
      expect(a).toHaveAttribute('target', '_blank');
      expect(a).toHaveAttribute('rel', 'noopener noreferrer');
      expect(a.getAttribute('href')).toMatch(/^(https:\/\/|mailto:)/);
    }
    expect(screen.getByRole('link', { name: 'Simple view' })).toHaveAttribute('href', 'https://jaimiese.github.io/JaimiePort/');
  });

  it('never renders a link with another scheme, even if one gets into the profile', () => {
    const profile = { ...parseProfile({ name: 'X' }), links: [{ label: 'Evil', url: 'javascript:alert(1)' }, { label: 'Data', url: 'data:text/html,x' }, { label: 'Fine', url: 'https://example.com/' }] };
    render(<WelcomeContent profile={profile} />);
    expect(screen.queryByRole('link', { name: 'Evil' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Data' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Fine' })).toHaveAttribute('href', 'https://example.com/');
  });

  it('opens the Portfolio folder in Finder, or says it can\'t be found', async () => {
    const user = userEvent.setup();
    render(<Welcome />);
    await user.click(screen.getByRole('button', { name: 'Open Portfolio Folder' }));
    expect(useNotificationStore.getState().notices.map((n) => n.message)).toEqual(['The Portfolio folder can\'t be found.']);
    const id = await useFsStore.getState().createFolder(ROOT, 'Portfolio');
    await user.click(screen.getByRole('button', { name: 'Open Portfolio Folder' }));
    expect(useWindowStore.getState().windows.filter((w) => w.appId === 'finder').map((w) => w.data.folderId)).toEqual([id]);
    await user.click(screen.getByRole('button', { name: 'Open Portfolio Folder' }));
    expect(useWindowStore.getState().windows.filter((w) => w.appId === 'finder')).toHaveLength(1);
  });

  it('makes Take the Tour the default button, and it opens the Tour', async () => {
    const user = userEvent.setup();
    render(<Welcome />);
    const tour = screen.getByRole('button', { name: 'Take the Tour' });
    expect(tour).toHaveClass('s7-button--default');
    expect(screen.getByRole('button', { name: 'Open Portfolio Folder' })).not.toHaveClass('s7-button--default');
    await user.click(tour);
    expect(useWindowStore.getState().windows.map((w) => w.appId)).toEqual(['tour']);
  });

  it('shows a card for each project, featured first, named for the project', () => {
    render(<Welcome />);
    const cards = within(screen.getByRole('region', { name: 'Projects' })).getAllByRole('button');
    expect(cards.map((c) => c.getAttribute('aria-label'))).toEqual(PROFILE.projects.map((p) => p.name));
    const lite3 = screen.getByRole('button', { name: 'Lite3 Autonomous Rescue Robot' });
    expect(lite3).toHaveAccessibleDescription(expect.stringContaining('SUTD Legged Robot Challenge 2026'));
  });

  it('opens a project\'s Read Me and cover from its card', async () => {
    const user = userEvent.setup();
    const portfolio = await useFsStore.getState().createFolder(ROOT, 'Portfolio');
    const projects = await useFsStore.getState().createFolder(portfolio, 'Projects');
    const robot = await useFsStore.getState().createFolder(projects, 'Robot');
    const readMe = await useFsStore.getState().addFile(robot, 'Read Me.txt', new TextEncoder().encode('Robot\n'));
    const cover = await useFsStore.getState().addFile(robot, 'robot.png', new TextEncoder().encode('x'));
    const profile = { ...parseProfile({ name: 'X' }), projects: [{ name: 'Robot', folder: 'Robot', blurb: 'Walks.', meta: 'Class', cover: 'robot.png', video: '' }] };
    render(<WelcomeContent profile={profile} />);
    await user.click(screen.getByRole('button', { name: 'Robot' }));
    expect(useWindowStore.getState().windows.map((w) => [w.appId, w.data.fileId])).toEqual([['text-editor', readMe], ['image-viewer', cover]]);
  });

  it('says so when a card\'s project can\'t be found', async () => {
    const user = userEvent.setup();
    render(<Welcome />);
    await user.click(screen.getByRole('button', { name: 'DalLegs' }));
    expect(useNotificationStore.getState().notices.map((n) => n.message)).toEqual(['The Portfolio folder can\'t be found.']);
    expect(useWindowStore.getState().windows).toEqual([]);
  });
});
