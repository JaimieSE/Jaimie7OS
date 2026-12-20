import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { registry } from '../../core/applications/registry';
import { useFsStore } from '../../core/filesystem/fsStore';
import { ROOT } from '../../core/filesystem/tree';
import { db } from '../../core/persistence/db';
import { DEFAULT_SETTINGS } from '../../core/settings/settings';
import { useSettingsStore } from '../../core/settings/settingsStore';
import { useWindowStore } from '../../core/windows/windowStore';
import { Desktop } from '../../shell/Desktop/Desktop';
import { useDesktopStore } from '../../shell/Desktop/desktopStore';
import { useAlertStore } from '../../shell/Dialogs/alertStore';
import { MenuBar } from '../../shell/MenuBar/MenuBar';
import { registerApps } from '..';

registerApps();

// A valid 1x1 PNG.
const PNG = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52, 0x00, 0x00, 0x00, 0x01,
  0x00, 0x00, 0x00, 0x01, 0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4, 0x89, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x44, 0x41,
  0x54, 0x78, 0x9c, 0x63, 0x60, 0x00, 0x00, 0x00, 0x02, 0x00, 0x01, 0xe5, 0x27, 0xde, 0xfc, 0x00, 0x00, 0x00, 0x00, 0x49,
  0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82,
]);

/** The 1x1 PNG with its IHDR rewritten to claim `width` x `height`. Only the header is read, so the CRC doesn't matter. */
function pngClaiming(width: number, height: number) {
  const b = PNG.slice();
  new DataView(b.buffer).setUint32(16, width);
  new DataView(b.buffer).setUint32(20, height);
  return b;
}

const fs = () => useFsStore.getState();
const windows = () => useWindowStore.getState().windows;
let urls = 0;

function Shell() {
  return (
    <>
      <MenuBar />
      <Desktop />
    </>
  );
}

const open = (fileId: unknown) => useWindowStore.getState().open('image-viewer', { fileId });

beforeEach(async () => {
  urls = 0;
  URL.createObjectURL = vi.fn(() => `blob:http://localhost/${++urls}`);
  URL.revokeObjectURL = vi.fn();
  await db.delete();
  await db.open();
  useFsStore.setState({ tree: {}, status: 'loading' });
  await fs().load();
  useWindowStore.setState({ windows: [], nextZ: 1, nextId: 1 });
  useDesktopStore.setState({ selectedIcon: null, contextMenu: null, phase: 'running' });
  useAlertStore.setState({ alert: null });
  useSettingsStore.setState({ settings: { ...DEFAULT_SETTINGS, menuBlinks: 0 }, storage: 'ok' });
});

describe('registration', () => {
  it('is registered and opens image files whatever the case of the extension', () => {
    expect(registry.get('image-viewer')?.name).toBe('Image Viewer');
    expect(registry.forFile('photo.JPG')?.id).toBe('image-viewer');
    expect(registry.forFile('photo.webp')?.id).toBe('image-viewer');
  });
});

