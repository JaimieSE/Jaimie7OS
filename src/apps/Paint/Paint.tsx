import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import type { AppContext } from '../../core/applications/types';
import { useFsStore } from '../../core/filesystem/fsStore';
import { useWindowStore } from '../../core/windows/windowStore';
import { Button, Radio } from '../../components/ui/controls';
import {
  bitmapToRgba, BRUSH_SIZES, clipRect, cloneBitmap, copyInto, drawBrush, drawEraser, drawLine, drawOval, drawPencil, drawRect, floodFill,
  getPixel, moveRect, rectBetween, type Bitmap, type Point, type Rect,
} from './paintCore';
import { clearSelection, ensureDoc, getDoc, markChanged, setDoc, touch, usePaintRevisions } from './paintDocs';
import { loadPicture, openPicture, PAINT_ID, pictureFiles } from './paintFile';
import { PAINT_PATTERNS, patternBits } from './paintPatterns';
import { paintState, PRESET_SIZES, TOOLS, type PaintState, type ToolId } from './paintState';
import { ToolIcon } from './toolIcons';
import './paint.css';

const SIZE_LABELS = ['Small', 'Medium', 'Large'] as const;

/** What a pointer drag is doing. */
type Drag =
  | { kind: 'stroke'; tool: 'pencil' | 'brush' | 'eraser'; last: Point; value: 0 | 1 }
  | { kind: 'shape'; tool: 'line' | 'rect' | 'rect-filled' | 'oval' | 'oval-filled'; start: Point; base: Bitmap }
  | { kind: 'select'; start: Point }
  | { kind: 'move'; start: Point; sel: Rect; base: Bitmap; moved: Rect | null };

