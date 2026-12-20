import type { WindowData } from '../../core/applications/types';
import type { Profile } from '../../portfolio/profile';
import { projectPaths } from '../../portfolio/open';

/** One step: what the Tour window says, and what it opens (paths inside the Portfolio folder). */
export interface TourStep {
  title: string;
  body: string[];
  open: string[][];
  /** Show the profile's links (contact and Simple view). */
  links?: boolean;
}

const openNow = (extra: string) => (extra ? `Its Read Me and ${extra} are open now.` : 'Its Read Me is open now.');

/** The steps for this profile. Project steps are left out if the profile has no projects. */
export function tourSteps(profile: Profile): TourStep[] {
  const [featured, next, ...rest] = profile.projects;
  const first = profile.name.split(' ')[0] ?? '';
  const steps: TourStep[] = [
    {
      title: 'Welcome',
      body: [
        `Hi${first ? `, I'm ${first}` : ''}. This tour opens my work for you, one window at a time.`,
        'Double-click an icon to open it. Drag a window by its title bar. Click the box at its top left to close it.',
      ],
      open: [],
    },
  ];
  if (featured) {
    steps.push({
      title: featured.name,
      body: [featured.meta, featured.blurb, openNow(featured.video ? 'a video' : featured.cover ? 'a picture' : '')].filter(Boolean),
      open: projectPaths({ ...featured, cover: featured.video ? '' : featured.cover }),
    });
  }
  if (next) {
    const more = rest.map((p) => p.name);
    steps.push({
      title: next.name,
      body: [
        next.meta,
        next.blurb,
        openNow(next.cover ? 'a picture' : ''),
        more.length ? `More projects, such as ${more.slice(0, 2).join(' and ')}, are in the Welcome window and the Projects folder.` : '',
      ].filter(Boolean),
      open: projectPaths({ ...next, video: '' }),
    });
  }
  steps.push(
    {
      title: 'About me',
      body: [profile.headline, 'About Me, Skills and Experience are open now.'].filter(Boolean),
      open: [['About Me.txt'], ['Skills.txt'], ['Experience.txt']],
    },
    {
      title: 'Where it all lives',
      body: [
        'Everything is in Seven HD, in the Portfolio folder, open now. Double-click a folder or file to open it.',
        'If something goes missing, Restore Portfolio in Welcome brings back a fresh copy.',
      ],
      open: [[]],
    },
    {
      title: 'Say hello',
      body: [profile.lookingFor, 'Simple view is the same portfolio as a plain web page.'].filter(Boolean),
      open: [],
      links: true,
    },
  );
  return steps;
}

/** A window the Tour opened: its id and the file or folder it shows, so a reused id isn't mistaken for it. */
export interface Opened { id: string; ref: string }
export const MAX_OPENED = 8;

export interface TourState { step: number; opened: Opened[]; placed: boolean }

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const shortString = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length <= 100;

/** The Tour's window data, checked: a step outside 0..count-1 means the first, bad entries are dropped. */
export function tourState(data: WindowData, count: number): TourState {
  const step = typeof data.step === 'number' && Number.isInteger(data.step) && data.step >= 0 && data.step < count ? data.step : 0;
  const opened = Array.isArray(data.opened)
    ? data.opened
        .filter(isRecord)
        .filter((o) => shortString(o.id) && shortString(o.ref))
        .map((o) => ({ id: o.id as string, ref: o.ref as string }))
        .slice(0, MAX_OPENED)
    : [];
  return { step, opened, placed: data.placed === true };
}

/** The file or folder a window shows, if any. */
export function refOf(data: WindowData): string | null {
  if (typeof data.fileId === 'string') return data.fileId;
  if (typeof data.folderId === 'string') return data.folderId;
  return null;
}
