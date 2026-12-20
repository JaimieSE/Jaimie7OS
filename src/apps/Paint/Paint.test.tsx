import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import { registry } from '../../core/applications/registry';
import { useFsStore } from '../../core/filesystem/fsStore';
import { children, ROOT, type FsNode } from '../../core/filesystem/tree';
import { db } from '../../core/persistence/db';
import { DEFAULT_SETTINGS } from '../../core/settings/settings';
import { useSettingsStore } from '../../core/settings/settingsStore';
import { useWindowStore } from '../../core/windows/windowStore';
import { ContextMenu } from '../../shell/ContextMenu/ContextMenu';
import { Desktop } from '../../shell/Desktop/Desktop';
import { useDesktopStore } from '../../shell/Desktop/desktopStore';
import { AlertDialog } from '../../shell/Dialogs/AlertDialog';
import { useAlertStore } from '../../shell/Dialogs/alertStore';
import { MenuBar } from '../../shell/MenuBar/MenuBar';
import { registerApps } from '..';
import { getPixel } from './paintCore';
import { docCount, getDoc } from './paintDocs';
import { paintManifest } from './manifest';

registerApps();

function Shell() {
  return (
    <>
      <MenuBar />
      <Desktop />
      <ContextMenu />
      <AlertDialog />
    </>
  );
}

/** A PNG header: signature and an IHDR chunk saying width x height. The image data needn't be valid. */
function pngHeader(width: number, height: number): Uint8Array<ArrayBuffer> {
  const b = new Uint8Array(33);
  b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
  new DataView(b.buffer).setUint32(16, width);
  new DataView(b.buffer).setUint32(20, height);
  b[24] = 8;
  return b;
}

/** What the stubbed canvas.toBlob "encodes". */
const ENCODED = pngHeader(512, 342);

const fs = () => useFsStore.getState();
const windows = () => useWindowStore.getState().windows;
const node = (name: string, parentId = ROOT): FsNode => {
  const n = children(fs().tree, parentId).find((c) => c.name === name);
  if (!n) throw new Error(`No item named ${name}`);
  return n;
};
const docsId = () => node('Documents').id;
const canvas = () => screen.getByLabelText(/^Picture, /);

async function choose(user: UserEvent, menu: string, item: RegExp) {
  await user.click(screen.getByRole('menuitem', { name: menu }));
  await user.click(within(screen.getByRole('menu', { name: menu })).getByRole('menuitem', { name: item }));
}

function drag(from: [number, number], to: [number, number]) {
  const c = canvas();
  fireEvent.pointerDown(c, { clientX: from[0], clientY: from[1], button: 0, pointerId: 1 });
  fireEvent.pointerMove(c, { clientX: (from[0] + to[0]) / 2, clientY: (from[1] + to[1]) / 2, pointerId: 1 });
  fireEvent.pointerMove(c, { clientX: to[0], clientY: to[1], pointerId: 1 });
  fireEvent.pointerUp(c, { clientX: to[0], clientY: to[1], pointerId: 1 });
}

const toBlob = vi.fn((cb: BlobCallback) => cb(new Blob([ENCODED], { type: 'image/png' })));

beforeAll(() => {
  // jsdom has no canvas: a stand-in that keeps pixel buffers and encodes to a fixed PNG.
  const ctx = {
    createImageData: (w: number, h: number) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }),
    putImageData: vi.fn(),
    drawImage: vi.fn(),
    getImageData: vi.fn(),
  };
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((() => ctx) as unknown as HTMLCanvasElement['getContext']);
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(toBlob);
});

beforeEach(async () => {
  await db.delete();
  await db.open();
  useFsStore.setState({ tree: {}, status: 'loading' });
  await fs().load();
  useWindowStore.setState({ windows: [], nextZ: 1, nextId: 1 });
  useDesktopStore.setState({ selectedIcon: null, contextMenu: null, phase: 'running' });
  useAlertStore.setState({ alert: null });
  useSettingsStore.setState({ settings: { ...DEFAULT_SETTINGS, menuBlinks: 0 }, storage: 'ok' });
  toBlob.mockClear();
});

function openPaint(data = {}) {
  const id = useWindowStore.getState().open('paint', data)!;
  render(<Shell />);
  return id;
}

describe('registration', () => {
  it('is registered, in the SEVEN menu, and leaves PNG files to Image Viewer', async () => {
    expect(registry.get('paint')).toBe(paintManifest);
    expect(registry.forFile('cat.png')?.id).toBe('image-viewer');
    const user = userEvent.setup();
    render(<Shell />);
    await choose(user, 'System', /^Paint$/);
    expect(windows().map((w) => w.appId)).toEqual(['paint']);
    expect(screen.getByRole('region', { name: 'untitled' })).toBeInTheDocument();
    expect(canvas()).toHaveAttribute('width', '512');
    expect(canvas()).toHaveAttribute('height', '342');
  });

  it('reports unsaved changes only when dirty', () => {
    expect(paintManifest.hasUnsavedChanges?.({ dirty: true })).toBe(true);
    expect(paintManifest.hasUnsavedChanges?.({ dirty: 1 })).toBe(false);
    expect(paintManifest.hasUnsavedChanges?.({})).toBe(false);
  });
});