describe('Image Viewer', () => {
  it('shows a stored image through a blob: URL, titled with its name, and revokes the URL on close', async () => {
    const id = await fs().addFile(ROOT, 'dot.png', PNG.slice());
    const winId = open(id)!;
    render(<Shell />);
    const img = await screen.findByRole('img', { name: 'dot.png' });
    expect(img).toHaveAttribute('src', 'blob:http://localhost/1');
    expect(screen.getByRole('region', { name: 'dot.png' })).toBeInTheDocument();
    const blob = vi.mocked(URL.createObjectURL).mock.calls[0]![0] as Blob;
    expect(blob.type).toBe('image/png');

    act(() => useWindowStore.getState().close(winId));
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:http://localhost/1');
  });

  it('follows a rename in the title', async () => {
    const id = await fs().addFile(ROOT, 'dot.png', PNG.slice());
    open(id);
    render(<Shell />);
    await screen.findByRole('img', { name: 'dot.png' });
    await act(() => fs().rename(id, 'spot.png'));
    expect(screen.getByRole('region', { name: 'spot.png' })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'spot.png' })).toBeInTheDocument();
  });

  it('switches between Fit in Window and Actual Size from the View menu', async () => {
    const user = userEvent.setup();
    const id = await fs().addFile(ROOT, 'dot.png', PNG.slice());
    open(id);
    render(<Shell />);
    await screen.findByRole('img', { name: 'dot.png' });

    await user.click(screen.getByRole('menuitem', { name: 'View' }));
    const view = screen.getByRole('menu', { name: 'View' });
    expect(within(view).getByRole('menuitemcheckbox', { name: /Fit in Window/ })).toHaveAttribute('aria-checked', 'true');
    await user.click(within(view).getByRole('menuitemcheckbox', { name: /Actual Size/ }));
    expect(windows()[0]!.data.scale).toBe('actual');

    await user.click(screen.getByRole('menuitem', { name: 'View' }));
    const again = screen.getByRole('menu', { name: 'View' });
    expect(within(again).getByRole('menuitemcheckbox', { name: /Actual Size/ })).toHaveAttribute('aria-checked', 'true');
    expect(within(again).getByRole('menuitemcheckbox', { name: /Fit in Window/ })).toHaveAttribute('aria-checked', 'false');
  });

  it('refuses a text file with an image name, without reading it', async () => {
    const id = await fs().addFile(ROOT, 'x.png', new TextEncoder().encode('not a picture'));
    open(id);
    render(<Shell />);
    expect(screen.getByText('"x.png" isn\'t an image this application can open.')).toBeInTheDocument();
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
    expect(URL.createObjectURL).not.toHaveBeenCalled();
  });

  it.each([
    ['a missing file', '0f8fad5b-d9cb-469f-a165-70867728950e'],
    ['a malformed id', '<b>'],
    ['no id at all', undefined],
  ])('says the image can\'t be found for %s', (_, fileId) => {
    open(fileId);
    render(<Shell />);
    expect(screen.getByText("This image can't be found.")).toBeInTheDocument();
  });

  it('says the image is damaged when it fails to decode', async () => {
    const id = await fs().addFile(ROOT, 'dot.png', PNG.slice());
    open(id);
    render(<Shell />);
    fireEvent.error(await screen.findByRole('img', { name: 'dot.png' }));
    expect(screen.getByText('This image is damaged.')).toBeInTheDocument();
  });

  it('says the image can\'t be found once it is deleted', async () => {
    const id = await fs().addFile(ROOT, 'dot.png', PNG.slice());
    open(id);
    render(<Shell />);
    await screen.findByRole('img', { name: 'dot.png' });
    await act(async () => {
      await fs().trash(id);
      await fs().emptyTrash();
    });
    expect(screen.getByText("This image can't be found.")).toBeInTheDocument();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:http://localhost/1');
  });

  it('refuses an image whose header is over 4096 x 4096 without decoding it', async () => {
    const id = await fs().addFile(ROOT, 'huge.png', pngClaiming(5000, 5000));
    open(id);
    render(<Shell />);
    expect(await screen.findByText('"huge.png" is too big to open (5000 × 5000). The largest is 4096 × 4096.')).toBeInTheDocument();
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
    expect(URL.createObjectURL).not.toHaveBeenCalled();
  });

  it('refuses an image with a damaged header without decoding it', async () => {
    const id = await fs().addFile(ROOT, 'bad.png', pngClaiming(0, 3));
    open(id);
    render(<Shell />);
    expect(await screen.findByText(/"bad.png" is damaged/)).toBeInTheDocument();
    expect(URL.createObjectURL).not.toHaveBeenCalled();
  });

  it('opens the image in Photo Editor from File > Edit in Photo Editor', async () => {
    const user = userEvent.setup();
    const id = await fs().addFile(ROOT, 'dot.png', PNG.slice());
    open(id);
    render(<Shell />);
    await screen.findByRole('img', { name: 'dot.png' });
    await user.click(screen.getByRole('menuitem', { name: 'File' }));
    await user.click(within(screen.getByRole('menu', { name: 'File' })).getByRole('menuitem', { name: 'Edit in Photo Editor' }));
    const editor = windows().find((w) => w.appId === 'photo-editor');
    expect(editor?.data).toMatchObject({ fileId: id });
  });
});
