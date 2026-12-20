import { useEffect, useMemo, useRef, useState } from 'react';
import { useSettingsStore } from '../../core/settings/settingsStore';
import { MENU_BAR_HEIGHT } from '../../core/windows/geometry';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { useViewport } from '../../hooks/useViewport';
import { initialPet, PET_SIZE, sittingPet, stepPet, type PetBounds } from './petLogic';
import { PET_PATHS } from './sprites';
import './pets.css';

/** Shows a desktop pet when Control Panels' "Desktop pets" is on. */
export function DesktopPets() {
  const enabled = useSettingsStore((s) => s.settings.desktopPets);
  return enabled ? <PetLayer /> : null;
}

/**
 * Desktop.tsx renders the pet inside the desktop element, after the icons and below the windows.
 * It is decorative: aria-hidden and never takes the pointer.
 * With reduced motion there is no animation loop: the pet sits still.
 */
function PetLayer() {
  const reduced = useReducedMotion();
  const vp = useViewport();
  const bounds = useMemo<PetBounds>(() => ({ left: 0, top: MENU_BAR_HEIGHT, right: vp.width, bottom: vp.height }), [vp]);
  const boundsRef = useRef(bounds);
  const [pet, setPet] = useState(() => initialPet(bounds, Math.random));
  useEffect(() => { boundsRef.current = bounds; }, [bounds]);

  useEffect(() => {
    if (reduced) return;
    let id = 0;
    let last: number | null = null;
    const tick = (t: number) => {
      const dt = last === null ? 0 : t - last;
      last = t;
      setPet((p) => stepPet(p, dt, boundsRef.current, Math.random));
      id = requestAnimationFrame(tick);
    };
    const start = () => {
      if (id || document.hidden) return;
      last = null;
      id = requestAnimationFrame(tick);
    };
    const stop = () => {
      if (id) cancelAnimationFrame(id);
      id = 0;
    };
    const onVisibility = () => (document.hidden ? stop() : start());
    document.addEventListener('visibilitychange', onVisibility);
    start();
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      stop();
    };
  }, [reduced]);

  const shown = reduced ? sittingPet(pet, bounds) : pet;
  const paths = PET_PATHS[shown.mode][shown.frame] ?? { black: '', white: '' };
  return (
    <div className="s7-pets" aria-hidden="true" data-testid="desktop-pets">
      <svg
        className="s7-pet"
        width={PET_SIZE}
        height={PET_SIZE}
        viewBox="0 0 16 16"
        shapeRendering="crispEdges"
        data-mode={shown.mode}
        style={{ transform: `translate(${Math.round(shown.x)}px, ${Math.round(shown.y)}px)${shown.dir === -1 ? ' scaleX(-1)' : ''}` }}
      >
        <path d={paths.white} className="s7-pet__white" />
        <path d={paths.black} className="s7-pet__black" />
      </svg>
    </div>
  );
}
