/**
 * Photo Editor's pixel buffers, one session per window. They live here, not in window data,
 * because they are large; a window's session is dropped as soon as the window closes.
 * Work for a window runs one job at a time; slider previews are debounced and cancellable.
 */
import { create } from 'zustand';
import { FORMAT_MIME, IMAGE_FORMATS } from '../../core/filesystem/content';
import { useFsStore } from '../../core/filesystem/fsStore';
import { downloadBytes } from '../../core/filesystem/hostFiles';
import { imageSizeProblem, MAX_IMAGE_SIDE } from '../../core/filesystem/imageInfo';
import { children, FsError, isInside, ROOT, TRASH, uniqueName, type FileFormat, type FsNode } from '../../core/filesystem/tree';
import { notify } from '../../core/notifications/notificationStore';
import { useWindowStore } from '../../core/windows/windowStore';
import { attempt, showAlert } from '../../shell/Dialogs/alertStore';
import { fileProblem } from '../ImageViewer/viewerState';
import { applyChunked, validPixels, type Adjustment, type Pixels } from './adjust';
import { editedName, photoState, saveTarget } from './photoState';

export const PHOTO_MISSING = "This photo can't be found.";
export const PHOTO_DAMAGED = 'This photo is damaged.';
export const JPEG_QUALITY = 0.92;
/** Undo keeps at most this many steps, and at most this many bytes of pixels. */
export const MAX_UNDO_STEPS = 10;
export const MAX_UNDO_BYTES = 256 * 1024 * 1024;
/** Slider changes wait this long for the next one before the preview is worked out. */
export const PREVIEW_DELAY = 150;

export interface Session {
  fileId: string;
  status: 'loading' | 'ready' | 'error';
  message: string | null;
  /** Detected format of the file being edited; decides how it is saved. */
  format: FileFormat;
  /** The photo with every applied adjustment. */
  base: Pixels | null;
  /** `base` with the brightness and contrast sliders applied: what is shown, saved and exported. */
  shown: Pixels | null;
  /** The slider values `shown` was made with, "brightness,contrast". */
  shownTone: string;
  history: Pixels[];
  working: boolean;
}

export const usePhotoStore = create<{ sessions: Record<string, Session> }>(() => ({ sessions: {} }));

interface Runtime {
  queue: Promise<unknown>;
  preview: AbortController | null;
  timer: ReturnType<typeof setTimeout> | null;
  closed: boolean;
  load: number;
}
const runtimes = new Map<string, Runtime>();

function runtime(windowId: string): Runtime {
  let rt = runtimes.get(windowId);
  if (!rt) {
    rt = { queue: Promise.resolve(), preview: null, timer: null, closed: false, load: 0 };
    runtimes.set(windowId, rt);
  }
  return rt;
}

const getSession = (windowId: string) => usePhotoStore.getState().sessions[windowId];
const findWindow = (windowId: string) => useWindowStore.getState().windows.find((w) => w.id === windowId);
const setData = (windowId: string, patch: Record<string, unknown>) => {
  if (findWindow(windowId)) useWindowStore.getState().setData(windowId, patch);
};

function patch(windowId: string, change: Partial<Session>) {
  const s = getSession(windowId);
  if (!s || runtimes.get(windowId)?.closed) return;
  usePhotoStore.setState((st) => ({ sessions: { ...st.sessions, [windowId]: { ...s, ...change } } }));
}

/** Drops a window's pixels and stops its work. Called when the window closes. */
export function closeSession(windowId: string) {
  const rt = runtimes.get(windowId);
  if (rt) {
    rt.closed = true;
    rt.preview?.abort();
    if (rt.timer) clearTimeout(rt.timer);
    runtimes.delete(windowId);
  }
  if (getSession(windowId)) {
    usePhotoStore.setState((st) => {
      const sessions = { ...st.sessions };
      delete sessions[windowId];
      return { sessions };
    });
  }
}

