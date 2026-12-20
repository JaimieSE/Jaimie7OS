import type { FsNode, Tree } from '../../core/filesystem/tree';
import { editedName, listPhotos, photoState, saveTarget } from './photoState';

const ID = '0f8fad5b-d9cb-469f-a165-70867728950e';

describe('photoState', () => {
  it('has safe defaults', () =>
    expect(photoState({})).toEqual({
      fileId: null, title: 'Photo Editor', dirty: false, canUndo: false, scale: 'fit', brightness: 0, contrast: 0, choosing: false,
    }));
  it('keeps good values', () =>
    expect(photoState({ fileId: ID, title: 'a.png', dirty: true, canUndo: true, scale: 'actual', brightness: -100, contrast: 100, choosing: true })).toEqual({
      fileId: ID, title: 'a.png', dirty: true, canUndo: true, scale: 'actual', brightness: -100, contrast: 100, choosing: true,
    }));
  it.each([101, -101, 1.5, NaN, Infinity, '10', null])('treats slider value %j as 0', (v) => {
    expect(photoState({ brightness: v, contrast: v })).toMatchObject({ brightness: 0, contrast: 0 });
  });
  it.each(['', '   ', 'x'.repeat(256), 42])('treats title %j as the app name', (title) => expect(photoState({ title }).title).toBe('Photo Editor'));
  it('is never dirty without a file, and rejects a bad file id', () => {
    expect(photoState({ dirty: true, canUndo: true })).toMatchObject({ dirty: false, canUndo: false });
    expect(photoState({ fileId: 'root', dirty: true }).fileId).toBeNull();
    expect(photoState({ fileId: ID, dirty: 'true' }).dirty).toBe(false);
  });
});

describe('saveTarget', () => {
  it('keeps PNG and JPEG, and turns GIF and WebP into a new PNG', () => {
    expect(saveTarget('png')).toEqual({ mime: 'image/png', newFile: false });
    expect(saveTarget('jpeg')).toEqual({ mime: 'image/jpeg', newFile: false });
    expect(saveTarget('gif')).toEqual({ mime: 'image/png', newFile: true });
    expect(saveTarget('webp')).toEqual({ mime: 'image/png', newFile: true });
  });
});

describe('editedName', () => {
  it.each([
    ['cat.gif', 'cat edited.png'],
    ['my.cat.webp', 'my.cat edited.png'],
    ['noext', 'noext edited.png'],
    ['.gif', '.gif edited.png'],
    ['  .gif', 'photo edited.png'],
  ])('%s → %s', (name, out) => expect(editedName(name)).toBe(out));
  it('stays within 255 characters', () => expect(editedName(`${'a'.repeat(251)}.gif`)).toHaveLength(255));
});

describe('listPhotos', () => {
  const node = (id: string, parentId: string | null, name: string, over: Partial<FsNode> = {}): FsNode => ({
    id, parentId, name, kind: 'file', format: 'png', size: 1, created: 1, modified: 1, ...over,
  });
  const tree: Tree = {
    root: node('root', null, 'Seven HD', { kind: 'folder', format: undefined }),
    trash: node('trash', null, 'Trash', { kind: 'folder', format: undefined }),
    pics: node('pics', 'root', 'Pictures', { kind: 'folder', format: undefined }),
    b: node('b', 'pics', 'b.jpg', { format: 'jpeg' }),
    a: node('a', 'root', 'a.gif', { format: 'gif' }),
    t: node('t', 'root', 'fake.png', { format: 'text' }),
    s: node('s', 'root', 'song.wav', { format: 'wav' }),
    old: node('old', 'trash', 'old.png'),
  };
  it('lists images outside the Trash by path, sorted', () =>
    expect(listPhotos(tree)).toEqual([{ id: 'a', path: '/a.gif' }, { id: 'b', path: '/Pictures/b.jpg' }]));
  it('is empty for an empty tree', () => expect(listPhotos({})).toEqual([]));
});
