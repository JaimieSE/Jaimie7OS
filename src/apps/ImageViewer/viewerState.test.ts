import type { FsNode } from '../../core/filesystem/tree';
import { IMAGE_FORMATS } from '../../core/filesystem/content';
import { fileProblem, readFileId, viewerState } from './viewerState';

const ID = '0f8fad5b-d9cb-469f-a165-70867728950e';
const file = (over: Partial<FsNode> = {}): FsNode => ({
  id: ID, parentId: 'root', name: 'x.png', kind: 'file', format: 'png', size: 1, created: 1, modified: 1, ...over,
});

describe('readFileId', () => {
  it('accepts a UUID', () => expect(readFileId({ fileId: ID })).toBe(ID));
  it.each([undefined, null, 42, {}, [], '', 'root', 'trash', '../etc', `${ID} `, ID.toUpperCase(), 'x'.repeat(10000)])(
    'rejects %j',
    (fileId) => expect(readFileId({ fileId })).toBeNull(),
  );
});

describe('viewerState', () => {
  it('defaults to fit', () => expect(viewerState({})).toEqual({ fileId: null, scale: 'fit' }));
  it('keeps actual size', () => expect(viewerState({ fileId: ID, scale: 'actual' })).toEqual({ fileId: ID, scale: 'actual' }));
  it.each(['ACTUAL', 1, null, 'zoom'])('treats scale %j as fit', (scale) => expect(viewerState({ scale }).scale).toBe('fit'));
});

describe('fileProblem', () => {
  const missing = "This image can't be found.";
  it('reports a missing node', () => expect(fileProblem(undefined, IMAGE_FORMATS, missing, 'an image')).toBe(missing));
  it('reports a folder as missing', () =>
    expect(fileProblem(file({ kind: 'folder', format: undefined }), IMAGE_FORMATS, missing, 'an image')).toBe(missing));
  it('names a file of the wrong format', () =>
    expect(fileProblem(file({ format: 'text' }), IMAGE_FORMATS, missing, 'an image')).toBe('"x.png" isn\'t an image this application can open.'));
  it('reports a file with no format as wrong', () =>
    expect(fileProblem(file({ format: undefined }), IMAGE_FORMATS, missing, 'an image')).toMatch(/isn't an image/));
  it('accepts an allowed format', () => expect(fileProblem(file(), IMAGE_FORMATS, missing, 'an image')).toBeNull());
});
