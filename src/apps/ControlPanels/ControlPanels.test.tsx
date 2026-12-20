import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { registerApps } from '..';
import { readValue } from '../../core/persistence/db';
import { DEFAULT_SETTINGS } from '../../core/settings/settings';
import { useSettingsStore } from '../../core/settings/settingsStore';
import { useWindowStore } from '../../core/windows/windowStore';
import { Desktop } from '../../shell/Desktop/Desktop';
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

afterEach(() => vi.useRealTimers());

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
