import { act, renderHook, waitFor } from '@testing-library/react';
import type { Mock } from 'vitest';
import { AUDIO_FORMATS, IMAGE_FORMATS } from '../core/filesystem/content';
import { useFsStore } from '../core/filesystem/fsStore';
import { ROOT } from '../core/filesystem/tree';
import { db } from '../core/persistence/db';
import { useFileUrl } from './useFileUrl';

const PNG_SIG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const png = (extra = 0) => new Uint8Array([...PNG_SIG, ...new Array<number>(4 + extra).fill(0)]);
const text = (s: string) => new TextEncoder().encode(s);

const fs = () => useFsStore.getState();
let urls = 0;
let readFile: Mock<ReturnType<typeof useFsStore.getState>['readFile']>;

beforeEach(async () => {
  urls = 0;
  URL.createObjectURL = vi.fn(() => `blob:http://localhost/${++urls}`);
  URL.revokeObjectURL = vi.fn();
  await db.delete();
  await db.open();
  useFsStore.setState({ tree: {}, status: 'loading' });
  await fs().load();
  const real = fs().readFile;
  readFile = vi.fn(real);
  useFsStore.setState({ readFile });
});

const blobAt = (i: number) => vi.mocked(URL.createObjectURL).mock.calls[i]![0] as Blob;

