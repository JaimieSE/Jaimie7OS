import { desktopPatternBits, isPatternId, PAINT_PATTERNS, patternBits } from './paintPatterns';
import { exportName, paintState, validSelection } from './paintState';

const ID = '0f8fad5b-d9cb-469f-a165-70867728950e';

describe('paintState', () => {
  it('has safe defaults', () => {
    expect(paintState({})).toEqual({
      fileId: null, title: 'untitled', dirty: false, width: 512, height: 342, tool: 'pencil', pattern: 'black',
      brushShape: 'round', brushSize: 4, zoom: 1, panel: null, canUndo: false, selection: null,
    });
  });

  it('keeps valid values', () => {
    const s = paintState({
      fileId: ID, title: 'cat.png', dirty: true, width: 1024, height: 1, tool: 'oval-filled', pattern: 'bricks',
      brushShape: 'square', brushSize: 8, zoom: 4, panel: 'open', canUndo: true, selection: { x: 0, y: 0, width: 1024, height: 1 },
    });
    expect(s).toMatchObject({ fileId: ID, title: 'cat.png', dirty: true, width: 1024, height: 1, tool: 'oval-filled', zoom: 4, panel: 'open' });
    expect(s.selection).toEqual({ x: 0, y: 0, width: 1024, height: 1 });
  });

  it.each([
    { fileId: '../etc' }, { fileId: 42 }, { fileId: ID.toUpperCase() }, { title: '' }, { title: 'x'.repeat(256) }, { title: {} },
    { dirty: 'yes' }, { tool: 'spray' }, { tool: '__proto__' }, { pattern: 'toString' }, { brushSize: 3 }, { zoom: 3 }, { panel: 'save' },
    { canUndo: 1 }, { width: 2000, height: 10 }, { width: 10 }, { width: -5, height: 5 }, { width: '512', height: '342' },
  ])('ignores hostile %j', (data) => {
    const s = paintState(data);
    const d = paintState({});
    for (const key of Object.keys(data)) {
      const k = key === 'width' || key === 'height' ? 'width' : (key as keyof typeof s);
      expect(s[k]).toEqual(d[k]);
    }
    expect([s.width, s.height]).toEqual([512, 342]);
  });

  it.each([
    null, 'x', [], { x: 0, y: 0, width: 0, height: 1 }, { x: -1, y: 0, width: 2, height: 2 }, { x: 0, y: 0, width: 513, height: 1 },
    { x: 0.5, y: 0, width: 2, height: 2 }, { x: 0, y: 0, width: Infinity, height: 2 }, { x: '0', y: 0, width: 2, height: 2 },
  ])('rejects selection %j', (sel) => expect(validSelection(sel, 512, 342)).toBeNull());
});

describe('exportName', () => {
  it.each([
    ['untitled', 'untitled.png'], ['cat.png', 'cat.png'], ['CAT.PNG', 'CAT.PNG'], ['photo.jpg', 'photo.png'], ['  ', 'untitled.png'], ['a.txt', 'a.txt.png'],
  ])('%j exports as %j', (title, name) => expect(exportName(title)).toBe(name));
});

describe('patterns', () => {
  it('reads the desktop patterns as 8x8 bits', () => {
    expect(desktopPatternBits('gray').reduce((n, v) => n + v, 0)).toBe(32);
    expect(desktopPatternBits('plain').every((v) => v === 0)).toBe(true);
    expect(desktopPatternBits('lines').slice(0, 8).every((v) => v === 1)).toBe(true);
  });

  it('offers black first and white as "White", with unique ids', () => {
    expect(PAINT_PATTERNS[0]?.id).toBe('black');
    expect(PAINT_PATTERNS.find((p) => p.id === 'plain')?.label).toBe('White');
    expect(new Set(PAINT_PATTERNS.map((p) => p.id)).size).toBe(PAINT_PATTERNS.length);
    expect(patternBits('black').every((v) => v === 1)).toBe(true);
  });

  it.each(['', 'BLACK', 'constructor', 7, null])('rejects pattern id %j', (id) => expect(isPatternId(id)).toBe(false));
});
