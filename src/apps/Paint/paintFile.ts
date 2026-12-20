import { FORMAT_MIME, formatSize, IMAGE_FORMATS, MAX_IMPORT_BYTES } from '../../core/filesystem/content';
import { useFsStore } from '../../core/filesystem/fsStore';
import { downloadBytes } from '../../core/filesystem/hostFiles';
import { imageSizeProblem, readImageSize } from '../../core/filesystem/imageInfo';
import { children, FsError, isInside, ROOT, TRASH, type FileFormat, type FsNode, type Tree } from '../../core/filesystem/tree';
import { notify } from '../../core/notifications/notificationStore';
import { useWindowStore } from '../../core/windows/windowStore';
import { attempt, showAlert } from '../../shell/Dialogs/alertStore';
import { bitmapToRgba, MAX_SIDE, rgbaToBitmap, type Bitmap } from './paintCore';
import { getDoc, setDoc } from './paintDocs';
import { exportName, NEW_FILE_NAME, paintState } from './paintState';

export const PAINT_ID = 'paint';

const ok = (message: string, detail?: string) => showAlert({ message, detail, buttons: [{ label: 'OK', isDefault: true }] });
const findWindow = (windowId: string) => useWindowStore.getState().windows.find((w) => w.id === windowId);

// Encoding --------------------------------------------------------------------------------------

/** The picture as PNG bytes, drawn on a canvas and encoded by the browser. Throws an FsError on failure. */
export async function encodePng(b: Bitmap): Promise<Uint8Array<ArrayBuffer>> {
  const canvas = document.createElement('canvas');
  canvas.width = b.width;
  canvas.height = b.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new FsError("The picture can't be saved because drawing isn't available.");
  const image = ctx.createImageData(b.width, b.height);
  bitmapToRgba(b, image.data);
  ctx.putImageData(image, 0, 0);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new FsError("The picture couldn't be saved.");
  return new Uint8Array(await blob.arrayBuffer());
}

// Opening ---------------------------------------------------------------------------------------

export type LoadResult = { ok: true; bitmap: Bitmap; node: FsNode } | { ok: false; message: string };

/** Why Paint won't decode an image this size, or null. Run after imageSizeProblem. */
export function paintSizeProblem(bytes: Uint8Array, format: FileFormat, name: string): string | null {
  const s = readImageSize(bytes, format);
  if (!s) return `"${name}" is damaged or isn't an image Paint can open.`;
  if (s.width > MAX_SIDE || s.height > MAX_SIDE) {
    return `"${name}" is too big for Paint (${s.width} × ${s.height}). The largest is ${MAX_SIDE} × ${MAX_SIDE}.`;
  }
  return null;
}

/** Decodes image bytes through a blob: URL and an <img>, then reads its pixels from a canvas. The URL is always revoked. */
async function decode(bytes: Uint8Array<ArrayBuffer>, format: FileFormat): Promise<Bitmap | null> {
  const url = URL.createObjectURL(new Blob([bytes], { type: FORMAT_MIME[format] }));
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const w = img.naturalWidth, h = img.naturalHeight;
    if (w < 1 || h < 1 || w > MAX_SIDE || h > MAX_SIDE) return null;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0);
    return rgbaToBitmap(ctx.getImageData(0, 0, w, h).data, w, h);
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * Reads an image file into a one-bit picture. The size in the file's header is checked before
 * anything is decoded: over 4096 x 4096 (or damaged) is refused by imageSizeProblem, and Paint
 * refuses anything over 1024 x 1024.
 */
export async function loadPicture(fileId: string): Promise<LoadResult> {
  const node = useFsStore.getState().tree[fileId];
  if (!node || node.kind !== 'file') return { ok: false, message: "This picture can't be found." };
  if (!node.format || !IMAGE_FORMATS.includes(node.format)) return { ok: false, message: `"${node.name}" isn't a picture Paint can open.` };
  let bytes: Uint8Array<ArrayBuffer>;
  try {
    bytes = await useFsStore.getState().readFile(fileId);
  } catch (err) {
    console.warn('SEVEN OS:', err);
    return { ok: false, message: err instanceof FsError ? err.message : "This picture can't be read." };
  }
  const problem = imageSizeProblem(bytes, node.format, node.name) ?? paintSizeProblem(bytes, node.format, node.name);
  if (problem) return { ok: false, message: problem };
  const bitmap = await decode(bytes, node.format);
  if (!bitmap) return { ok: false, message: `"${node.name}" is damaged, so Paint can't open it.` };
  return { ok: true, bitmap, node };
}