describe('useFileUrl', () => {
  it('loads an allowed file as a blob: URL and revokes it on unmount', async () => {
    const id = await fs().addFile(ROOT, 'dot.png', png());
    const { result, unmount } = renderHook(() => useFileUrl(id, IMAGE_FORMATS));
    expect(result.current).toEqual({ status: 'loading' });
    await waitFor(() => expect(result.current.status).toBe('ready'));
    expect(result.current).toEqual({ status: 'ready', url: 'blob:http://localhost/1', name: 'dot.png', format: 'png' });
    expect(URL.revokeObjectURL).not.toHaveBeenCalled();
    unmount();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:http://localhost/1');
  });

  it('revokes the old URL and makes a new one when the file is rewritten', async () => {
    const id = await fs().addFile(ROOT, 'dot.png', png());
    const { result } = renderHook(() => useFileUrl(id, IMAGE_FORMATS));
    await waitFor(() => expect(result.current.status).toBe('ready'));
    await act(() => fs().writeFile(id, png(8)));
    await waitFor(() => expect(result.current).toMatchObject({ status: 'ready', url: 'blob:http://localhost/2' }));
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:http://localhost/1');
    expect(URL.revokeObjectURL).not.toHaveBeenCalledWith('blob:http://localhost/2');
    expect(blobAt(1).size).toBe(png(8).length);
  });

  it('refuses a disallowed format without reading the file', async () => {
    const id = await fs().addFile(ROOT, 'x.png', text('not a picture'));
    const { result } = renderHook(() => useFileUrl(id, IMAGE_FORMATS));
    expect(result.current).toEqual({ status: 'error', message: '"x.png" isn\'t a file this application can open.' });
    await act(async () => {});
    expect(readFile).not.toHaveBeenCalled();
    expect(URL.createObjectURL).not.toHaveBeenCalled();
  });

  it('refuses an image when only audio is allowed', async () => {
    const id = await fs().addFile(ROOT, 'dot.png', png());
    const { result } = renderHook(() => useFileUrl(id, AUDIO_FORMATS));
    expect(result.current.status).toBe('error');
    expect(readFile).not.toHaveBeenCalled();
  });

  it('takes the blob type from the detected format, not the name', async () => {
    const id = await fs().addFile(ROOT, 'holiday.gif', png());
    const { result } = renderHook(() => useFileUrl(id, IMAGE_FORMATS));
    await waitFor(() => expect(result.current).toMatchObject({ status: 'ready', format: 'png' }));
    expect(blobAt(0).type).toBe('image/png');
  });

  it.each([
    ['an unknown id', '0f8fad5b-d9cb-469f-a165-70867728950e'],
    ['a folder', ROOT],
    ['a non-string', 42],
    ['undefined', undefined],
  ])('gives the error state for %s', (_, fileId) => {
    const { result } = renderHook(() => useFileUrl(fileId, IMAGE_FORMATS));
    expect(result.current).toEqual({ status: 'error', message: "This file can't be found." });
    expect(readFile).not.toHaveBeenCalled();
  });

  it('gives the error state, and revokes, when the file is deleted', async () => {
    const id = await fs().addFile(ROOT, 'dot.png', png());
    const { result } = renderHook(() => useFileUrl(id, IMAGE_FORMATS));
    await waitFor(() => expect(result.current.status).toBe('ready'));
    await act(async () => {
      await fs().trash(id);
      await fs().emptyTrash();
    });
    expect(result.current).toEqual({ status: 'error', message: "This file can't be found." });
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:http://localhost/1');
  });

  it('reports a read failure as an error', async () => {
    const id = await fs().addFile(ROOT, 'dot.png', png());
    readFile.mockRejectedValueOnce(new Error('boom'));
    const { result } = renderHook(() => useFileUrl(id, IMAGE_FORMATS));
    await waitFor(() => expect(result.current).toEqual({ status: 'error', message: "The file couldn't be read." }));
    expect(URL.createObjectURL).not.toHaveBeenCalled();
  });

  it('makes no URL if unmounted before the read finishes', async () => {
    const id = await fs().addFile(ROOT, 'dot.png', png());
    let finish: (b: Uint8Array<ArrayBuffer>) => void = () => {};
    readFile.mockReturnValueOnce(new Promise((r) => (finish = r)));
    const { unmount } = renderHook(() => useFileUrl(id, IMAGE_FORMATS));
    unmount();
    await act(async () => finish(png()));
    expect(URL.createObjectURL).not.toHaveBeenCalled();
  });

  it('refuses the file when the check finds a problem, without making a URL', async () => {
    const id = await fs().addFile(ROOT, 'dot.png', png());
    const check = vi.fn(() => 'Too big.');
    const { result } = renderHook(() => useFileUrl(id, IMAGE_FORMATS, { check }));
    await waitFor(() => expect(result.current).toEqual({ status: 'error', message: 'Too big.' }));
    expect(check).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ id, format: 'png' }));
    expect([...(check.mock.calls[0] as unknown[])[0] as Uint8Array]).toEqual([...png()]);
    expect(URL.createObjectURL).not.toHaveBeenCalled();
  });

  it('loads the file when the check passes', async () => {
    const id = await fs().addFile(ROOT, 'dot.png', png());
    const check = vi.fn(() => null);
    const { result } = renderHook(() => useFileUrl(id, IMAGE_FORMATS, { check }));
    await waitFor(() => expect(result.current).toMatchObject({ status: 'ready', url: 'blob:http://localhost/1' }));
    expect(check).toHaveBeenCalledTimes(1);
  });

  it('treats a check that throws as a read failure', async () => {
    const id = await fs().addFile(ROOT, 'dot.png', png());
    const check = () => {
      throw new Error('bad');
    };
    const { result } = renderHook(() => useFileUrl(id, IMAGE_FORMATS, { check }));
    await waitFor(() => expect(result.current).toEqual({ status: 'error', message: "The file couldn't be read." }));
    expect(URL.createObjectURL).not.toHaveBeenCalled();
  });

  // Known issues, kept as expected failures so they are noticed when fixed (see the Phase 3 report).
  // The reload key includes `modified`, which a rename also bumps, so renaming an open file revokes and
  // reloads its URL (a playing sound stops).
  it('keeps the same URL when the file is only renamed', async () => {
    const id = await fs().addFile(ROOT, 'dot.png', png());
    const { result } = renderHook(() => useFileUrl(id, IMAGE_FORMATS));
    await waitFor(() => expect(result.current.status).toBe('ready'));
    await new Promise((r) => setTimeout(r, 2));
    await act(() => fs().rename(id, 'spot.png'));
    await act(async () => {});
    expect(URL.revokeObjectURL).not.toHaveBeenCalled();
    expect(result.current).toMatchObject({ status: 'ready', name: 'spot.png', url: 'blob:http://localhost/1' });
  });

  // ...and a rewrite with the same size in the same millisecond keeps the same key, so the old bytes stay shown.
  it('reloads when the file is rewritten with new bytes of the same size in the same millisecond', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(1_700_000_000_000);
    try {
      const id = await fs().addFile(ROOT, 'dot.png', png());
      const { result } = renderHook(() => useFileUrl(id, IMAGE_FORMATS));
      await waitFor(() => expect(result.current.status).toBe('ready'));
      const other = png();
      other[10] = 1;
      await act(() => fs().writeFile(id, other));
      await waitFor(() => expect(result.current).toMatchObject({ url: 'blob:http://localhost/2' }), { timeout: 200 });
    } finally {
      vi.restoreAllMocks();
    }
  });
});
