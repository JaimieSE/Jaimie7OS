import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { registry } from '../../core/applications/registry';
import { useFsStore } from '../../core/filesystem/fsStore';
import { ROOT } from '../../core/filesystem/tree';
import { db } from '../../core/persistence/db';
import { DEFAULT_SETTINGS } from '../../core/settings/settings';
import { useSettingsStore } from '../../core/settings/settingsStore';
import { useWindowStore } from '../../core/windows/windowStore';
import { Desktop } from '../../shell/Desktop/Desktop';
import { useDesktopStore } from '../../shell/Desktop/desktopStore';
import { useAlertStore } from '../../shell/Dialogs/alertStore';
import { registerApps } from '..';

registerApps();

/** A short silent 8 kHz mono 8-bit PCM WAV. */
function wav(samples = 800): Uint8Array<ArrayBuffer> {
  const b = new Uint8Array(44 + samples);
  const v = new DataView(b.buffer);
  const str = (at: number, s: string) => [...s].forEach((c, i) => v.setUint8(at + i, c.charCodeAt(0)));
  str(0, 'RIFF');
  v.setUint32(4, 36 + samples, true);
  str(8, 'WAVE');
  str(12, 'fmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, 8000, true);
  v.setUint32(28, 8000, true);
  v.setUint16(32, 1, true);
  v.setUint16(34, 8, true);
  str(36, 'data');
  v.setUint32(40, samples, true);
  b.fill(128, 44);
  return b;
}

const fs = () => useFsStore.getState();
let urls = 0;
const open = (fileId: unknown) => useWindowStore.getState().open('music-player', { fileId });
const audio = () => document.querySelector('audio')!;

beforeEach(async () => {
  urls = 0;
  URL.createObjectURL = vi.fn(() => `blob:http://localhost/${++urls}`);
  URL.revokeObjectURL = vi.fn();
  // jsdom has no media playback: play and pause just fire their events.
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(function (this: HTMLMediaElement) {
    this.dispatchEvent(new Event('play'));
    return Promise.resolve();
  });
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(function (this: HTMLMediaElement) {
    this.dispatchEvent(new Event('pause'));
  });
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
  cleanup(); // unmount while play and pause are still stubbed
  vi.restoreAllMocks();
});

describe('registration', () => {
  it('is registered, fixed in size, and opens audio files', () => {
    const app = registry.get('music-player');
    expect(app?.name).toBe('Music Player');
    expect(app?.window.resizable).toBe(false);
    expect(registry.forFile('song.MP3')?.id).toBe('music-player');
    expect(registry.forFile('take.flac')?.id).toBe('music-player');
    expect(registry.forFile('photo.JPG')?.id).not.toBe('music-player');
  });
});

describe('Music Player', () => {
  it('loads a stored sound into an <audio> element without playing it', async () => {
    const id = await fs().addFile(ROOT, 'beep.wav', wav());
    open(id);
    render(<Desktop />);
    expect(await screen.findByRole('button', { name: 'Play' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'beep.wav' })).toBeInTheDocument();
    expect(audio()).toHaveAttribute('src', 'blob:http://localhost/1');
    expect(audio().autoplay).toBe(false);
    expect(HTMLMediaElement.prototype.play).not.toHaveBeenCalled();
    expect((vi.mocked(URL.createObjectURL).mock.calls[0]![0] as Blob).type).toBe('audio/wav');
    expect(screen.getByRole('slider', { name: 'Position' })).toBeDisabled();
    expect(screen.getByRole('slider', { name: 'Volume' })).toHaveValue('100');
  });

  it('toggles Play and Pause, shows the times, and Stop rewinds', async () => {
    const user = userEvent.setup();
    const id = await fs().addFile(ROOT, 'beep.wav', wav());
    open(id);
    render(<Desktop />);
    await user.click(await screen.findByRole('button', { name: 'Play' }));
    expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(1);
    const pause = screen.getByRole('button', { name: 'Pause' });

    Object.defineProperty(audio(), 'duration', { value: 75.4, configurable: true });
    fireEvent(audio(), new Event('loadedmetadata'));
    audio().currentTime = 12.7;
    fireEvent(audio(), new Event('timeupdate'));
    expect(screen.getByLabelText('Total time')).toHaveTextContent('1:15');
    expect(screen.getByLabelText('Elapsed time')).toHaveTextContent('0:12');
    expect(screen.getByRole('slider', { name: 'Position' })).toBeEnabled();

    await user.click(pause);
    expect(screen.getByRole('button', { name: 'Play' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Stop' }));
    expect(audio().currentTime).toBe(0);
    expect(screen.getByLabelText('Elapsed time')).toHaveTextContent('0:00');
  });

  it('seeks with the Position slider and sets the volume', async () => {
    const id = await fs().addFile(ROOT, 'beep.wav', wav());
    open(id);
    render(<Desktop />);
    await screen.findByRole('button', { name: 'Play' });
    Object.defineProperty(audio(), 'duration', { value: 60, configurable: true });
    fireEvent(audio(), new Event('durationchange'));
    fireEvent.change(screen.getByRole('slider', { name: 'Position' }), { target: { value: '30' } });
    expect(audio().currentTime).toBe(30);
    expect(screen.getByLabelText('Elapsed time')).toHaveTextContent('0:30');
    fireEvent.change(screen.getByRole('slider', { name: 'Volume' }), { target: { value: '40' } });
    expect(audio().volume).toBeCloseTo(0.4);
  });

  it('pauses and revokes the URL when the window closes', async () => {
    const user = userEvent.setup();
    const id = await fs().addFile(ROOT, 'beep.wav', wav());
    const winId = open(id)!;
    render(<Desktop />);
    await user.click(await screen.findByRole('button', { name: 'Play' }));
    vi.mocked(HTMLMediaElement.prototype.pause).mockClear();
    act(() => useWindowStore.getState().close(winId));
    expect(HTMLMediaElement.prototype.pause).toHaveBeenCalled();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:http://localhost/1');
  });

  it('follows a rename in the title', async () => {
    const id = await fs().addFile(ROOT, 'beep.wav', wav());
    open(id);
    render(<Desktop />);
    await screen.findByRole('button', { name: 'Play' });
    await act(() => fs().rename(id, 'boop.wav'));
    expect(screen.getByRole('region', { name: 'boop.wav' })).toBeInTheDocument();
  });

  it('says the sound can\'t be played when the audio element fails', async () => {
    const id = await fs().addFile(ROOT, 'beep.wav', wav());
    open(id);
    render(<Desktop />);
    await screen.findByRole('button', { name: 'Play' });
    fireEvent.error(audio());
    expect(screen.getByText("This sound can't be played.")).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Play' })).not.toBeInTheDocument();
  });

  it('says the sound can\'t be played when play() is refused', async () => {
    const user = userEvent.setup();
    vi.mocked(HTMLMediaElement.prototype.play).mockRejectedValue(new DOMException('no', 'NotSupportedError'));
    const id = await fs().addFile(ROOT, 'beep.wav', wav());
    open(id);
    render(<Desktop />);
    await user.click(await screen.findByRole('button', { name: 'Play' }));
    expect(await screen.findByText("This sound can't be played.")).toBeInTheDocument();
  });

  it('refuses a text file with an audio name', async () => {
    const id = await fs().addFile(ROOT, 'x.mp3', new TextEncoder().encode('la la la'));
    open(id);
    render(<Desktop />);
    expect(screen.getByText('"x.mp3" isn\'t a sound this application can open.')).toBeInTheDocument();
    expect(document.querySelector('audio')).toBeNull();
    expect(URL.createObjectURL).not.toHaveBeenCalled();
  });

  it.each([
    ['a missing file', '0f8fad5b-d9cb-469f-a165-70867728950e'],
    ['a malformed id', 42],
  ])('says the sound can\'t be found for %s', (_, fileId) => {
    open(fileId);
    render(<Desktop />);
    expect(screen.getByText("This sound can't be found.")).toBeInTheDocument();
  });
});
