/**
 * The time-of-day wallpaper: a one-bit scene of sky, sun or moon and hills, drawn as an SVG data URL
 * (allowed by the CSP's img-src data:). Pure functions, so every minute of the day can be tested.
 *
 * The day is fixed rather than following real sunrise, so no location is needed:
 * night until 05:00, dawn until 07:00, day until 18:00, dusk until 20:00, then night.
 */

export type Phase = 'night' | 'dawn' | 'day' | 'dusk';

export interface Scene {
  /** Minute of the local day, 0 to 1439. */
  minute: number;
  phase: Phase;
  /** The sun rises at 06:00 and sets at 18:00; the moon has the rest of the day. */
  body: 'sun' | 'moon';
  /** Centre of the sun or moon, as percentages of the desktop's width and height. */
  x: number;
  y: number;
  /** How dark the sky is overall, 0 (white) to 1 (black). */
  sky: number;
  /** Dither levels (0 to 64 black pixels per 8x8 tile) for the sky bands, top to bottom. */
  bands: number[];
  /** Dither level of the hills. */
  ground: number;
}

const NIGHT_SKY = 0.8;
const DAY_SKY = 0.2;
const HORIZON = 80;
const BANDS = 8;
/** Shown for a date that isn't one: noon. */
const SAFE_MINUTE = 12 * 60;

/** The classic 8x8 ordered-dither (Bayer) matrix: a pixel is black when its value is below the level. */
const BAYER = [
  [0, 32, 8, 40, 2, 34, 10, 42],
  [48, 16, 56, 24, 50, 18, 58, 26],
  [12, 44, 4, 36, 14, 46, 6, 38],
  [60, 28, 52, 20, 62, 30, 54, 22],
  [3, 35, 11, 43, 1, 33, 9, 41],
  [51, 19, 59, 27, 49, 17, 57, 25],
  [15, 47, 7, 39, 13, 45, 5, 37],
  [63, 31, 55, 23, 61, 29, 53, 21],
];

const clamp01 = (n: number) => (n < 0 ? 0 : n > 1 ? 1 : n);
const smooth = (t: number) => t * t * (3 - 2 * t);
const level = (density: number) => Math.round(clamp01(density) * 64);
const round1 = (n: number) => Math.round(n * 10) / 10;

/** Minute of the local day, or noon for an invalid date. */
export function minuteOfDay(date: Date): number {
  const t = date instanceof Date ? date.getTime() : NaN;
  if (!Number.isFinite(t)) return SAFE_MINUTE;
  return date.getHours() * 60 + date.getMinutes();
}

export function phaseAt(minute: number): Phase {
  if (minute < 300) return 'night';
  if (minute < 420) return 'dawn';
  if (minute < 1080) return 'day';
  if (minute < 1200) return 'dusk';
  return 'night';
}

/** Sky darkness for a minute: steady by night and day, easing through dawn and dusk. */
export function skyDensity(minute: number): number {
  const phase = phaseAt(minute);
  if (phase === 'night') return NIGHT_SKY;
  if (phase === 'day') return DAY_SKY;
  const t = smooth(phase === 'dawn' ? (minute - 300) / 120 : 1 - (minute - 1080) / 120);
  return NIGHT_SKY + (DAY_SKY - NIGHT_SKY) * t;
}

/** The scene for a moment, to the minute. Invalid dates get a fixed noon scene. */
export function wallpaperFor(date: Date): Scene {
  const minute = minuteOfDay(date);
  const phase = phaseAt(minute);
  const sky = skyDensity(minute);
  const body = minute >= 360 && minute < 1080 ? 'sun' : 'moon';
  // Progress across the sky, 0 at rising to 1 at setting, twelve hours each.
  const t = (((minute - 360) % 720) + 720) % 720 / 720;
  const x = round1(10 + 80 * t);
  const y = round1(HORIZON - 62 * Math.sin(Math.PI * t));
  // The zenith is darker than the horizon.
  const bands = Array.from({ length: BANDS }, (_, i) => level(sky + 0.035 * ((BANDS - 1) / 2 - i)));
  const ground = level(0.6 + sky / 2);
  return { minute, phase, body, x, y, sky, bands, ground };
}

