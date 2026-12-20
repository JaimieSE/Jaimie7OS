import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { registerApps } from '..';
import { App } from '../../App';
import { readValue } from '../../core/persistence/db';
import { useStorageStore } from '../../core/persistence/storageStore';
import { DEFAULT_SETTINGS, THEME_IDS, THEME_LABELS } from '../../core/settings/settings';
import { useSettingsStore } from '../../core/settings/settingsStore';
import { useWindowStore } from '../../core/windows/windowStore';
import { Desktop } from '../../shell/Desktop/Desktop';
import { useDesktopStore } from '../../shell/Desktop/desktopStore';
import { MenuBar } from '../../shell/MenuBar/MenuBar';
import { ControlPanels } from './ControlPanels';

registerApps();

const settings = () => useSettingsStore.getState().settings;
const saved = () => readValue('settings') as Promise<Record<string, unknown> | undefined>;

beforeEach(async () => {
  useWindowStore.setState({ windows: [], nextZ: 1, nextId: 1 });
  useSettingsStore.setState({ settings: DEFAULT_SETTINGS, storage: 'loading' });
  await useSettingsStore.getState().load();
  useSettingsStore.getState().update(DEFAULT_SETTINGS);
});

afterEach(() => {
  vi.useRealTimers();
  delete document.documentElement.dataset.theme;
});

describe('Control Panels customisation', () => {
  it('changes every new setting from the keyboard-reachable controls and saves it', async () => {
    const user = userEvent.setup();
    render(<ControlPanels />);

    await user.click(within(screen.getByRole('radiogroup', { name: 'Desktop pattern' })).getByRole('radio', { name: 'Confetti' }));
    await user.click(within(screen.getByRole('radiogroup', { name: 'Icon size' })).getByRole('radio', { name: 'Small' }));
    await user.click(within(screen.getByRole('radiogroup', { name: 'Clock format' })).getByRole('radio', { name: '24-hour' }));
    await user.click(screen.getByRole('checkbox', { name: 'Show seconds' }));

    expect(settings()).toMatchObject({ desktopPattern: 'confetti', iconSize: 'small', clockFormat: '24h', showSeconds: true, showClock: true });
    await vi.waitFor(async () => expect(await saved()).toMatchObject({ desktopPattern: 'confetti', iconSize: 'small', clockFormat: '24h', showSeconds: true }));

    await user.click(screen.getByRole('checkbox', { name: 'Show clock' }));
    expect(settings().showClock).toBe(false);
    expect(screen.getByRole('checkbox', { name: 'Show seconds' })).toBeDisabled();
    expect(screen.getByRole('radio', { name: '12-hour' })).toBeDisabled();
    await vi.waitFor(async () => expect(await saved()).toMatchObject({ showClock: false }));
  });

  it('works from the keyboard: arrow keys move between icon sizes', async () => {
    const user = userEvent.setup();
    render(<ControlPanels />);
    screen.getByRole('radio', { name: 'Large' }).focus();
    await user.keyboard('{ArrowRight}');
    expect(screen.getByRole('radio', { name: 'Small' })).toBeChecked();
    expect(settings().iconSize).toBe('small');
  });

  it('lists every desktop pattern, with the current one chosen', () => {
    render(<ControlPanels />);
    const group = screen.getByRole('radiogroup', { name: 'Desktop pattern' });
    expect(within(group).getAllByRole('radio').length).toBeGreaterThanOrEqual(14);
    expect(within(group).getByRole('radio', { name: 'Gray' })).toBeChecked();
  });
});

describe('theme', () => {
  it('lists every theme, with System 7 Classic chosen', () => {
    render(<ControlPanels />);
    const group = screen.getByRole('radiogroup', { name: 'Theme' });
    expect(within(group).getAllByRole('radio')).toHaveLength(THEME_IDS.length);
    for (const id of THEME_IDS) expect(within(group).getByRole('radio', { name: THEME_LABELS[id] })).toBeInTheDocument();
    expect(within(group).getByRole('radio', { name: 'System 7 Classic' })).toBeChecked();
  });

  it('switches the theme on <html> at once, without a reload, and saves it', async () => {
    const user = userEvent.setup();
    useDesktopStore.setState({ phase: 'starting' });
    render(<App />);
    expect(await screen.findByRole('menubar')).toBeInTheDocument();
    expect(document.documentElement.dataset.theme).toBe('system7-classic');
    act(() => void useWindowStore.getState().open('control-panels'));
    const group = await screen.findByRole('radiogroup', { name: 'Theme' });

    for (const id of [...THEME_IDS.slice(1), 'system7-classic' as const]) {
      await user.click(within(group).getByRole('radio', { name: THEME_LABELS[id] }));
      expect(settings().theme).toBe(id);
      expect(document.documentElement.dataset.theme).toBe(id);
      expect(within(group).getByRole('radio', { name: THEME_LABELS[id] })).toBeChecked();
    }
    // The Control Panels window stayed open throughout: nothing reloaded.
    expect(screen.getByRole('region', { name: 'Control Panels' })).toBeInTheDocument();

    await user.click(within(group).getByRole('radio', { name: 'Future' }));
    await vi.waitFor(async () => expect(await saved()).toMatchObject({ theme: 'future' }));
  });

  it('works from the keyboard: arrow keys move between themes', async () => {
    const user = userEvent.setup();
    render(<ControlPanels />);
    screen.getByRole('radio', { name: 'System 7 Classic' }).focus();
    await user.keyboard('{ArrowRight}');
    expect(settings().theme).toBe('seven-2000');
  });
});

