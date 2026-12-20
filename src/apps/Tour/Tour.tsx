import { useEffect, useId, useLayoutEffect, useMemo, useRef } from 'react';
import { Button } from '../../components/ui/controls';
import { registry } from '../../core/applications/registry';
import type { AppContext } from '../../core/applications/types';
import { viewportSize } from '../../core/windows/geometry';
import { selectActiveWindow, useWindowStore } from '../../core/windows/windowStore';
import { ExternalLink } from '../../portfolio/ExternalLink';
import { openPortfolioItems } from '../../portfolio/open';
import { PROFILE, type Profile } from '../../portfolio/profile';
import { refOf, tourState, tourSteps, type Opened } from './tourSteps';
import './tour.css';

/** Room left on the right for the desktop icons, and below. */
const ICON_COLUMN = 96;
const MARGIN = 12;

/**
 * Closes the windows a step opened, if they are still the ones it opened (same id and the same
 * file or folder). A window with unsaved changes stays open: the visitor may have edited it.
 */
function closeOpened(opened: Opened[]) {
  const store = useWindowStore.getState();
  for (const { id, ref } of opened) {
    const w = store.windows.find((x) => x.id === id);
    if (!w || refOf(w.data) !== ref) continue;
    if (registry.get(w.appId)?.hasUnsavedChanges?.(w.data)) continue;
    store.close(id);
  }
}

export function Tour(ctx: AppContext) {
  return <TourContent {...ctx} profile={PROFILE} />;
}

export function TourContent({ windowId, data, setData, profile }: AppContext & { profile: Profile }) {
  const steps = useMemo(() => tourSteps(profile), [profile]);
  const { step, opened, placed } = tourState(data, steps.length);
  const current = steps[step]!;
  const last = step === steps.length - 1;
  const footerRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const links = profile.simpleView ? [...profile.links, profile.simpleView] : profile.links;

  // A new Tour window moves to the bottom right, clear of the desktop icons and of the windows it opens.
  useLayoutEffect(() => {
    if (placed) return;
    const store = useWindowStore.getState();
    const w = store.windows.find((x) => x.id === windowId);
    if (!w) return;
    const vp = viewportSize();
    store.move(windowId, Math.max(0, vp.width - w.width - ICON_COLUMN), vp.height - w.height - MARGIN);
    setData({ placed: true });
  }, [placed, windowId, setData]);

  // Read Mes load their text after they open and Text Editor then takes the focus. Count them,
  // so the Tour can come back to the front once they have.
  const loaded = useWindowStore((s) =>
    s.windows.filter((w) => opened.some((o) => o.id === w.id) && typeof w.data.text === 'string').length,
  );

  // Keep the Tour in front with Next focused on each step. On first showing, only if it is already in front.
  const shown = useRef(false);
  useEffect(() => {
    const store = useWindowStore.getState();
    if (!shown.current) {
      shown.current = true;
      if (selectActiveWindow(store)?.id !== windowId) return;
    }
    store.focus(windowId);
    footerRef.current?.querySelector<HTMLButtonElement>('.s7-button--default')?.focus();
  }, [step, loaded, windowId]);

  const go = (to: number) => {
    if (to < 0 || to >= steps.length) return;
    closeOpened(opened);
    const ids = openPortfolioItems(steps[to]!.open);
    const windows = useWindowStore.getState().windows;
    const now = ids.flatMap((id) => {
      const ref = refOf(windows.find((w) => w.id === id)?.data ?? {});
      return ref ? [{ id, ref }] : [];
    });
    setData({ step: to, opened: now });
    useWindowStore.getState().focus(windowId);
  };

  return (
    <section className="s7-tour" aria-labelledby={titleId}>
      <div className="s7-tour__body">
        <h2 id={titleId} className="s7-tour__title">{current.title}</h2>
        {current.body.map((p) => <p key={p}>{p}</p>)}
        {current.links && links.length > 0 && (
          <ul className="s7-tour__links" aria-label="Links">
            {links.map((l) => <li key={l.url}><ExternalLink link={l} className="s7-tour__link" /></li>)}
          </ul>
        )}
      </div>
      <div className="s7-tour__footer" ref={footerRef}>
        <p className="s7-tour__count" aria-live="polite">Step {step + 1} of {steps.length}</p>
        <Button disabled={step === 0} onClick={() => go(step - 1)}>Back</Button>
        {last ? (
          <Button isDefault onClick={() => useWindowStore.getState().close(windowId)}>Done</Button>
        ) : (
          <Button isDefault onClick={() => go(step + 1)}>Next</Button>
        )}
      </div>
    </section>
  );
}
