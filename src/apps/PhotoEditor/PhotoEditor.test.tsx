import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { registry } from '../../core/applications/registry';
import { useFsStore } from '../../core/filesystem/fsStore';
import { children, ROOT } from '../../core/filesystem/tree';
import { db } from '../../core/persistence/db';
import { DEFAULT_SETTINGS } from '../../core/settings/settings';
import { useSettingsStore } from '../../core/settings/settingsStore';
import { useWindowStore } from '../../core/windows/windowStore';
import { Desktop } from '../../shell/Desktop/Desktop';
import { useDesktopStore } from '../../shell/Desktop/desktopStore';
import { AlertDialog } from '../../shell/Dialogs/AlertDialog';
import { useAlertStore } from '../../shell/Dialogs/alertStore';
import { MenuBar } from '../../shell/MenuBar/MenuBar';
import { APPS, registerApps } from '..';
import { photoEditorManifest } from './manifest';
import { usePhotoStore } from './session';

registerApps();

/** A PNG signature and IHDR claiming `w` x `h`. Only the header is read before decoding; the decoder is mocked. */
function pngHeader(w: number, h: number) {
  const b = new Uint8Array(33);
  b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
  new DataView(b.buffer).setUint32(16, w);
  new DataView(b.buffer).setUint32(20, h);
  b[24] = 8;
  b[25] = 6;
  return b;
}
function gifHeader(w: number, h: number) {
  const b = new Uint8Array(16);
  b.set([...new TextEncoder().encode('GIF89a')]);
  new DataView(b.buffer).setUint16(6, w, true);
  new DataView(b.buffer).setUint16(8, h, true);
  return b;
}

/** What the mocked decoder gives for any image: 2x1, a dark red pixel and a light blue one. */
const DECODED = [10, 20, 30, 255, 200, 210, 220, 128];
/** What the mocked encoder gives: a different, valid-looking PNG. */
const ENCODED = pngHeader(2, 1).map((v, i) => (i === 30 ? 7 : v));

const fs = () => useFsStore.getState();
const windows = () => useWindowStore.getState().windows;
const editorWindow = () => windows().find((w) => w.appId === 'photo-editor')!;
const shownPixels = () => [...(usePhotoStore.getState().sessions[editorWindow().id]?.shown?.data ?? [])];

let images = 0;
let putImageData: ReturnType<typeof vi.fn>;
let toBlob: ReturnType<typeof vi.fn>;

beforeEach(async () => {
  images = 0;
  let urls = 0;
  URL.createObjectURL = vi.fn(() => `blob:http://localhost/${++urls}`);
  URL.revokeObjectURL = vi.fn();
  // jsdom has no image decoder or 2D canvas: stand in for both.
  vi.stubGlobal(
    'Image',
    class {
      naturalWidth = 2;
      naturalHeight = 1;
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      constructor() {
        images++;
      }
      set src(_: string) {
        setTimeout(() => this.onload?.(), 0);
      }
    },
  );
  putImageData = vi.fn();
  const ctx = {
    drawImage: vi.fn(),
    getImageData: (_x: number, _y: number, w: number, h: number) => ({ width: w, height: h, data: new Uint8ClampedArray(DECODED) }),
    createImageData: (w: number, h: number) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }),
    putImageData,
  };
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => ctx as unknown as CanvasRenderingContext2D);
  toBlob = vi.fn((cb: BlobCallback, type?: string) => cb(new Blob([ENCODED], { type: type ?? 'image/png' })));
  HTMLCanvasElement.prototype.toBlob = toBlob as unknown as HTMLCanvasElement['toBlob'];

  await db.delete();
  await db.open();
  useFsStore.setState({ tree: {}, status: 'loading' });
  await fs().load();
  useWindowStore.setState({ windows: [], nextZ: 1, nextId: 1 });
  useDesktopStore.setState({ selectedIcon: null, contextMenu: null, phase: 'running' });
  useAlertStore.setState({ alert: null });
  useSettingsStore.setState({ settings: { ...DEFAULT_SETTINGS, menuBlinks: 0 }, storage: 'ok' });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function Shell() {
  return (
    <>
      <MenuBar />
      <Desktop />
      <AlertDialog />
    </>
  );
}

async function openPhoto(name = 'dot.png', bytes = pngHeader(2, 1)) {
  const id = await fs().addFile(ROOT, name, bytes);
  useWindowStore.getState().open('photo-editor', { fileId: id });
  render(<Shell />);
  await screen.findByRole('img', { name });
  return id;
}

async function chooseMenu(menu: string, item: string) {
  const user = userEvent.setup();
  await user.click(screen.getByRole('menuitem', { name: menu }));
  await user.click(within(screen.getByRole('menu', { name: menu })).getByRole('menuitem', { name: new RegExp(`^${item}`) }));
}

