import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { registerApps } from '../../apps';
import { DEFAULT_SETTINGS } from '../../core/settings/settings';
import { useSettingsStore } from '../../core/settings/settingsStore';
import { useWindowStore } from '../../core/windows/windowStore';
import { LONG_PRESS_MS, resetTapOpen } from '../../hooks/useLongPress';
import { ContextMenu } from '../ContextMenu/ContextMenu';
import { Desktop } from './Desktop';
import { useDesktopStore } from './desktopStore';

registerApps();

const hd = () => document.querySelector<HTMLElement>('[data-icon-id="hd"]')!;
const desktop = () => screen.getByRole('main', { name: 'Desktop' });
const windows = () => useWindowStore.getState().windows;
const at = (pointerType: string, x = 30, y = 40) => ({ pointerType, button: 0, clientX: x, clientY: y, pointerId: 1 });

function tap(el: HTMLElement, pointerType = 'touch') {
  fireEvent.pointerDown(el, at(pointerType));
  fireEvent.pointerUp(el, at(pointerType));
  fireEvent.click(el);
}

function Shell() {
  return (
    <>
      <Desktop />
      <ContextMenu />
    </>
  );
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
  resetTapOpen();
  useWindowStore.setState({ windows: [], nextZ: 1, nextId: 1, currentDesktop: 1 });
  useDesktopStore.setState({ selectedIcon: null, contextMenu: null, phase: 'running' });
  useSettingsStore.setState({ settings: { ...DEFAULT_SETTINGS, menuBlinks: 0 }, storage: 'unavailable' });
});
afterEach(() => vi.useRealTimers());

describe('desktop icons by touch', () => {
  it('a tap selects and opens', () => {
    render(<Shell />);
    tap(hd());
    expect(useDesktopStore.getState().selectedIcon).toBe('hd');
    expect(windows()).toHaveLength(1);
    expect(windows()[0]!.appId).toBe('finder');
  });

  it('a pen tap opens too', () => {
    render(<Shell />);
    tap(hd(), 'pen');
    expect(windows()).toHaveLength(1);
  });

  it('a mouse click only selects; a double-click opens', () => {
    render(<Shell />);
    tap(hd(), 'mouse');
    expect(useDesktopStore.getState().selectedIcon).toBe('hd');
    expect(windows()).toHaveLength(0);
    fireEvent.doubleClick(hd());
    expect(windows()).toHaveLength(1);
  });

  it('a double tap and the dblclick after it open once', () => {
    render(<Shell />);
    tap(hd());
    act(() => vi.advanceTimersByTime(120));
    tap(hd());
    fireEvent.doubleClick(hd());
    // Seven HD would bring its open Finder forward anyway, so count opens by window ids handed out.
    expect(useWindowStore.getState().nextId).toBe(2);
  });

  it('dragging an icon with a finger moves it and does not open it', () => {
    render(<Shell />);
    fireEvent.pointerDown(hd(), at('touch', 30, 40));
    fireEvent.pointerMove(hd(), at('touch', 80, 90));
    fireEvent.pointerUp(hd(), at('touch', 80, 90));
    fireEvent.click(hd());
    act(() => vi.advanceTimersByTime(LONG_PRESS_MS));
    expect(windows()).toHaveLength(0);
    expect(useDesktopStore.getState().contextMenu).toBeNull();
    expect(useSettingsStore.getState().settings.iconPositions.hd).toBeDefined();
  });

  it('a long press shows the context menu instead of opening, and the browser contextmenu after it is ignored', () => {
    render(<Shell />);
    fireEvent.pointerDown(hd(), at('touch', 30, 40));
    act(() => vi.advanceTimersByTime(LONG_PRESS_MS));
    const menu = screen.getByRole('menu', { name: 'Context menu' });
    expect(within(menu).getByRole('menuitem', { name: 'Open' })).toBeInTheDocument();
    expect(useDesktopStore.getState().contextMenu).toMatchObject({ x: 30, y: 40 });

    const shown = useDesktopStore.getState().contextMenu;
    fireEvent.contextMenu(hd(), { clientX: 31, clientY: 41 });
    expect(useDesktopStore.getState().contextMenu).toBe(shown);
    fireEvent.pointerUp(hd(), at('touch', 30, 40));
    fireEvent.click(hd());
    expect(windows()).toHaveLength(0);
  });

  it('a mouse never long-presses', () => {
    render(<Shell />);
    fireEvent.pointerDown(hd(), at('mouse'));
    act(() => vi.advanceTimersByTime(LONG_PRESS_MS * 2));
    expect(useDesktopStore.getState().contextMenu).toBeNull();
  });
});

describe('desktop background by touch', () => {
  it('a long press shows the desktop menu', () => {
    render(<Shell />);
    fireEvent.pointerDown(desktop(), at('touch', 300, 200));
    act(() => vi.advanceTimersByTime(LONG_PRESS_MS));
    const menu = screen.getByRole('menu', { name: 'Context menu' });
    expect(within(menu).getByRole('menuitem', { name: 'Clean Up Desktop' })).toBeInTheDocument();
  });

  it('moving more than 10px or lifting early cancels it', () => {
    render(<Shell />);
    fireEvent.pointerDown(desktop(), at('touch', 300, 200));
    fireEvent.pointerMove(desktop(), at('touch', 320, 200));
    act(() => vi.advanceTimersByTime(LONG_PRESS_MS));
    expect(useDesktopStore.getState().contextMenu).toBeNull();

    fireEvent.pointerDown(desktop(), at('touch', 300, 200));
    act(() => vi.advanceTimersByTime(LONG_PRESS_MS - 50));
    fireEvent.pointerUp(desktop(), at('touch', 300, 200));
    act(() => vi.advanceTimersByTime(LONG_PRESS_MS));
    expect(useDesktopStore.getState().contextMenu).toBeNull();
  });

  it('a right-click still opens the menu each time', () => {
    render(<Shell />);
    fireEvent.contextMenu(desktop(), { clientX: 300, clientY: 200 });
    expect(useDesktopStore.getState().contextMenu).not.toBeNull();
    act(() => useDesktopStore.getState().closeContextMenu());
    fireEvent.contextMenu(desktop(), { clientX: 300, clientY: 200 });
    expect(useDesktopStore.getState().contextMenu).not.toBeNull();
  });
});
