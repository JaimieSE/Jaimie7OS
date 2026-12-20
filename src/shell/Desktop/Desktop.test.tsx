import { act, render, screen } from '@testing-library/react';
import { DEFAULT_SETTINGS, type Settings } from '../../core/settings/settings';
import { useSettingsStore } from '../../core/settings/settingsStore';
import { useWindowStore } from '../../core/windows/windowStore';
import { patternCss } from '../../themes/system7-classic/patterns';
import { Desktop } from './Desktop';
import { useDesktopStore } from './desktopStore';
import { wallpaperCss, wallpaperFor } from './wallpaper';

const set = (patch: Partial<Settings>) =>
  act(() => useSettingsStore.setState((s) => ({ settings: { ...s.settings, ...patch } })));
const desktop = () => screen.getByRole('main', { name: 'Desktop' });
const background = () => desktop().style.backgroundImage;
const sceneAt = (d: Date) => wallpaperCss(wallpaperFor(d));

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 5, 15, 11, 59, 30));
  useWindowStore.setState({ windows: [], nextZ: 1, nextId: 1, currentDesktop: 1 });
  useDesktopStore.setState({ selectedIcon: null, contextMenu: null, phase: 'running' });
  useSettingsStore.setState({ settings: { ...DEFAULT_SETTINGS, desktopPattern: 'weave' }, storage: 'unavailable' });
});

afterEach(() => {
  vi.useRealTimers();
});

describe('Desktop wallpaper', () => {
  it('shows the chosen pattern when the time-of-day wallpaper is off', () => {
    render(<Desktop />);
    expect(background()).toBe(patternCss('weave'));
    expect(desktop()).not.toHaveClass('s7-desktop--wallpaper');
    act(() => vi.advanceTimersByTime(3 * 60_000));
    expect(background()).toBe(patternCss('weave'));
    expect(vi.getTimerCount()).toBe(0);
  });

  it('draws the scene for the current minute and redraws it as time passes', () => {
    set({ dynamicWallpaper: true });
    render(<Desktop />);
    expect(desktop()).toHaveClass('s7-desktop--wallpaper');
    const noonish = background();
    expect(noonish).not.toBe(patternCss('weave'));
    expect(noonish).toBe(sceneAt(new Date(2026, 5, 15, 11, 59)));

    // Not before the minute turns.
    act(() => vi.advanceTimersByTime(29_000));
    expect(background()).toBe(noonish);
    act(() => vi.advanceTimersByTime(1_000));
    expect(background()).toBe(sceneAt(new Date(2026, 5, 15, 12, 0)));

    // Into the night.
    act(() => vi.advanceTimersByTime(12 * 60 * 60_000));
    expect(background()).toBe(sceneAt(new Date(2026, 5, 16, 0, 0)));
    expect(wallpaperFor(new Date(2026, 5, 16, 0, 0)).phase).toBe('night');
    expect(vi.getTimerCount()).toBe(1);
  });

  it('restores the pattern at once when turned off, and stops the timer', () => {
    set({ dynamicWallpaper: true });
    render(<Desktop />);
    expect(vi.getTimerCount()).toBe(1);
    set({ dynamicWallpaper: false });
    expect(background()).toBe(patternCss('weave'));
    expect(desktop()).not.toHaveClass('s7-desktop--wallpaper');
    expect(vi.getTimerCount()).toBe(0);
  });

  it('clears its timer on unmount', () => {
    set({ dynamicWallpaper: true });
    const { unmount } = render(<Desktop />);
    expect(vi.getTimerCount()).toBe(1);
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('fades between minutes only when motion is allowed', () => {
    const original = window.matchMedia;
    let reduce = false;
    window.matchMedia = vi.fn(() => ({ get matches() { return reduce; }, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
    try {
      set({ dynamicWallpaper: true });
      const { unmount } = render(<Desktop />);
      expect(desktop()).toHaveClass('s7-desktop--wallpaper-fade');
      unmount();
      reduce = true;
      render(<Desktop />);
      expect(desktop()).toHaveClass('s7-desktop--wallpaper');
      expect(desktop()).not.toHaveClass('s7-desktop--wallpaper-fade');
    } finally {
      window.matchMedia = original;
    }
  });

  it('adds nothing focusable', () => {
    render(<Desktop />);
    const before = desktop().querySelectorAll('[tabindex], button, a, input').length;
    set({ dynamicWallpaper: true });
    expect(desktop().querySelectorAll('[tabindex], button, a, input').length).toBe(before);
  });
});
