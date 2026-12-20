import { act, renderHook } from '@testing-library/react';
import { prefersReducedMotion, useReducedMotion } from './useReducedMotion';

type Listener = () => void;

function fakeMatchMedia(initial: boolean) {
  let matches = initial;
  const listeners = new Set<Listener>();
  const mq = {
    get matches() { return matches; },
    addEventListener: (_: string, l: Listener) => listeners.add(l),
    removeEventListener: (_: string, l: Listener) => listeners.delete(l),
  };
  window.matchMedia = vi.fn(() => mq) as unknown as typeof window.matchMedia;
  return { set(v: boolean) { matches = v; listeners.forEach((l) => l()); }, listeners };
}

describe('useReducedMotion', () => {
  const original = window.matchMedia;
  afterEach(() => { window.matchMedia = original; });

  it('treats a browser without matchMedia as reduced motion', () => {
    // @ts-expect-error simulating an old browser
    window.matchMedia = undefined;
    expect(prefersReducedMotion()).toBe(true);
  });

  it('follows the setting as it changes and stops listening on unmount', () => {
    const media = fakeMatchMedia(false);
    const { result, unmount } = renderHook(() => useReducedMotion());
    expect(result.current).toBe(false);
    act(() => media.set(true));
    expect(result.current).toBe(true);
    unmount();
    expect(media.listeners.size).toBe(0);
  });
});
