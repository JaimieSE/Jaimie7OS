import { act, render } from '@testing-library/react';
import { DEFAULT_SETTINGS } from '../../core/settings/settings';
import { useSettingsStore } from '../../core/settings/settingsStore';
import { DesktopPets } from './DesktopPets';

function setMotion(reduce: boolean) {
  window.matchMedia = vi.fn(() => ({ matches: reduce, addEventListener: () => {}, removeEventListener: () => {} })) as unknown as typeof window.matchMedia;
}

function setPets(on: boolean) {
  act(() => useSettingsStore.setState({ settings: { ...DEFAULT_SETTINGS, desktopPets: on }, storage: 'ok' }));
}

/** Renders the pets beside a stand-in desktop element, which is where the pet layer goes. */
const renderPets = () => render(<DesktopPets />);
const layer = (c: HTMLElement) => c.querySelector('.s7-pets');

const originalMatchMedia = window.matchMedia;
let frames: FrameRequestCallback[];
let raf: ReturnType<typeof vi.fn>;
let caf: ReturnType<typeof vi.fn>;

beforeEach(() => {
  frames = [];
  raf = vi.fn((cb: FrameRequestCallback) => frames.push(cb));
  caf = vi.fn();
  vi.stubGlobal('requestAnimationFrame', raf);
  vi.stubGlobal('cancelAnimationFrame', caf);
  setMotion(false);
});
afterEach(() => {
  vi.unstubAllGlobals();
  window.matchMedia = originalMatchMedia;
  setPets(false);
});

describe('DesktopPets', () => {
  it('renders nothing while the setting is off', () => {
    setPets(false);
    const { container } = renderPets();
    expect(layer(container)).toBeNull();
    expect(raf).not.toHaveBeenCalled();
  });

  it('shows a decorative, hidden-from-assistive-tech pet and animates it', () => {
    setPets(true);
    const { container } = renderPets();
    const l = layer(container);
    expect(l).not.toBeNull();
    expect(l).toHaveAttribute('aria-hidden', 'true');
    const pet = l!.querySelector('svg.s7-pet')!;
    expect(pet).toHaveAttribute('data-mode', 'walk');
    expect(raf).toHaveBeenCalledTimes(1);

    const before = pet.getAttribute('style');
    act(() => frames.shift()!(1000));
    act(() => frames.shift()!(1100));
    expect(pet.getAttribute('style')).not.toBe(before);
  });

  it('removes the pet and stops the loop when turned off', () => {
    setPets(true);
    const { container } = renderPets();
    expect(layer(container)).not.toBeNull();
    setPets(false);
    expect(layer(container)).toBeNull();
    expect(caf).toHaveBeenCalledWith(1);
  });

  it('cancels the animation frame on unmount', () => {
    setPets(true);
    const { unmount } = renderPets();
    unmount();
    expect(caf).toHaveBeenCalledWith(1);
  });

  it('sits still with no animation loop when reduced motion is on', () => {
    setMotion(true);
    setPets(true);
    const { container } = renderPets();
    expect(layer(container)!.querySelector('svg.s7-pet')).toHaveAttribute('data-mode', 'sit');
    expect(raf).not.toHaveBeenCalled();
  });

  it('pauses while the tab is hidden', () => {
    setPets(true);
    renderPets();
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
    act(() => { document.dispatchEvent(new Event('visibilitychange')); });
    expect(caf).toHaveBeenCalledWith(1);
    hidden.mockReturnValue(false);
    act(() => { document.dispatchEvent(new Event('visibilitychange')); });
    expect(raf).toHaveBeenCalledTimes(2);
    hidden.mockRestore();
  });
});
