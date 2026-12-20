import { memo, type PointerEvent as ReactPointerEvent } from 'react';
import { registry } from '../../core/applications/registry';
import { requestClose } from '../actions';
import { useWindowStore, type WindowState } from '../../core/windows/windowStore';

/** Tracks a pointer drag, calling onMove with the distance from where it started. */
function startDrag(e: ReactPointerEvent, onMove: (dx: number, dy: number) => void) {
  if (e.button !== 0) return;
  e.preventDefault();
  const el = e.currentTarget as HTMLElement;
  const { clientX: sx, clientY: sy, pointerId } = e;
  el.setPointerCapture(pointerId);
  const move = (ev: PointerEvent) => onMove(ev.clientX - sx, ev.clientY - sy);
  const end = () => {
    el.removeEventListener('pointermove', move);
    el.removeEventListener('pointerup', end);
    el.removeEventListener('pointercancel', end);
  };
  el.addEventListener('pointermove', move);
  el.addEventListener('pointerup', end);
  el.addEventListener('pointercancel', end);
}

export const Window = memo(function Window({ win, active }: { win: WindowState; active: boolean }) {
  const { focus, move, resize, toggleZoom, setData } = useWindowStore.getState();
  const app = registry.get(win.appId);
  if (!app) return null;
  const title = app.title?.(win.data) ?? app.name;
  const App = app.component;

  return (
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
        onPointerDown={(e) => {
          if ((e.target as HTMLElement).closest('button')) return;
          const { x, y } = win;
          startDrag(e, (dx, dy) => move(win.id, x + dx, y + dy));
        }}
        onDoubleClick={(e) => win.resizable && !(e.target as HTMLElement).closest('button') && toggleZoom(win.id)}
      >
        <button type="button" className="s7-window__box s7-window__close" aria-label={`Close ${title}`} onClick={() => requestClose(win.id)} />
        <h2 className="s7-window__title">{title}</h2>
        {win.resizable && (
          <button type="button" className="s7-window__box s7-window__zoom" aria-label={`Zoom ${title}`} onClick={() => toggleZoom(win.id)} />
        )}
      </header>
      <div className="s7-window__content">
        <App windowId={win.id} data={win.data} setData={(patch) => setData(win.id, patch)} />
      </div>
      {win.resizable && (
        <div
          className="s7-window__grow"
          role="presentation"
          onPointerDown={(e) => {
            const { width, height } = win;
            startDrag(e, (dx, dy) => resize(win.id, width + dx, height + dy));
          }}
        />
      )}
    </section>
  );
});