export function Paint({ windowId, data, setData }: AppContext) {
  const state = paintState(data);
  const { fileId, width, height, panel } = state;
  const node = useFsStore((s) => (fileId === null ? undefined : s.tree[fileId]));
  const revision = usePaintRevisions((s) => s.rev[windowId] ?? 0);
  const [problem, setProblem] = useState<string | null>(null);
  const [loading, setLoading] = useState(() => fileId !== null && !getDoc(windowId));

  // The title follows the file's name, so a rename in Finder shows here too.
  const name = node?.kind === 'file' ? node.name : null;
  useEffect(() => {
    if (name !== null && data.title !== name) setData({ title: name });
  }, [name, data.title, setData]);

  // A window opened with a file reads it once; later strokes live in memory until Save.
  useEffect(() => {
    if (fileId === null || getDoc(windowId)) return;
    let cancelled = false;
    void loadPicture(fileId).then((r) => {
      if (cancelled) return;
      if (!r.ok) return setProblem(r.message);
      setDoc(windowId, r.bitmap);
      useWindowStore.getState().setData(windowId, { width: r.bitmap.width, height: r.bitmap.height, dirty: false, canUndo: false, selection: null });
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [windowId, fileId]);

  if (problem) return <p className="s7-paint__message">{problem}</p>;
  if (loading) return <p className="s7-paint__message">Opening…</p>;
  const doc = ensureDoc(windowId, width, height);
  return (
    <div className="s7-paint">
      <div className="s7-paint__body">
        <Palette state={state} setData={setData} />
        <Canvas windowId={windowId} state={state} bitmap={doc.bitmap} revision={revision} setData={setData} />
      </div>
      <Patterns state={state} setData={setData} />
      {panel === 'new' && <NewPicturePanel close={() => setData({ panel: null })} />}
      {panel === 'open' && <OpenPicturePanel close={() => setData({ panel: null })} />}
    </div>
  );
}

/** Moves focus and the choice with the arrow keys, Home and End, in a toolbar of pressed-state buttons. */
function arrowKeys<T>(e: KeyboardEvent<HTMLElement>, items: readonly T[], current: number, choose: (item: T) => void) {
  const step = e.key === 'ArrowDown' || e.key === 'ArrowRight' ? 1 : e.key === 'ArrowUp' || e.key === 'ArrowLeft' ? -1 : 0;
  let next = -1;
  if (step) next = (Math.max(0, current) + step + items.length) % items.length;
  else if (e.key === 'Home') next = 0;
  else if (e.key === 'End') next = items.length - 1;
  const item = items[next];
  if (item === undefined) return;
  e.preventDefault();
  choose(item);
  const buttons = e.currentTarget.querySelectorAll<HTMLButtonElement>('button');
  buttons[next]?.focus();
}

type Setter = AppContext['setData'];

function Palette({ state, setData }: { state: PaintState; setData: Setter }) {
  const index = TOOLS.findIndex((t) => t.id === state.tool);
  return (
    <div className="s7-paint__side">
      <div
        className="s7-paint__tools"
        role="toolbar"
        aria-label="Tools"
        aria-orientation="vertical"
        onKeyDown={(e) => arrowKeys(e, TOOLS, index, (t) => setData({ tool: t.id }))}
      >
        {TOOLS.map((t) => (
          <button
            key={t.id}
            type="button"
            className="s7-paint__tool"
            aria-label={t.label}
            title={t.label}
            aria-pressed={state.tool === t.id}
            onClick={() => setData({ tool: t.id })}
          >
            <ToolIcon tool={t.id} />
          </button>
        ))}
      </div>
      <div className="s7-paint__brush" role="group" aria-label="Brush">
        {(['round', 'square'] as const).map((shape) => (
          <button
            key={shape}
            type="button"
            className="s7-paint__option"
            aria-pressed={state.brushShape === shape}
            aria-label={shape === 'round' ? 'Round brush' : 'Square brush'}
            onClick={() => setData({ brushShape: shape })}
          >
            <span className={`s7-paint__dot s7-paint__dot--${shape}`} />
          </button>
        ))}
        {BRUSH_SIZES.map((size, i) => (
          <button
            key={size}
            type="button"
            className="s7-paint__option"
            aria-pressed={state.brushSize === size}
            aria-label={`${SIZE_LABELS[i] ?? ''} brush`}
            onClick={() => setData({ brushSize: size })}
          >
            <span className={`s7-paint__dot s7-paint__dot--${state.brushShape}`} style={{ width: size + 1, height: size + 1 }} />
          </button>
        ))}
      </div>
    </div>
  );
}

function Patterns({ state, setData }: { state: PaintState; setData: Setter }) {
  const index = PAINT_PATTERNS.findIndex((p) => p.id === state.pattern);
  return (
    <div
      className="s7-paint__patterns"
      role="toolbar"
      aria-label="Patterns"
      onKeyDown={(e) => arrowKeys(e, PAINT_PATTERNS, index, (p) => setData({ pattern: p.id }))}
    >
      {PAINT_PATTERNS.map((p) => (
        <button
          key={p.id}
          type="button"
          className="s7-paint__pattern"
          aria-label={p.label}
          title={p.label}
          aria-pressed={state.pattern === p.id}
          onClick={() => setData({ pattern: p.id })}
        >
          <span className="s7-paint__swatch" style={{ background: p.swatch }} />
        </button>
      ))}
    </div>
  );
}

interface CanvasProps { windowId: string; state: PaintState; bitmap: Bitmap; revision: number; setData: Setter }

function Canvas({ windowId, state, bitmap, revision, setData }: CanvasProps) {
  const ref = useRef<HTMLCanvasElement>(null);
  const drag = useRef<Drag | null>(null);
  const [preview, setPreview] = useState<Rect | null>(null);
  const { zoom, selection } = state;

  // Draw the picture whenever it changes.
  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const image = ctx.createImageData(bitmap.width, bitmap.height);
    bitmapToRgba(bitmap, image.data);
    ctx.putImageData(image, 0, 0);
  }, [bitmap, revision]);

  const pointAt = (e: PointerEvent<HTMLCanvasElement>): Point => {
    const r = e.currentTarget.getBoundingClientRect();
    // Limited to one picture-width beyond each edge, so shapes dragged far off stay cheap.
    const x = Math.floor((e.clientX - r.left) / zoom), y = Math.floor((e.clientY - r.top) / zoom);
    return {
      x: Math.max(-bitmap.width, Math.min(2 * bitmap.width, x)),
      y: Math.max(-bitmap.height, Math.min(2 * bitmap.height, y)),
    };
  };

  const doc = () => getDoc(windowId);

  const shapeOn = (b: Bitmap, t: Extract<Drag, { kind: 'shape' }>['tool'], a: Point, c: Point) => {
    const p = patternBits(state.pattern);
    if (t === 'line') drawLine(b, a, c, p);
    else if (t === 'rect' || t === 'rect-filled') drawRect(b, a, c, t === 'rect-filled', p);
    else drawOval(b, a, c, t === 'oval-filled', p);
  };

  const onPointerDown = (e: PointerEvent<HTMLCanvasElement>) => {
    const d = doc();
    if (e.button !== 0 || !d) return;
    e.preventDefault();
    e.currentTarget.focus();
    try {
      // Keeps the drag going when the pointer leaves the canvas.
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Not every pointer can be captured; the drag still works inside the canvas.
    }
    const p = pointAt(e);
    const b = d.bitmap;
    const t: ToolId = state.tool;
    if (t === 'select') {
      if (selection && p.x >= selection.x && p.y >= selection.y && p.x < selection.x + selection.width && p.y < selection.y + selection.height) {
        d.undo.push(b);
        drag.current = { kind: 'move', start: p, sel: selection, base: cloneBitmap(b), moved: selection };
      } else {
        drag.current = { kind: 'select', start: p };
        if (selection) setData({ selection: null });
      }
      return;
    }
    d.undo.push(b);
    if (t === 'fill') {
      floodFill(b, p.x, p.y, patternBits(state.pattern));
      markChanged(windowId);
      return;
    }
    if (t === 'pencil' || t === 'brush' || t === 'eraser') {
      // As in classic paint programs, the pencil draws white when it starts on a black pixel.
      const value = getPixel(b, p.x, p.y) === 1 ? 0 : 1;
      drag.current = { kind: 'stroke', tool: t, last: p, value };
      stroke(b, t, p, p, value);
    } else {
      drag.current = { kind: 'shape', tool: t, start: p, base: cloneBitmap(b) };
      shapeOn(b, t, p, p);
    }
    touch(windowId);
  };

  const stroke = (b: Bitmap, t: 'pencil' | 'brush' | 'eraser', from: Point, to: Point, value: 0 | 1) => {
    if (t === 'pencil') drawPencil(b, from, to, value);
    else if (t === 'eraser') drawEraser(b, from, to);
    else drawBrush(b, from, to, state.brushShape, state.brushSize, patternBits(state.pattern));
  };

  const onPointerMove = (e: PointerEvent<HTMLCanvasElement>) => {
    const g = drag.current;
    const d = doc();
    if (!g || !d) return;
    const p = pointAt(e);
    const b = d.bitmap;
    if (g.kind === 'stroke') {
      stroke(b, g.tool, g.last, p, g.value);
      g.last = p;
    } else if (g.kind === 'shape') {
      copyInto(b, g.base);
      shapeOn(b, g.tool, g.start, p);
    } else if (g.kind === 'select') {
      setPreview(clipRect(b, rectBetween(g.start, p)));
      return;
    } else {
      copyInto(b, g.base);
      g.moved = moveRect(b, g.sel, p.x - g.start.x, p.y - g.start.y);
      setPreview(g.moved);
    }
    touch(windowId);
  };

  const onPointerUp = (e: PointerEvent<HTMLCanvasElement>) => {
    const g = drag.current;
    drag.current = null;
    setPreview(null);
    const d = doc();
    if (!g || !d) return;
    if (g.kind === 'select') {
      const r = clipRect(d.bitmap, rectBetween(g.start, pointAt(e)));
      setData({ selection: r && (r.width > 1 || r.height > 1) ? r : null });
      return;
    }
    if (g.kind === 'move') {
      const p = pointAt(e);
      if (p.x === g.start.x && p.y === g.start.y) {
        // A click inside the selection changes nothing, so it leaves no Undo step.
        d.undo.pop();
        copyInto(d.bitmap, g.base);
        touch(windowId);
        return;
      }
      setData({ selection: g.moved });
    }
    markChanged(windowId);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLCanvasElement>) => {
    if (!selection) return;
    if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      clearSelection(windowId);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setData({ selection: null });
    }
  };

  const shown = preview ?? selection;
  return (
    <div className="s7-paint__scroll">
      <div className="s7-paint__stage" style={{ width: bitmap.width * zoom, height: bitmap.height * zoom }}>
        <canvas
          ref={ref}
          className="s7-paint__canvas"
          width={bitmap.width}
          height={bitmap.height}
          style={{ width: bitmap.width * zoom, height: bitmap.height * zoom }}
          tabIndex={0}
          aria-label={`Picture, ${bitmap.width} by ${bitmap.height} pixels`}
          data-testid="paint-canvas"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          onKeyDown={onKeyDown}
        />
        {shown && (
          <div
            className="s7-paint__selection"
            aria-hidden="true"
            style={{ left: shown.x * zoom, top: shown.y * zoom, width: shown.width * zoom, height: shown.height * zoom }}
          />
        )}
      </div>
    </div>
  );
}