/** SVG rects for one 8x8 tile at a dither level, one rect per run of black pixels. */
const black = (x: number, y: number, lvl: number) => (BAYER[y]?.[x] ?? 64) < lvl;

function ditherRects(lvl: number): string {
  let out = '';
  for (let y = 0; y < 8; y++) {
    let x = 0;
    while (x < 8) {
      if (!black(x, y, lvl)) { x++; continue; }
      const start = x;
      while (x < 8 && black(x, y, lvl)) x++;
      out += `<rect x='${start}' y='${y}' width='${x - start}' height='1'/>`;
    }
  }
  return out;
}

function pattern(id: string, lvl: number): string {
  return `<pattern id='${id}' width='8' height='8' patternUnits='userSpaceOnUse'><rect width='8' height='8' fill='white'/>${ditherRects(lvl)}</pattern>`;
}

function sun(): string {
  let rays = '';
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    const p = (r: number) => `${Math.round(Math.cos(a) * r)}`;
    const q = (r: number) => `${Math.round(Math.sin(a) * r)}`;
    rays += `<line x1='${p(26)}' y1='${q(26)}' x2='${p(36)}' y2='${q(36)}'/>`;
  }
  return `<g stroke='black' stroke-width='2'>${rays}</g><circle r='20' fill='white' stroke='black' stroke-width='2'/>`;
}

function moon(): string {
  return `<circle r='20' fill='white' stroke='black' stroke-width='2'/><circle cx='9' cy='-7' r='18' fill='black'/>`;
}

/** The scene as a CSS background-image value. Every number in it comes from the scene, checked as finite. */
export function wallpaperCss(scene: Scene): string {
  const s = Number.isFinite(scene.x) && Number.isFinite(scene.y) ? scene : wallpaperFor(new Date(NaN));
  const lvl = (n: number) => (Number.isFinite(n) ? Math.min(64, Math.max(0, Math.round(n))) : 32);
  const bandH = HORIZON / BANDS;
  let defs = '';
  let sky = '';
  s.bands.slice(0, BANDS).forEach((b, i) => {
    defs += pattern(`b${i}`, lvl(b));
    // The lowest band runs on behind the hills, so the valleys show sky.
    const h = i === BANDS - 1 ? 100 - i * bandH : bandH + 0.5;
    sky += `<rect y='${i * bandH}%' width='100%' height='${h}%' fill='url(#b${i})'/>`;
  });
  defs += pattern('g', lvl(s.ground));
  const body = `<svg x='${s.x}%' y='${s.y}%' overflow='visible'>${s.body === 'sun' ? sun() : moon()}</svg>`;
  const hills =
    `<g fill='url(#g)' stroke='black' stroke-width='2'>` +
    `<ellipse cx='22%' cy='96%' rx='42%' ry='20%'/>` +
    `<ellipse cx='80%' cy='98%' rx='48%' ry='19%'/>` +
    `<rect y='90%' width='100%' height='11%' stroke='none'/></g>`;
  const svg =
    `<svg xmlns='http://www.w3.org/2000/svg' width='100%' height='100%' shape-rendering='crispEdges'>` +
    `<defs>${defs}</defs><rect width='100%' height='100%' fill='white'/>${sky}${body}${hills}</svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}

/** Milliseconds until the next minute starts, 1 to 60000; a full minute for an invalid date. */
export function msToNextMinute(date: Date): number {
  const t = date instanceof Date ? date.getTime() : NaN;
  if (!Number.isFinite(t)) return 60_000;
  return 60_000 - (date.getSeconds() * 1000 + date.getMilliseconds());
}