useWindowStore.subscribe((state) => {
  for (const id of Object.keys(usePhotoStore.getState().sessions)) if (!state.windows.some((w) => w.id === id)) closeSession(id);
});

/** Runs `job` after the window's earlier jobs. Errors are reported, never thrown. */
function enqueue(windowId: string, job: (rt: Runtime) => Promise<void>): Promise<void> {
  const rt = runtime(windowId);
  const next = rt.queue.then(async () => {
    if (rt.closed) return;
    try {
      await job(rt);
    } catch (err) {
      console.warn('SEVEN OS:', err);
      patch(windowId, { working: false });
      if (!rt.closed) showAlert({ message: 'Something went wrong, so the photo was not changed.', buttons: [{ label: 'OK', isDefault: true }] });
    }
  });
  rt.queue = next;
  return next;
}

// ---- Decoding and encoding, through a canvas ----

function canvas2d(width: number, height: number) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('No 2D canvas.');
  return { canvas, ctx };
}

/** Decodes image bytes through a blob: URL (revoked at once) and a canvas. Size-check the header first. */
export async function decodeImage(bytes: Uint8Array<ArrayBuffer>, format: FileFormat): Promise<Pixels> {
  const url = URL.createObjectURL(new Blob([bytes], { type: FORMAT_MIME[format] }));
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('The image could not be decoded.'));
      image.src = url;
    });
    const width = img.naturalWidth;
    const height = img.naturalHeight;
    // The header was checked already; check what the decoder produced too.
    if (!(width > 0 && height > 0 && width <= MAX_IMAGE_SIDE && height <= MAX_IMAGE_SIDE)) throw new Error('Bad image size.');
    const { ctx } = canvas2d(width, height);
    ctx.drawImage(img, 0, 0);
    const pixels = { width, height, data: ctx.getImageData(0, 0, width, height).data };
    if (!validPixels(pixels)) throw new Error('Bad pixels.');
    return pixels;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Encodes pixels as PNG or JPEG through a canvas. */
export async function encodeImage(pixels: Pixels, mime: 'image/png' | 'image/jpeg'): Promise<Uint8Array<ArrayBuffer>> {
  const { canvas, ctx } = canvas2d(pixels.width, pixels.height);
  const image = ctx.createImageData(pixels.width, pixels.height);
  image.data.set(pixels.data);
  ctx.putImageData(image, 0, 0);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, mime, mime === 'image/jpeg' ? JPEG_QUALITY : undefined));
  if (!blob) throw new Error('The image could not be encoded.');
  return new Uint8Array(await blob.arrayBuffer());
}

// ---- Loading ----

const failed = (windowId: string, message: string) => patch(windowId, { status: 'error', message, working: false });

/** Opens a photo in a window: checks it, size-checks the header, then decodes it. */
export async function loadPhoto(windowId: string, fileId: string): Promise<void> {
  const rt = runtime(windowId);
  const token = ++rt.load;
  rt.preview?.abort();
  const node = useFsStore.getState().tree[fileId];
  usePhotoStore.setState((st) => ({
    sessions: {
      ...st.sessions,
      [windowId]: { fileId, status: 'loading', message: null, format: node?.format ?? 'binary', base: null, shown: null, shownTone: '0,0', history: [], working: false },
    },
  }));
  const stale = () => rt.closed || rt.load !== token;
  const problem = fileProblem(node, IMAGE_FORMATS, PHOTO_MISSING, 'an image');
  if (problem || !node?.format) return failed(windowId, problem ?? PHOTO_MISSING);
  const format = node.format;
  let bytes: Uint8Array<ArrayBuffer>;
  try {
    bytes = await useFsStore.getState().readFile(fileId);
  } catch (err) {
    if (!stale()) failed(windowId, err instanceof FsError ? err.message : "This photo can't be read.");
    return;
  }
  if (stale()) return;
  const tooBig = imageSizeProblem(bytes, format, node.name);
  if (tooBig) return failed(windowId, tooBig);
  let pixels: Pixels;
  try {
    pixels = await decodeImage(bytes, format);
  } catch (err) {
    console.warn('SEVEN OS:', err);
    if (!stale()) failed(windowId, PHOTO_DAMAGED);
    return;
  }
  if (stale()) return;
  patch(windowId, { status: 'ready', base: pixels, shown: pixels, shownTone: '0,0' });
  setData(windowId, { dirty: false, canUndo: false, brightness: 0, contrast: 0 });
}