/** Image files Paint can open, outside the Trash, with their paths, sorted by path. */
export function pictureFiles(tree: Tree): { id: string; path: string }[] {
  const out: { id: string; path: string }[] = [];
  const limit = Object.keys(tree).length;
  for (const n of Object.values(tree)) {
    if (n.kind !== 'file' || !n.format || !IMAGE_FORMATS.includes(n.format)) continue;
    const names: string[] = [];
    let ok = false;
    // Walk up to Seven HD; bounded, so a cycle in bad data can't loop forever.
    for (let p: FsNode | undefined = n; p && names.length <= limit; p = p.parentId === null ? undefined : tree[p.parentId]) {
      if (p.id === ROOT) { ok = true; break; }
      if (p.id === TRASH) break;
      names.unshift(p.name);
    }
    if (ok) out.push({ id: n.id, path: '/' + names.join('/') });
  }
  return out.sort((a, b) => a.path.localeCompare(b.path, undefined, { sensitivity: 'base', numeric: true }));
}

/** File > Open Picture…: opens an image file in a new Paint window. PNG files are saved back in place; other formats become a new picture. */
export async function openPicture(fileId: string): Promise<string | null> {
  const r = await loadPicture(fileId);
  if (!r.ok) {
    ok(r.message);
    return null;
  }
  const png = r.node.format === 'png';
  const id = useWindowStore.getState().open(PAINT_ID, {
    fileId: png ? r.node.id : undefined,
    title: png ? r.node.name : undefined,
    width: r.bitmap.width,
    height: r.bitmap.height,
  });
  if (id) setDoc(id, r.bitmap);
  return id;
}

// Saving and exporting --------------------------------------------------------------------------

/** Where a new picture is saved: Documents, or Seven HD if there is no Documents folder there. */
export function newPictureFolder(): string {
  const docs = children(useFsStore.getState().tree, ROOT).find((n) => n.kind === 'folder' && n.name === 'Documents');
  return docs?.id ?? ROOT;
}

const saving = new Set<string>();

/** File > Save: writes the picture as a PNG to its file, or to Documents as untitled.png if it has none. */
export async function savePicture(windowId: string): Promise<void> {
  const win = findWindow(windowId);
  const doc = getDoc(windowId);
  if (!win || !doc || saving.has(windowId)) return;
  const { fileId, title } = paintState(win.data);
  const tree = useFsStore.getState().tree;
  if (fileId !== null) {
    const node = tree[fileId];
    if (!node || node.kind !== 'file') return ok(`"${title}" can't be saved because its file no longer exists.`, 'Your picture is still in the window.');
    if (node.format !== 'png') return ok(`"${node.name}" isn't a PNG picture, so it can't be saved here.`, 'Your picture is still in the window.');
    if (isInside(tree, fileId, TRASH)) return ok(`"${node.name}" is in the Trash, so it can't be saved.`, 'Put it away first, then save again. Your picture is still in the window.');
  }
  saving.add(windowId);
  try {
    // Changes made while the PNG is written keep the window marked unsaved.
    const snapshot = doc.bitmap.pixels.slice();
    const savedId = await attempt(async () => {
      const bytes = await encodePng(doc.bitmap);
      if (bytes.length > MAX_IMPORT_BYTES) throw new FsError(`"${title}" is too big to save. Pictures can't be bigger than ${formatSize(MAX_IMPORT_BYTES)}.`);
      if (fileId === null) return useFsStore.getState().addFile(newPictureFolder(), NEW_FILE_NAME, bytes);
      await useFsStore.getState().writeFile(fileId, bytes);
      return fileId;
    });
    const now = findWindow(windowId);
    if (savedId === undefined || !now) return;
    const name = useFsStore.getState().tree[savedId]?.name ?? title;
    const same = getDoc(windowId)?.bitmap.pixels;
    const unchanged = same !== undefined && same.length === snapshot.length && same.every((v, i) => v === snapshot[i]);
    useWindowStore.getState().setData(windowId, { fileId: savedId, title: name, dirty: !unchanged });
    notify({ message: `"${name}" was saved.` });
  } finally {
    saving.delete(windowId);
  }
}

/** File > Export…: downloads the picture as a PNG to the host computer, through the Phase 2 export path. */
export async function exportPicture(windowId: string): Promise<void> {
  const win = findWindow(windowId);
  const doc = getDoc(windowId);
  if (!win || !doc) return;
  const bytes = await attempt(() => encodePng(doc.bitmap));
  if (bytes) downloadBytes(exportName(paintState(win.data).title), bytes);
}
