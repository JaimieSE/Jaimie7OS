import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { registry } from '../../core/applications/registry';
import { DEFAULT_SETTINGS } from '../../core/settings/settings';
import { useSettingsStore } from '../../core/settings/settingsStore';
import { useWindowStore } from '../../core/windows/windowStore';
import { Desktop } from '../../shell/Desktop/Desktop';
import { useDesktopStore } from '../../shell/Desktop/desktopStore';
import { AlertDialog } from '../../shell/Dialogs/AlertDialog';
import { useAlertStore } from '../../shell/Dialogs/alertStore';
import { MenuBar } from '../../shell/MenuBar/MenuBar';
import { registerApps } from '..';
import { calculatorManifest } from './manifest';

registerApps();

function Shell() {
  return (
    <>
      <MenuBar />
      <Desktop />
      <AlertDialog />
    </>
  );
}

const display = () => screen.getByRole('status', { name: 'Display' });

beforeEach(() => {
  useWindowStore.setState({ windows: [], nextZ: 1, nextId: 1 });
  useDesktopStore.setState({ selectedIcon: null, contextMenu: null, phase: 'running' });
  useAlertStore.setState({ alert: null });
  useSettingsStore.setState({ settings: { ...DEFAULT_SETTINGS, menuBlinks: 0 }, storage: 'ok' });
});

describe('Calculator', () => {
  it('is registered as a fixed-size, single-instance app', () => {
    expect(registry.get('calculator')).toBe(calculatorManifest);
    expect(calculatorManifest.singleInstance).toBe(true);
    expect(calculatorManifest.window.resizable).toBe(false);
    const first = useWindowStore.getState().open('calculator');
    expect(useWindowStore.getState().open('calculator')).toBe(first);
    expect(useWindowStore.getState().windows).toHaveLength(1);
  });

  it('opens from the System menu', async () => {
    const user = userEvent.setup();
    render(<Shell />);
    await user.click(screen.getByRole('menuitem', { name: 'System' }));
    await user.click(within(screen.getByRole('menu', { name: 'System' })).getByRole('menuitem', { name: 'Calculator' }));
    const win = screen.getByRole('region', { name: 'Calculator' });
    expect(within(win).getByRole('status', { name: 'Display' })).toHaveTextContent('0');
    expect(within(win).queryByRole('button', { name: 'Zoom Calculator' })).not.toBeInTheDocument();
  });

  it('calculates with the buttons', async () => {
    const user = userEvent.setup();
    useWindowStore.getState().open('calculator');
    render(<Shell />);
    for (const name of ['1', '2', 'plus', '3', '0', 'equals']) await user.click(screen.getByRole('button', { name }));
    expect(display()).toHaveTextContent('42');
    for (const name of ['divide', '0', 'equals']) await user.click(screen.getByRole('button', { name }));
    expect(display()).toHaveTextContent('Error');
    await user.click(screen.getByRole('button', { name: 'clear' }));
    expect(display()).toHaveTextContent('0');
    for (const name of ['decimal point', '5', 'plus or minus', 'times', '4', 'equals']) await user.click(screen.getByRole('button', { name }));
    expect(display()).toHaveTextContent('-2');
    for (const name of ['minus', '1', '0', 'percent', 'equals']) await user.click(screen.getByRole('button', { name }));
    expect(display()).toHaveTextContent('-1.8');
  });

  it('every key is a named button', () => {
    useWindowStore.getState().open('calculator');
    render(<Shell />);
    const names = ['clear', 'plus or minus', 'percent', 'divide', 'times', 'minus', 'plus', 'equals', 'decimal point', ...'0123456789'];
    for (const name of names) expect(screen.getByRole('button', { name })).toBeInTheDocument();
  });

  it('calculates from the keyboard', async () => {
    const user = userEvent.setup();
    useWindowStore.getState().open('calculator');
    render(<Shell />);
    await user.keyboard('12*3{Enter}');
    expect(display()).toHaveTextContent('36');
    await user.keyboard('{Enter}');
    expect(display()).toHaveTextContent('108');
    await user.keyboard('{Escape}7.55{Backspace}/5=');
    expect(display()).toHaveTextContent('1.5');
    await user.keyboard('c');
    expect(display()).toHaveTextContent('0');
  });

  it('ignores typing when another window is active', async () => {
    const user = userEvent.setup();
    useWindowStore.getState().open('calculator');
    const about = useWindowStore.getState().open('about')!;
    render(<Shell />);
    act(() => useWindowStore.getState().focus(about));
    await user.keyboard('9');
    expect(display()).toHaveTextContent('0');
  });
});