// ---- Adjusting ----

const toneKey = (b: number, c: number) => `${b},${c}`;

function toneOf(windowId: string) {
  const win = findWindow(windowId);
  const { brightness, contrast } = photoState(win?.data ?? {});
  return { brightness, contrast, key: toneKey(brightness, contrast) };
}

/** `base` with the current slider values, reusing the preview when it is up to date. */
async function toned(windowId: string, s: Session, rt: Runtime): Promise<Pixels | null> {
  if (!s.base) return null;
  const tone = toneOf(windowId);
  if (tone.key === '0,0') return s.base;
  if (s.shown && s.shownTone === tone.key) return s.shown;
  const out = await applyChunked(s.base, { kind: 'tone', brightness: tone.brightness, contrast: tone.contrast });
  return rt.closed ? null : out;
}

/** Works out the slider preview after a short pause; a newer slider change cancels it. */
export function requestPreview(windowId: string, delay = PREVIEW_DELAY) {
  const rt = runtime(windowId);
  rt.preview?.abort();
  if (rt.timer) clearTimeout(rt.timer);
  rt.timer = setTimeout(() => {
    rt.timer = null;
    void enqueue(windowId, async () => {
      const s = getSession(windowId);
      if (s?.status !== 'ready' || !s.base) return;
      const tone = toneOf(windowId);
      if (s.shownTone === tone.key) return;
      if (tone.key === '0,0') return patch(windowId, { shown: s.base, shownTone: tone.key });
      const controller = new AbortController();
      rt.preview = controller;
      patch(windowId, { working: true });
      const out = await applyChunked(s.base, { kind: 'tone', brightness: tone.brightness, contrast: tone.contrast }, { signal: controller.signal });
      if (rt.preview === controller) rt.preview = null;
      if (!out) return patch(windowId, { working: false });
      patch(windowId, { shown: out, shownTone: tone.key, working: false });
    });
  }, delay);
}

function pushHistory(history: Pixels[], p: Pixels): Pixels[] {
  const next = [...history, p];
  let bytes = next.reduce((n, h) => n + h.data.length, 0);
  while (next.length > 1 && (next.length > MAX_UNDO_STEPS || bytes > MAX_UNDO_BYTES)) bytes -= next.shift()!.data.length;
  return next;
}

/** Applies an adjustment to the photo (after the slider values), keeping the old pixels for Undo. */
export function adjustPhoto(windowId: string, adj: Adjustment): Promise<void> {
  return enqueue(windowId, async (rt) => {
    const s = getSession(windowId);
    if (s?.status !== 'ready' || !s.base) return;
    rt.preview?.abort();
    patch(windowId, { working: true });
    const start = await toned(windowId, s, rt);
    const out = start && (await applyChunked(start, adj));
    if (!out || rt.closed) return;
    patch(windowId, { base: out, shown: out, shownTone: '0,0', history: pushHistory(s.history, s.base), working: false });
    setData(windowId, { brightness: 0, contrast: 0, dirty: true, canUndo: true });
  });
}

/** Undo Adjustment: puts the sliders back first, then steps back through applied adjustments. */
export function undoAdjustment(windowId: string): Promise<void> {
  return enqueue(windowId, async (rt) => {
    const s = getSession(windowId);
    if (s?.status !== 'ready' || !s.base) return;
    rt.preview?.abort();
    if (toneOf(windowId).key !== '0,0') {
      patch(windowId, { shown: s.base, shownTone: '0,0', working: false });
      setData(windowId, { brightness: 0, contrast: 0, dirty: true, canUndo: s.history.length > 0 });
      return;
    }
    const previous = s.history.at(-1);
    if (!previous) return;
    const history = s.history.slice(0, -1);
    patch(windowId, { base: previous, shown: previous, shownTone: '0,0', history, working: false });
    setData(windowId, { dirty: true, canUndo: history.length > 0 });
  });
}