describe('tools', () => {
  it('chooses a tool by clicking or with the arrow keys', async () => {
    const user = userEvent.setup();
    openPaint();
    const tools = screen.getByRole('toolbar', { name: 'Tools' });
    expect(within(tools).getByRole('button', { name: 'Pencil' })).toHaveAttribute('aria-pressed', 'true');
    await user.click(within(tools).getByRole('button', { name: 'Rectangle' }));
    expect(within(tools).getByRole('button', { name: 'Rectangle' })).toHaveAttribute('aria-pressed', 'true');
    expect(within(tools).getByRole('button', { name: 'Pencil' })).toHaveAttribute('aria-pressed', 'false');

    await user.keyboard('{ArrowDown}');
    const next = within(tools).getByRole('button', { name: 'Filled Rectangle' });
    expect(next).toHaveAttribute('aria-pressed', 'true');
    expect(next).toHaveFocus();
    await user.keyboard('{Home}');
    expect(within(tools).getByRole('button', { name: 'Select' })).toHaveFocus();

    const patterns = screen.getByRole('toolbar', { name: 'Patterns' });
    await user.click(within(patterns).getByRole('button', { name: 'Gray' }));
    expect(within(patterns).getByRole('button', { name: 'Gray' })).toHaveAttribute('aria-pressed', 'true');
    expect(windows()[0]!.data.pattern).toBe('gray');
  });

  it('draws a filled rectangle by dragging, and Undo Paint takes it back', async () => {
    const user = userEvent.setup();
    const id = openPaint({ tool: 'rect-filled' });
    drag([10, 10], [20, 15]);
    const bitmap = () => getDoc(id)!.bitmap;
    expect(getPixel(bitmap(), 15, 12)).toBe(1);
    expect(getPixel(bitmap(), 21, 12)).toBe(0);
    expect(windows()[0]!.data).toMatchObject({ dirty: true, canUndo: true });

    await choose(user, 'File', /^Undo Paint/);
    expect(getPixel(bitmap(), 15, 12)).toBe(0);
  });

  it('draws with the pencil, fills, and selects, inverts and moves an area', async () => {
    const user = userEvent.setup();
    const id = openPaint();
    const b = () => getDoc(id)!.bitmap;
    drag([5, 5], [5, 30]);
    expect(getPixel(b(), 5, 20)).toBe(1);

    await user.click(screen.getByRole('button', { name: 'Paint Bucket' }));
    fireEvent.pointerDown(canvas(), { clientX: 100, clientY: 100, button: 0 });
    fireEvent.pointerUp(canvas(), { clientX: 100, clientY: 100 });
    expect(getPixel(b(), 300, 300)).toBe(1);
    expect(getPixel(b(), 5, 20)).toBe(1);

    await user.click(screen.getByRole('button', { name: 'Select' }));
    drag([0, 0], [9, 9]);
    expect(windows()[0]!.data.selection).toEqual({ x: 0, y: 0, width: 10, height: 10 });
    await choose(user, 'File', /^Invert Selection/);
    expect(getPixel(b(), 0, 0)).toBe(0);
    expect(getPixel(b(), 10, 10)).toBe(1);
    drag([2, 2], [102, 2]);
    expect(windows()[0]!.data.selection).toEqual({ x: 100, y: 0, width: 10, height: 10 });
    expect(getPixel(b(), 100, 0)).toBe(0);
    expect(getPixel(b(), 0, 0)).toBe(0);
    expect(getPixel(b(), 50, 0)).toBe(1);
  });
});

describe('saving', () => {
  it('saves a new picture as untitled.png in Documents, then writes to the same file', async () => {
    const user = userEvent.setup();
    openPaint({ tool: 'rect' });
    drag([10, 10], [40, 40]);
    await user.keyboard('{Alt>}s{/Alt}');
    await waitFor(() => expect(windows()[0]!.data.dirty).toBe(false));
    const saved = node('untitled.png', docsId());
    expect(saved.format).toBe('png');
    expect(windows()[0]!.data).toMatchObject({ fileId: saved.id, title: 'untitled.png' });
    expect([...(await db.contents.get(saved.id))!.bytes]).toEqual([...ENCODED]);
    expect(toBlob).toHaveBeenCalledWith(expect.any(Function), 'image/png');
    expect(screen.getByRole('region', { name: 'untitled.png' })).toBeInTheDocument();

    drag([50, 50], [60, 60]);
    expect(windows()[0]!.data.dirty).toBe(true);
    await choose(user, 'File', /^Save/);
    await waitFor(() => expect(windows()[0]!.data.dirty).toBe(false));
    expect(toBlob).toHaveBeenCalledTimes(2);
    expect(children(fs().tree, docsId()).filter((n) => n.name.endsWith('.png'))).toHaveLength(1);
  });
});