describe('menu bar clock', () => {
  it('follows the clock format, seconds and show clock settings', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    vi.setSystemTime(new Date(2026, 11, 20, 15, 7, 9));
    render(<MenuBar />);
    const bar = screen.getByRole('navigation', { name: 'Menu bar' });
    expect(within(bar).getByText('3:07 PM')).toBeInTheDocument();

    act(() => useSettingsStore.getState().update({ clockFormat: '24h' }));
    expect(within(bar).getByText('15:07')).toBeInTheDocument();

    act(() => useSettingsStore.getState().update({ showSeconds: true }));
    expect(within(bar).getByText('15:07:09')).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(2000));
    expect(within(bar).getByText('15:07:11')).toBeInTheDocument();

    act(() => useSettingsStore.getState().update({ showClock: false }));
    expect(bar.querySelector('time')).toBeNull();
  });
});

describe('icon size on the desktop', () => {
  const svgSize = (id: string) => document.querySelector(`[data-icon-id="${id}"] svg`)?.getAttribute('width');

  it('draws 16px icons on a tighter grid when small is chosen', () => {
    render(<Desktop />);
    expect(svgSize('hd')).toBe('32');
    const gap = () => parseFloat((document.querySelector('[data-icon-id="control-panels"]') as HTMLElement).style.top)
      - parseFloat((document.querySelector('[data-icon-id="hd"]') as HTMLElement).style.top);
    expect(gap()).toBe(80);

    act(() => useSettingsStore.getState().update({ iconSize: 'small' }));
    expect(svgSize('hd')).toBe('16');
    expect(document.querySelector('[data-icon-id="hd"]')).toHaveClass('s7-desktop-icon--small');
    expect(gap()).toBe(56);
  });
});

describe('Control Panels storage', () => {
  const original = Object.getOwnPropertyDescriptor(navigator, 'storage');
  function fakeStorage(persisted: boolean, grant: boolean) {
    let kept = persisted;
    const persist = vi.fn(async () => (kept = grant));
    Object.defineProperty(navigator, 'storage', {
      configurable: true,
      value: { persist, persisted: async () => kept, estimate: async () => ({ usage: 3 * 1024 * 1024, quota: 120 * 1024 ** 3 }) },
    });
    return persist;
  }
  afterEach(() => {
    if (original) Object.defineProperty(navigator, 'storage', original);
    else delete (navigator as unknown as Record<string, unknown>).storage;
    useStorageStore.setState({ persistence: 'unknown', usage: null });
  });

  it('shows the space used and keeps files when asked', async () => {
    const persist = fakeStorage(false, true);
    const user = userEvent.setup();
    render(<ControlPanels />);
    const group = screen.getByRole('group', { name: 'Storage' });
    expect(await within(group).findByText('Using 3.0 MB of about 120.0 GB this browser allows.')).toBeInTheDocument();
    expect(within(group).getByRole('status')).toHaveTextContent('The browser may clear your files if the disk gets full.');
    await user.click(within(group).getByRole('button', { name: 'Keep Files' }));
    expect(persist).toHaveBeenCalledOnce();
    expect(within(group).getByRole('status')).toHaveTextContent('Your files are kept until you delete them.');
    expect(within(group).queryByRole('button', { name: 'Keep Files' })).not.toBeInTheDocument();
  });

  it('says so when the browser refuses', async () => {
    fakeStorage(false, false);
    const user = userEvent.setup();
    render(<ControlPanels />);
    const group = screen.getByRole('group', { name: 'Storage' });
    await user.click(await within(group).findByRole('button', { name: 'Keep Files' }));
    expect(within(group).getByRole('status')).toHaveTextContent('The browser said no.');
  });

  it('copes with a browser that has no storage API', async () => {
    Object.defineProperty(navigator, 'storage', { configurable: true, value: undefined });
    render(<ControlPanels />);
    const group = screen.getByRole('group', { name: 'Storage' });
    expect(await within(group).findByText("This browser can't promise to keep your files. Back up often.")).toBeInTheDocument();
    expect(within(group).getByText("This browser doesn't say how much space is used.")).toBeInTheDocument();
    expect(within(group).queryByRole('button')).not.toBeInTheDocument();
  });

  it('asks the browser to keep files once the desktop starts', async () => {
    const persist = fakeStorage(false, true);
    render(<App />);
    await vi.waitFor(() => expect(persist).toHaveBeenCalledOnce());
  });
});