// ---- Saving and exporting ----

const ok = (message: string, detail?: string) => showAlert({ message, detail, buttons: [{ label: 'OK', isDefault: true }] });

/** Where a new "… edited.png" goes: next to the original, or Documents (else Seven HD) if that is in the Trash. */
function newFileFolder(node: FsNode): string {
  const tree = useFsStore.getState().tree;
  const parent = node.parentId;
  if (parent && tree[parent] && !isInside(tree, parent, TRASH)) return parent;
  return children(tree, ROOT).find((n) => n.kind === 'folder' && n.name === 'Documents')?.id ?? ROOT;
}

async function encodeCurrent(windowId: string, s: Session, rt: Runtime, failure: string) {
  const pixels = await toned(windowId, s, rt);
  if (!pixels) return null;
  const target = saveTarget(s.format);
  try {
    return { target, bytes: await encodeImage(pixels, target.mime) };
  } catch (err) {
    console.warn('SEVEN OS:', err);
    ok(failure, 'Your changes are still in the window.');
    return null;
  }
}

/** File > Save. PNG and JPEG are written back; GIF and WebP are saved as a new PNG next to the original. */
export function savePhoto(windowId: string): Promise<void> {
  return enqueue(windowId, async (rt) => {
    const s = getSession(windowId);
    if (s?.status !== 'ready') return;
    const tree = useFsStore.getState().tree;
    const node = tree[s.fileId];
    if (!node || node.kind !== 'file') return ok("This photo can't be saved because its file no longer exists.", 'Your changes are still in the window.');
    if (isInside(tree, node.id, TRASH)) return ok(`"${node.name}" is in the Trash, so it can't be saved.`, 'Put it away first, then save again. Your photo is still in the window.');
    const tone = toneOf(windowId).key;
    patch(windowId, { working: true });
    const encoded = await encodeCurrent(windowId, s, rt, "The photo couldn't be saved.");
    patch(windowId, { working: false });
    if (!encoded || rt.closed) return;
    const { target, bytes } = encoded;
    const savedId = await attempt(async () => {
      if (!target.newFile) {
        await useFsStore.getState().writeFile(node.id, bytes);
        return node.id;
      }
      const folder = newFileFolder(node);
      return useFsStore.getState().addFile(folder, uniqueName(useFsStore.getState().tree, folder, editedName(node.name)), bytes);
    });
    if (savedId === undefined || rt.closed) return;
    // Point the session at the saved file first, so the window doesn't reload it.
    patch(windowId, { fileId: savedId, format: target.mime === 'image/jpeg' ? 'jpeg' : 'png' });
    const name = useFsStore.getState().tree[savedId]?.name ?? node.name;
    setData(windowId, { fileId: savedId, title: name, dirty: toneOf(windowId).key !== tone });
    notify({ message: `"${name}" was saved.` });
  });
}

/** File > Export…: downloads the photo as it looks now, in the format Save would use. */
export function exportPhoto(windowId: string): Promise<void> {
  return enqueue(windowId, async (rt) => {
    const s = getSession(windowId);
    if (s?.status !== 'ready') return;
    const node = useFsStore.getState().tree[s.fileId];
    const name = node?.name ?? photoState(findWindow(windowId)?.data ?? {}).title;
    patch(windowId, { working: true });
    const encoded = await encodeCurrent(windowId, s, rt, "The photo couldn't be exported.");
    patch(windowId, { working: false });
    if (!encoded || rt.closed) return;
    downloadBytes(encoded.target.newFile ? editedName(name) : name, encoded.bytes);
  });
}
