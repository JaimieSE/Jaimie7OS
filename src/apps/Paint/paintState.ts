import type { WindowData } from '../../core/applications/types';
import { MAX_NAME } from '../../core/filesystem/tree';
import { BRUSH_SIZES, DEFAULT_HEIGHT, DEFAULT_WIDTH, validSide, type BrushShape, type BrushSize, type Rect } from './paintCore';
import { DEFAULT_PATTERN, isPatternId, type PaintPatternId } from './paintPatterns';

export const UNTITLED = 'untitled';
export const NEW_FILE_NAME = 'untitled.png';

export const TOOLS = [
  { id: 'select', label: 'Select' },
  { id: 'pencil', label: 'Pencil' },
  { id: 'eraser', label: 'Eraser' },
  { id: 'brush', label: 'Brush' },
  { id: 'fill', label: 'Paint Bucket' },
  { id: 'line', label: 'Line' },
  { id: 'rect', label: 'Rectangle' },
  { id: 'rect-filled', label: 'Filled Rectangle' },
  { id: 'oval', label: 'Oval' },
  { id: 'oval-filled', label: 'Filled Oval' },
] as const;
export type ToolId = (typeof TOOLS)[number]['id'];

export const ZOOMS = [1, 2, 4] as const;
export type Zoom = (typeof ZOOMS)[number];

/** Sizes offered by File > New Picture…. */
export const PRESET_SIZES: readonly { width: number; height: number; label: string }[] = [
  { width: 512, height: 342, label: 'Screen (512 × 342)' },
  { width: 256, height: 256, label: 'Small square (256 × 256)' },
  { width: 640, height: 480, label: 'Large (640 × 480)' },
  { width: 1024, height: 768, label: 'Poster (1024 × 768)' },
  { width: 1024, height: 1024, label: 'Biggest (1024 × 1024)' },
];

export type Panel = 'new' | 'open' | null;

export interface PaintState {
  fileId: string | null;
  title: string;
  dirty: boolean;
  width: number;
  height: number;
  tool: ToolId;
  pattern: PaintPatternId;
  brushShape: BrushShape;
  brushSize: BrushSize;
  zoom: Zoom;
  panel: Panel;
  /** Whether Undo Paint has something to undo. Only enables the menu item; the undo stack itself decides. */
  canUndo: boolean;
  selection: Rect | null;
}

/** File ids are UUIDs (see fsStore). */
const FILE_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

const isTool = (v: unknown): v is ToolId => TOOLS.some((t) => t.id === v);

/** A selection rectangle inside a width x height picture, or null. */
export function validSelection(v: unknown, width: number, height: number): Rect | null {
  if (typeof v !== 'object' || v === null) return null;
  const { x, y, width: w, height: h } = v as Record<string, unknown>;
  const ints = [x, y, w, h].every((n) => typeof n === 'number' && Number.isInteger(n));
  if (!ints) return null;
  const r = { x: x as number, y: y as number, width: w as number, height: h as number };
  if (r.x < 0 || r.y < 0 || r.width < 1 || r.height < 1 || r.x + r.width > width || r.y + r.height > height) return null;
  return r;
}

/** Reads a Paint window's data, which is untrusted: anything unexpected falls back to a safe default. */
export function paintState(data: WindowData): PaintState {
  const fileId = typeof data.fileId === 'string' && FILE_ID.test(data.fileId) ? data.fileId : null;
  const title = typeof data.title === 'string' && data.title.trim() !== '' && data.title.length <= MAX_NAME ? data.title : UNTITLED;
  let width = validSide(data.width), height = validSide(data.height);
  if (width === null || height === null) {
    width = DEFAULT_WIDTH;
    height = DEFAULT_HEIGHT;
  }
  return {
    fileId,
    title,
    dirty: data.dirty === true,
    width,
    height,
    tool: isTool(data.tool) ? data.tool : 'pencil',
    pattern: isPatternId(data.pattern) ? data.pattern : DEFAULT_PATTERN,
    brushShape: data.brushShape === 'square' ? 'square' : 'round',
    brushSize: BRUSH_SIZES.find((s) => s === data.brushSize) ?? 4,
    zoom: ZOOMS.find((z) => z === data.zoom) ?? 1,
    panel: data.panel === 'new' || data.panel === 'open' ? data.panel : null,
    canUndo: data.canUndo === true,
    selection: validSelection(data.selection, width, height),
  };
}

/** The name a picture is exported under: its title, ending in .png. */
export function exportName(title: string): string {
  const base = title.trim() === '' ? UNTITLED : title.trim();
  return /\.png$/i.test(base) ? base : `${base.replace(/\.(gif|jpe?g|webp)$/i, '')}.png`;
}
