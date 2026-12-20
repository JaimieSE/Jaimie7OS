import { PATTERN_IDS, PATTERN_LABELS, patternBits as desktopBits, patternCss, type PatternId } from '../../themes/system7-classic/patterns';
import { SOLID_BLACK, type Pattern } from './paintCore';

/**
 * Paint's pattern palette: solid black, then the desktop patterns (with "Plain" as white).
 */
export type PaintPatternId = 'black' | PatternId;

export interface PaintPattern {
  id: PaintPatternId;
  label: string;
  bits: Pattern;
  /** CSS background for the palette swatch. */
  swatch: string;
}

/** The 8x8 bits of a desktop pattern. */
export const desktopPatternBits = (id: PatternId): Pattern => desktopBits(id);

export const PAINT_PATTERNS: readonly PaintPattern[] = [
  { id: 'black', label: 'Black', bits: SOLID_BLACK, swatch: 'var(--s7-black)' },
  ...PATTERN_IDS.map((id) => ({
    id,
    label: id === 'plain' ? 'White' : PATTERN_LABELS[id],
    bits: desktopPatternBits(id),
    swatch: patternCss(id),
  })),
];

export const DEFAULT_PATTERN: PaintPatternId = 'black';

export function isPatternId(v: unknown): v is PaintPatternId {
  return typeof v === 'string' && PAINT_PATTERNS.some((p) => p.id === v);
}

export function patternBits(id: PaintPatternId): Pattern {
  return PAINT_PATTERNS.find((p) => p.id === id)?.bits ?? SOLID_BLACK;
}
