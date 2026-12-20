import { memo, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { registry } from '../../core/applications/registry';
import { viewportSize, type Rect } from '../../core/windows/geometry';
import { halfRect, halfSideAt, snapRect, type HalfSide } from '../../core/windows/snap';
import { requestClose } from '../actions';
import { useWindowStore, type WindowState } from '../../core/windows/windowStore';
import './snap.css';

/**
 * Tracks a pointer drag, calling onMove with the distance from where it started and the pointer's
 * place on screen. onEnd runs when the button is released (not when the drag is cancelled).
 */
function startDrag(
  e: ReactPointerEvent,
  onMove: (dx: number, dy: number, ev: PointerEvent) => void,
  onEnd?: (ev: PointerEvent | null) => void,
) {
  if (e.button !== 0) return;
  e.preventDefault();
  const el = e.currentTarget as HTMLElement;
  const { clientX: sx, clientY: sy, pointerId } = e;
  el.setPointerCapture(pointerId);
  const move = (ev: PointerEvent) => onMove(ev.clientX - sx, ev.clientY - sy, ev);
  const end = (ev: PointerEvent) => {
    el.removeEventListener('pointermove', move);
    el.removeEventListener('pointerup', end);
    el.removeEventListener('pointercancel', end);
    onEnd?.(ev.type === 'pointerup' ? ev : null);
  };
  el.addEventListener('pointermove', move);
  el.addEventListener('pointerup', end);
  el.addEventListener('pointercancel', end);
}

/**
 * A click handler that does nothing. React gives an element with onClick a native onclick, which is
 * what makes Chrome's touch adjustment treat it as a target: without one, a finger near the edge of
 * the title bar or grow box is moved onto the window's contents instead.
 */
const touchTarget = () => {};

export const Window = memo(function Window({ win, active }: { win: WindowState; active: boolean }) {
  const { focus, move, resize, toggleZoom, setData, snap } = useWindowStore.getState();
  // While a drag would half-snap the window on release, the dotted outline shows where it will go.
  const [preview, setPreview] = useState<Rect | null>(null);
  const app = registry.get(win.appId);
  if (!app) return null;
  const title = app.title?.(win.data) ?? app.name;
  const App = app.component;

  return (
    <>
      <section
        className={`s7-window ${active ? 's7-window--active' : ''}`}
        style={{ left: win.x, top: win.y, width: win.width, height: win.height, zIndex: win.z }}
        aria-label={title}
        data-window-id={win.id}
        data-app-id={win.appId}
        onPointerDownCapture={() => focus(win.id)}
        onFocusCapture={() => focus(win.id)}
      >
        <header
          className="s7-window__titlebar"
          onClick={touchTarget}
          onPointerDown={(e) => {
            if ((e.target as HTMLElement).closest('button')) return;
            const { x, y } = win;
            const min = { width: win.minWidth, height: win.minHeight };
            const s = useWindowStore.getState();
            const others = s.windows.filter((w) => w.id !== win.id && w.desktop === s.currentDesktop);
            let side: HalfSide | null = null;
            startDrag(
              e,
              (dx, dy, ev) => {
                const vp = viewportSize();
                const r = snapRect({ x: x + dx, y: y + dy, width: win.width, height: win.height }, min, others, vp);
                move(win.id, r.x, r.y);
                const next = win.resizable ? halfSideAt(ev.clientX, vp.width) : null;
                if (next !== side) {
                  side = next;
                  setPreview(side && halfRect(side, min, vp));
                }
              },
              (ev) => {
                setPreview(null);
                if (ev && side) snap(win.id, side);
              },
            );
          }}
          onDoubleClick={(e) => win.resizable && !(e.target as HTMLElement).closest('button') && toggleZoom(win.id)}
        >
          <button type="button" className="s7-window__box s7-window__close" aria-label={`Close ${title}`} onClick={() => requestClose(win.id)}>
            <span className="s7-hit" aria-hidden="true" />
          </button>
          <h2 className="s7-window__title">{title}</h2>
          {win.resizable && (
            <button type="button" className="s7-window__box s7-window__zoom" aria-label={`Zoom ${title}`} onClick={() => toggleZoom(win.id)}>
              <span className="s7-hit" aria-hidden="true" />
            </button>
          )}
        </header>
        <div className="s7-window__content">
          <App windowId={win.id} data={win.data} setData={(patch) => setData(win.id, patch)} />
        </div>
        {win.resizable && (
          <div
            className="s7-window__grow"
            role="presentation"
            onClick={touchTarget}
            onPointerDown={(e) => {
              const { width, height } = win;
              startDrag(e, (dx, dy) => resize(win.id, width + dx, height + dy));
            }}
          >
            <span className="s7-hit" aria-hidden="true" />
          </div>
        )}
      </section>
      {preview && (
        <div
          className="s7-snap-preview"
          aria-hidden="true"
          style={{ left: preview.x, top: preview.y, width: preview.width, height: preview.height, zIndex: win.z + 1 }}
        />
      )}
    </>
  );
});
