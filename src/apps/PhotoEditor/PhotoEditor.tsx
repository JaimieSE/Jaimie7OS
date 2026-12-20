import { useEffect, useId, useRef, useState, type ChangeEvent } from 'react';
import type { AppContext } from '../../core/applications/types';
import { useFsStore } from '../../core/filesystem/fsStore';
import { useWindowStore } from '../../core/windows/windowStore';
import { Button } from '../../components/ui/controls';
import { TONE_MAX, TONE_MIN, type Adjustment, type Pixels } from './adjust';
import { APP_NAME, listPhotos, photoState } from './photoState';
import { adjustPhoto, loadPhoto, requestPreview, usePhotoStore } from './session';
import './photoEditor.css';

const TOOLS: { label: string; adj: Adjustment }[] = [
  { label: 'Invert', adj: { kind: 'invert' } },
  { label: 'Grayscale', adj: { kind: 'grayscale' } },
  { label: 'Threshold', adj: { kind: 'threshold', level: 128 } },
  { label: 'Rotate Left', adj: { kind: 'rotate-left' } },
  { label: 'Rotate Right', adj: { kind: 'rotate-right' } },
  { label: 'Flip Horizontal', adj: { kind: 'flip-horizontal' } },
  { label: 'Flip Vertical', adj: { kind: 'flip-vertical' } },
];

/** Edits one photo: adjustments, brightness and contrast, Undo, Save and Export (from the File menu). */
export function PhotoEditor({ windowId, data, setData }: AppContext) {
  const st = photoState(data);
  const session = usePhotoStore((s) => s.sessions[windowId]);
  const node = useFsStore((s) => (st.fileId ? s.tree[st.fileId] : undefined));
  const title = node?.kind === 'file' ? node.name : APP_NAME;

  useEffect(() => {
    if (data.title !== title) setData({ title });
  }, [data.title, title, setData]);

  useEffect(() => {
    if (st.fileId && usePhotoStore.getState().sessions[windowId]?.fileId !== st.fileId) void loadPhoto(windowId, st.fileId);
  }, [windowId, st.fileId]);

  const choose = (id: string) => {
    if (st.fileId === null) setData({ fileId: id, choosing: false });
    else {
      setData({ choosing: false });
      useWindowStore.getState().open('photo-editor', { fileId: id });
    }
  };

  if (st.fileId === null || st.choosing) {
    return <PhotoChooser onChoose={choose} onCancel={st.fileId === null ? undefined : () => setData({ choosing: false })} />;
  }
  if (!session || session.fileId !== st.fileId || session.status === 'loading') return <p className="s7-photo__message">Opening…</p>;
  if (session.status === 'error' || !session.shown) return <p className="s7-photo__message">{session.message ?? 'This photo is damaged.'}</p>;

  const tone = (name: 'brightness' | 'contrast') => (e: ChangeEvent<HTMLInputElement>) => {
    const value = Math.round(Number(e.target.value));
    if (!Number.isFinite(value)) return;
    setData({ [name]: Math.min(TONE_MAX, Math.max(TONE_MIN, value)), dirty: true, canUndo: true });
    requestPreview(windowId);
  };

  return (
    <div className="s7-photo">
      <div className="s7-photo__tools" role="toolbar" aria-label="Adjustments">
        {TOOLS.map((t) => (
          <Button key={t.label} className="s7-photo__tool" onClick={() => void adjustPhoto(windowId, t.adj)}>
            {t.label}
          </Button>
        ))}
      </div>
      <div className="s7-photo__sliders">
        <Slider label="Brightness" value={st.brightness} onChange={tone('brightness')} />
        <Slider label="Contrast" value={st.contrast} onChange={tone('contrast')} />
      </div>
      <PhotoCanvas pixels={session.shown} label={title} scale={st.scale} />
      <p className="s7-photo__status" role="status">
        {session.working ? 'Working…' : `${session.shown.width} × ${session.shown.height}`}
      </p>
    </div>
  );
}

function Slider({ label, value, onChange }: { label: string; value: number; onChange: (e: ChangeEvent<HTMLInputElement>) => void }) {
  return (
    <label className="s7-photo__slider">
      <span className="s7-photo__slider-label">{label}</span>
      <input type="range" min={TONE_MIN} max={TONE_MAX} step={1} value={value} onChange={onChange} />
      <span className="s7-photo__slider-value" aria-hidden="true">{value}</span>
    </label>
  );
}

/** Draws pixels on a canvas. The photo may be in colour; everything around it stays one-bit. */
function PhotoCanvas({ pixels, label, scale }: { pixels: Pixels; label: string; scale: 'fit' | 'actual' }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    canvas.width = pixels.width;
    canvas.height = pixels.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const image = ctx.createImageData(pixels.width, pixels.height);
    image.data.set(pixels.data);
    ctx.putImageData(image, 0, 0);
  }, [pixels]);
  return (
    <div className={`s7-photo__view s7-photo__view--${scale}`}>
      <canvas ref={ref} className="s7-photo__canvas" role="img" aria-label={label} />
    </div>
  );
}

/** File > Open Photo…: every image outside the Trash, by path. */
function PhotoChooser({ onChoose, onCancel }: { onChoose: (id: string) => void; onCancel?: () => void }) {
  const tree = useFsStore((s) => s.tree);
  const photos = listPhotos(tree);
  const [selected, setSelected] = useState('');
  const listId = useId();
  const chosen = photos.some((p) => p.id === selected) ? selected : '';
  return (
    <form
      className="s7-photo__chooser"
      onSubmit={(e) => {
        e.preventDefault();
        if (chosen) onChoose(chosen);
      }}
    >
      <label htmlFor={listId} className="s7-photo__chooser-title">Open a photo:</label>
      {photos.length === 0 ? (
        <p className="s7-photo__message">There are no photos. Import PNG, JPEG, GIF or WebP files in the Finder.</p>
      ) : (
        <select
          id={listId}
          className="s7-photo__list"
          size={8}
          value={chosen}
          onChange={(e) => setSelected(e.target.value)}
          onDoubleClick={() => chosen && onChoose(chosen)}
        >
          {photos.map((p) => (
            <option key={p.id} value={p.id}>
              {p.path}
            </option>
          ))}
        </select>
      )}
      <div className="s7-photo__chooser-buttons">
        {onCancel && <Button onClick={onCancel}>Cancel</Button>}
        <Button type="submit" isDefault disabled={!chosen}>
          Open
        </Button>
      </div>
    </form>
  );
}
