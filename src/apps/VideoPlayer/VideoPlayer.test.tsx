import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { registry } from '../../core/applications/registry';
import { useFsStore } from '../../core/filesystem/fsStore';
import { ROOT } from '../../core/filesystem/tree';
import { db } from '../../core/persistence/db';
import { DEFAULT_SETTINGS } from '../../core/settings/settings';
import { useSettingsStore } from '../../core/settings/settingsStore';
import { useWindowStore } from '../../core/windows/windowStore';
import { Desktop } from '../../shell/Desktop/Desktop';
import { useDesktopStore } from '../../shell/Desktop/desktopStore';
import { useAlertStore } from '../../core/dialogs/alertStore';
import { APPS, registerApps } from '..';
import { videoPlayerManifest } from './manifest';

registerApps();

/** Just an MP4 'ftyp' box: enough for format detection, not a playable stream (jsdom can't play video anyway). */
function mp4Header(): Uint8Array<ArrayBuffer> {
  const b = new Uint8Array(24);
  const v = new DataView(b.buffer);
  v.setUint32(0, 24);
  [...'ftypisom'].forEach((c, i) => v.setUint8(4 + i, c.charCodeAt(0)));
  [...'isomavc1'].forEach((c, i) => v.setUint8(16 + i, c.charCodeAt(0)));
  return b;
}

const fs = () => useFsStore.getState();
let urls = 0;
const open = (fileId: unknown) => useWindowStore.getState().open('video-player', { fileId });
const video = () => document.querySelector('video')!;

beforeEach(async () => {
  urls = 0;
  URL.createObjectURL = vi.fn(() => `blob:http://localhost/${++urls}`);
  URL.revokeObjectURL = vi.fn();
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
  await db.delete();
  await db.open();
  useFsStore.setState({ tree: {}, status: 'loading' });
  await fs().load();
  useWindowStore.setState({ windows: [], nextZ: 1, nextId: 1 });
  useDesktopStore.setState({ selectedIcon: null, contextMenu: null, phase: 'running' });
  useAlertStore.setState({ alert: null });
  useSettingsStore.setState({ settings: { ...DEFAULT_SETTINGS, menuBlinks: 0 }, storage: 'ok' });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('registration', () => {
  it('is registered, resizable, and opens MP4 files', () => {
    expect(APPS).toContain(videoPlayerManifest);
    const app = registry.get('video-player');
    expect(app?.name).toBe('Video Player');
    expect(app?.window.resizable).toBe(true);
    expect(registry.forFile('clip.MP4')?.id).toBe('video-player');
    expect(registry.forFile('song.mp3')?.id).not.toBe('video-player');
  });
});

describe('Video Player', () => {
  it('loads a stored MP4 into a <video> with native controls and does not autoplay', async () => {
    const id = await fs().addFile(ROOT, 'clip.mp4', mp4Header());
    open(id);
    render(<Desktop />);
    const v = await screen.findByLabelText('clip.mp4', { selector: 'video' });
    expect(v).toHaveAttribute('src', 'blob:http://localhost/1');
    expect(v).toHaveAttribute('controls');
    expect(v).toHaveAttribute('playsinline');
    expect(v).toHaveAttribute('preload', 'metadata');
    expect((v as HTMLVideoElement).autoplay).toBe(false);
    expect(HTMLMediaElement.prototype.play).not.toHaveBeenCalled();
    expect((vi.mocked(URL.createObjectURL).mock.calls[0]![0] as Blob).type).toBe('video/mp4');
    expect(screen.getByRole('region', { name: 'clip.mp4' })).toBeInTheDocument();
  });

  it('pauses and revokes the URL when the window closes', async () => {
    const id = await fs().addFile(ROOT, 'clip.mp4', mp4Header());
    const winId = open(id)!;
    render(<Desktop />);
    await screen.findByLabelText('clip.mp4', { selector: 'video' });
    act(() => useWindowStore.getState().close(winId));
    expect(HTMLMediaElement.prototype.pause).toHaveBeenCalled();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:http://localhost/1');
  });

  it('follows a rename in the title and the video\'s name', async () => {
    const id = await fs().addFile(ROOT, 'clip.mp4', mp4Header());
    open(id);
    render(<Desktop />);
    await screen.findByLabelText('clip.mp4', { selector: 'video' });
    await act(() => fs().rename(id, 'film.mp4'));
    expect(screen.getByRole('region', { name: 'film.mp4' })).toBeInTheDocument();
    expect(screen.getByLabelText('film.mp4', { selector: 'video' })).toBeInTheDocument();
  });

  it('says the video can\'t be played when the video element fails', async () => {
    const id = await fs().addFile(ROOT, 'clip.mp4', mp4Header());
    open(id);
    render(<Desktop />);
    await screen.findByLabelText('clip.mp4', { selector: 'video' });
    fireEvent.error(video());
    expect(screen.getByText("This video can't be played.")).toBeInTheDocument();
    expect(document.querySelector('video')).toBeNull();
  });

  it('refuses a text file with a video name', async () => {
    const id = await fs().addFile(ROOT, 'x.mp4', new TextEncoder().encode('not a film'));
    open(id);
    render(<Desktop />);
    expect(screen.getByText('"x.mp4" isn\'t a video this application can open.')).toBeInTheDocument();
    expect(document.querySelector('video')).toBeNull();
    expect(URL.createObjectURL).not.toHaveBeenCalled();
  });

  it.each([
    ['a missing file', '0f8fad5b-d9cb-469f-a165-70867728950e'],
    ['a malformed id', 42],
  ])('says the video can\'t be found for %s', (_, fileId) => {
    open(fileId);
    render(<Desktop />);
    expect(screen.getByText("This video can't be found.")).toBeInTheDocument();
  });
});