function NewPicturePanel({ close }: { close: () => void }) {
  const [choice, setChoice] = useState(0);
  const create = () => {
    const size = PRESET_SIZES[choice] ?? PRESET_SIZES[0];
    close();
    if (size) useWindowStore.getState().open(PAINT_ID, { width: size.width, height: size.height });
  };
  return (
    <div className="s7-paint__sheet" role="dialog" aria-label="New Picture" onKeyDown={(e) => e.key === 'Escape' && close()}>
      <fieldset className="s7-paint__sizes">
        <legend>New picture size:</legend>
        {PRESET_SIZES.map((s, i) => (
          <Radio key={s.label} name="paint-size" label={s.label} checked={choice === i} onChange={() => setChoice(i)} autoFocus={i === 0} />
        ))}
      </fieldset>
      <div className="s7-paint__buttons">
        <Button onClick={close}>Cancel</Button>
        <Button isDefault onClick={create}>Create</Button>
      </div>
    </div>
  );
}

function OpenPicturePanel({ close }: { close: () => void }) {
  const tree = useFsStore((s) => s.tree);
  const files = useMemo(() => pictureFiles(tree), [tree]);
  const [chosen, setChosen] = useState<string>('');
  const [busy, setBusy] = useState(false);
  const labelId = useId();
  const valid = files.some((f) => f.id === chosen);
  const open = async () => {
    if (!valid || busy) return;
    setBusy(true);
    const id = await openPicture(chosen);
    setBusy(false);
    if (id) close();
  };
  return (
    <div className="s7-paint__sheet" role="dialog" aria-label="Open Picture" onKeyDown={(e) => e.key === 'Escape' && close()}>
      <p className="s7-paint__label" id={labelId}>Open a picture:</p>
      {files.length === 0 ? (
        <p className="s7-paint__empty">There are no pictures to open.</p>
      ) : (
        <select
          aria-labelledby={labelId}
          className="s7-paint__list"
          size={8}
          value={chosen}
          autoFocus
          onChange={(e) => setChosen(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              void open();
            }
          }}
        >
          {files.map((f) => (
            <option key={f.id} value={f.id}>{f.path}</option>
          ))}
        </select>
      )}
      <div className="s7-paint__buttons">
        <Button onClick={close}>Cancel</Button>
        <Button isDefault disabled={!valid || busy} onClick={() => void open()}>{busy ? 'Opening…' : 'Open'}</Button>
      </div>
    </div>
  );
}