describe('closing', () => {
  it('asks before closing unsaved work, and forgets the picture once closed', async () => {
    const user = userEvent.setup();
    openPaint({ tool: 'oval' });
    drag([10, 10], [40, 30]);
    expect(docCount()).toBe(1);

    await user.click(screen.getByRole('button', { name: 'Close untitled' }));
    let alert = screen.getByRole('alertdialog', { name: 'Close "untitled" without saving?' });
    await user.click(within(alert).getByRole('button', { name: 'Cancel' }));
    expect(windows()).toHaveLength(1);

    await user.click(screen.getByRole('button', { name: 'Close untitled' }));
    alert = screen.getByRole('alertdialog', { name: 'Close "untitled" without saving?' });
    await user.click(within(alert).getByRole('button', { name: "Don't Save" }));
    expect(windows()).toHaveLength(0);
    expect(docCount()).toBe(0);
  });

  it('closes a clean picture without asking', async () => {
    const user = userEvent.setup();
    openPaint();
    await user.click(screen.getByRole('button', { name: 'Close untitled' }));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(windows()).toHaveLength(0);
  });
});

describe('opening pictures', () => {
  async function openFromChooser(user: UserEvent, path: string) {
    await choose(user, 'File', /^Open Picture/);
    const dialog = screen.getByRole('dialog', { name: 'Open Picture' });
    await user.selectOptions(within(dialog).getByRole('listbox', { name: 'Open a picture:' }), path);
    await user.click(within(dialog).getByRole('button', { name: 'Open' }));
  }

  it('lists only pictures outside the Trash', async () => {
    const user = userEvent.setup();
    await fs().addFile(docsId(), 'a.png', pngHeader(4, 4));
    const old = await fs().addFile(ROOT, 'old.png', pngHeader(4, 4));
    await fs().trash(old);
    openPaint();
    await choose(user, 'File', /^Open Picture/);
    const list = screen.getByRole('listbox', { name: 'Open a picture:' });
    expect(within(list).getAllByRole('option').map((o) => o.textContent)).toEqual(['/Documents/a.png']);
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog', { name: 'Open Picture' })).not.toBeInTheDocument();
  });

  it('refuses an image over 4096 x 4096 before decoding it', async () => {
    const user = userEvent.setup();
    await fs().addFile(docsId(), 'huge.png', pngHeader(5000, 5000));
    const createUrl = vi.spyOn(URL, 'createObjectURL');
    openPaint();
    await openFromChooser(user, '/Documents/huge.png');
    expect(await screen.findByRole('alertdialog', { name: /"huge\.png" is too big to open \(5000 × 5000\)/ })).toBeInTheDocument();
    expect(createUrl).not.toHaveBeenCalled();
    expect(windows()).toHaveLength(1);
    createUrl.mockRestore();
  });

  it('refuses an image over 1024 x 1024, which Paint can\'t edit', async () => {
    const user = userEvent.setup();
    await fs().addFile(docsId(), 'wide.png', pngHeader(2000, 10));
    openPaint();
    await openFromChooser(user, '/Documents/wide.png');
    expect(await screen.findByRole('alertdialog', { name: /"wide\.png" is too big for Paint \(2000 × 10\)\. The largest is 1024 × 1024\./ })).toBeInTheDocument();
  });

  it('shows a message when a window is given a file that isn\'t a picture', async () => {
    const welcome = node('Welcome.txt', docsId());
    openPaint({ fileId: welcome.id });
    expect(await screen.findByText('"Welcome.txt" isn\'t a picture Paint can open.')).toBeInTheDocument();
  });
});

describe('new pictures', () => {
  it('opens a new window at the size chosen', async () => {
    const user = userEvent.setup();
    openPaint();
    await choose(user, 'File', /^New Picture/);
    const dialog = screen.getByRole('dialog', { name: 'New Picture' });
    await user.click(within(dialog).getByRole('radio', { name: /1024 × 1024/ }));
    await user.click(within(dialog).getByRole('button', { name: 'Create' }));
    expect(windows()).toHaveLength(2);
    expect(windows()[1]!.data).toMatchObject({ width: 1024, height: 1024 });
    await waitFor(() => expect(screen.getAllByLabelText(/^Picture, /).some((c) => c.getAttribute('width') === '1024')).toBe(true));
  });
});