describe('registration', () => {
  it('is registered as Photo Editor and leaves image files to Image Viewer', () => {
    expect(APPS).toContain(photoEditorManifest);
    expect(registry.get('photo-editor')?.name).toBe('Photo Editor');
    expect(registry.forFile('photo.png')?.id).toBe('image-viewer');
    expect(photoEditorManifest.fileTypes).toBeUndefined();
  });
});

describe('Photo Editor', () => {
  it('lists photos by path in File > Open Photo… and opens the chosen one', async () => {
    const user = userEvent.setup();
    await fs().addFile(ROOT, 'dot.png', pngHeader(2, 1));
    await fs().addFile(ROOT, 'notes.txt', new TextEncoder().encode('hi'));
    useWindowStore.getState().open('photo-editor');
    render(<Shell />);
    const list = screen.getByRole('listbox', { name: 'Open a photo:' });
    expect(within(list).getAllByRole('option').map((o) => o.textContent)).toEqual(['/dot.png']);
    expect(screen.getByRole('button', { name: 'Open' })).toBeDisabled();
    await user.selectOptions(list, '/dot.png');
    await user.click(screen.getByRole('button', { name: 'Open' }));
    expect(await screen.findByRole('img', { name: 'dot.png' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'dot.png' })).toBeInTheDocument();
    expect(shownPixels()).toEqual(DECODED);
    // The decode URL is revoked as soon as the pixels are read.
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:http://localhost/1');
  });

  it('refuses an image whose header is over 4096 x 4096, without decoding it', async () => {
    const id = await fs().addFile(ROOT, 'huge.png', pngHeader(5000, 5000));
    useWindowStore.getState().open('photo-editor', { fileId: id });
    render(<Shell />);
    expect(await screen.findByText('"huge.png" is too big to open (5000 × 5000). The largest is 4096 × 4096.')).toBeInTheDocument();
    expect(URL.createObjectURL).not.toHaveBeenCalled();
    expect(images).toBe(0);
  });

  it('refuses a text file named like an image', async () => {
    const id = await fs().addFile(ROOT, 'x.png', new TextEncoder().encode('not a picture'));
    useWindowStore.getState().open('photo-editor', { fileId: id });
    render(<Shell />);
    expect(await screen.findByText('"x.png" isn\'t an image this application can open.')).toBeInTheDocument();
    expect(URL.createObjectURL).not.toHaveBeenCalled();
  });

  it('inverts the photo, marks it unsaved, and Undo Adjustment puts it back', async () => {
    const user = userEvent.setup();
    await openPhoto();
    await user.click(screen.getByRole('button', { name: 'Invert' }));
    await waitFor(() => expect(shownPixels()).toEqual([245, 235, 225, 255, 55, 45, 35, 128]));
    expect(editorWindow().data).toMatchObject({ dirty: true, canUndo: true });
    const drawn = putImageData.mock.calls.at(-1)![0] as ImageData;
    expect([...drawn.data]).toEqual([245, 235, 225, 255, 55, 45, 35, 128]);

    await chooseMenu('File', 'Undo Adjustment');
    await waitFor(() => expect(shownPixels()).toEqual(DECODED));
    expect(editorWindow().data.canUndo).toBe(false);
  });

  it('rotates, changing the size shown', async () => {
    const user = userEvent.setup();
    await openPhoto();
    const status = () => within(screen.getByRole('region', { name: 'dot.png' })).getByRole('status');
    expect(status()).toHaveTextContent('2 × 1');
    await user.click(screen.getByRole('button', { name: 'Rotate Right' }));
    await waitFor(() => expect(status()).toHaveTextContent('1 × 2'));
  });

  it('applies the brightness slider as a live preview, then Undo resets it', async () => {
    await openPhoto();
    const slider = screen.getByRole('slider', { name: /Brightness/ });
    fireEvent.change(slider, { target: { value: '100' } });
    expect(slider).toHaveValue('100');
    expect(editorWindow().data).toMatchObject({ brightness: 100, dirty: true });
    await waitFor(() => expect(shownPixels()).toEqual([255, 255, 255, 255, 255, 255, 255, 128]));

    fireEvent.change(screen.getByRole('slider', { name: /Contrast/ }), { target: { value: '-100' } });
    await waitFor(() => expect(shownPixels()).toEqual([128, 128, 128, 255, 128, 128, 128, 128]));

    await chooseMenu('File', 'Undo Adjustment');
    await waitFor(() => expect(shownPixels()).toEqual(DECODED));
    expect(editorWindow().data).toMatchObject({ brightness: 0, contrast: 0 });
  });

  it('commits the sliders before another adjustment', async () => {
    const user = userEvent.setup();
    await openPhoto();
    fireEvent.change(screen.getByRole('slider', { name: /Brightness/ }), { target: { value: '-100' } });
    await user.click(screen.getByRole('button', { name: 'Invert' }));
    await waitFor(() => expect(shownPixels()).toEqual([255, 255, 255, 255, 255, 255, 255, 128]));
    expect(editorWindow().data).toMatchObject({ brightness: 0 });
  });

  it('saves a PNG back to its file through writeFile, as PNG', async () => {
    const user = userEvent.setup();
    const id = await openPhoto();
    const writeFile = vi.spyOn(fs(), 'writeFile');
    useFsStore.setState({ writeFile });
    await user.click(screen.getByRole('button', { name: 'Invert' }));
    await waitFor(() => expect(editorWindow().data.dirty).toBe(true));
    await chooseMenu('File', 'Save');
    await waitFor(() => expect(editorWindow().data.dirty).toBe(false));
    expect(toBlob).toHaveBeenCalledWith(expect.any(Function), 'image/png', undefined);
    expect(writeFile).toHaveBeenCalledWith(id, expect.anything());
    expect([...(writeFile.mock.calls[0]![1] as Uint8Array)]).toEqual([...ENCODED]);
    // Saving doesn't reload the photo or lose Undo.
    expect(shownPixels()).toEqual([245, 235, 225, 255, 55, 45, 35, 128]);
    expect(editorWindow().data.canUndo).toBe(true);
  });

  it('refuses to save a photo that is in the Trash', async () => {
    const user = userEvent.setup();
    const id = await openPhoto();
    await fs().trash(id);
    const writeFile = vi.spyOn(fs(), 'writeFile');
    useFsStore.setState({ writeFile });
    await user.click(screen.getByRole('button', { name: 'Invert' }));
    await waitFor(() => expect(editorWindow().data.dirty).toBe(true));
    await chooseMenu('File', 'Save');
    expect(await screen.findByText('"dot.png" is in the Trash, so it can\'t be saved.')).toBeInTheDocument();
    expect(writeFile).not.toHaveBeenCalled();
    expect(editorWindow().data.dirty).toBe(true);
  });

  it('saves a JPEG as JPEG at quality 0.92', async () => {
    const user = userEvent.setup();
    const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xc0, 0x00, 0x11, 0x08, 0x00, 0x01, 0x00, 0x02, 0x03, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
    toBlob.mockImplementation((cb: BlobCallback, type?: string) => cb(new Blob([jpeg], { type })));
    await openPhoto('pic.jpg', jpeg);
    await user.click(screen.getByRole('button', { name: 'Invert' }));
    await chooseMenu('File', 'Save');
    await waitFor(() => expect(editorWindow().data.dirty).toBe(false));
    expect(toBlob).toHaveBeenCalledWith(expect.any(Function), 'image/jpeg', 0.92);
  });

  it('saves a GIF as a new PNG named "… edited.png" and switches to it', async () => {
    const user = userEvent.setup();
    const original = await openPhoto('cat.gif', gifHeader(2, 1));
    await user.click(screen.getByRole('button', { name: 'Grayscale' }));
    await waitFor(() => expect(editorWindow().data.dirty).toBe(true));
    await chooseMenu('File', 'Save');
    const saved = await screen.findByRole('img', { name: 'cat edited.png' });
    expect(saved).toBeInTheDocument();
    const file = children(fs().tree, ROOT).find((n) => n.name === 'cat edited.png')!;
    expect(file.format).toBe('png');
    expect(editorWindow().data).toMatchObject({ fileId: file.id, dirty: false });
    expect(fs().tree[original]?.size).toBe(16);
  });

  it('exports the photo as a download of plain bytes', async () => {
    await openPhoto();
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    await chooseMenu('File', 'Export');
    await waitFor(() => expect(click).toHaveBeenCalled());
    const anchor = click.mock.contexts[0] as HTMLAnchorElement;
    expect(anchor.download).toBe('dot.png');
    const blob = vi.mocked(URL.createObjectURL).mock.calls.at(-1)![0] as Blob;
    expect(blob.type).toBe('application/octet-stream');
  });

  it('asks before closing with unsaved changes, and drops its pixels once closed', async () => {
    const user = userEvent.setup();
    await openPhoto();
    await user.click(screen.getByRole('button', { name: 'Invert' }));
    await waitFor(() => expect(editorWindow().data.dirty).toBe(true));
    const winId = editorWindow().id;
    await user.click(screen.getByRole('button', { name: 'Close dot.png' }));
    expect(screen.getByRole('alertdialog')).toHaveTextContent('Close "dot.png" without saving?');
    await user.click(screen.getByRole('button', { name: "Don't Save" }));
    expect(windows()).toHaveLength(0);
    expect(usePhotoStore.getState().sessions[winId]).toBeUndefined();
  });

  it('treats bad window data as defaults', () => {
    useWindowStore.getState().open('photo-editor', { fileId: '../x', dirty: 'yes', brightness: 1e9, scale: 'huge' });
    render(<Shell />);
    expect(screen.getByText(/There are no photos/)).toBeInTheDocument();
    expect(photoEditorManifest.hasUnsavedChanges?.(editorWindow().data)).toBe(false);
  });
});
