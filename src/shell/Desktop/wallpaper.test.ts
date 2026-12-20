import { minuteOfDay, msToNextMinute, phaseAt, skyDensity, wallpaperCss, wallpaperFor, type Scene } from './wallpaper';

const at = (h: number, m = 0, s = 0, ms = 0) => new Date(2026, 5, 15, h, m, s, ms);
const decode = (css: string) => decodeURIComponent(css.slice('url("data:image/svg+xml,'.length, -'")'.length));

function finite(scene: Scene) {
  for (const n of [scene.minute, scene.x, scene.y, scene.sky, scene.ground, ...scene.bands]) expect(Number.isFinite(n)).toBe(true);
}

describe('minuteOfDay', () => {
  it('counts local minutes from midnight', () => {
    expect(minuteOfDay(at(0, 0))).toBe(0);
    expect(minuteOfDay(at(12, 0))).toBe(720);
    expect(minuteOfDay(at(23, 59, 59, 999))).toBe(1439);
  });

  it('falls back to noon for dates that are not dates', () => {
    expect(minuteOfDay(new Date(NaN))).toBe(720);
    expect(minuteOfDay(new Date('not a date'))).toBe(720);
    expect(minuteOfDay(null as unknown as Date)).toBe(720);
    expect(minuteOfDay({ getTime: () => 5 } as unknown as Date)).toBe(720);
  });
});

describe('phaseAt', () => {
  it.each([
    [0, 'night'], [299, 'night'], [300, 'dawn'], [419, 'dawn'], [420, 'day'],
    [1079, 'day'], [1080, 'dusk'], [1199, 'dusk'], [1200, 'night'], [1439, 'night'],
  ] as const)('minute %i is %s', (minute, phase) => expect(phaseAt(minute)).toBe(phase));
});

describe('skyDensity', () => {
  it('is dark at night, light by day and in between at dawn and dusk', () => {
    expect(skyDensity(0)).toBeCloseTo(0.8);
    expect(skyDensity(720)).toBeCloseTo(0.2);
    expect(skyDensity(360)).toBeGreaterThan(0.2);
    expect(skyDensity(360)).toBeLessThan(0.8);
    expect(skyDensity(1140)).toBeCloseTo(skyDensity(360));
  });

  it('changes smoothly into and out of the day', () => {
    for (let m = 0; m < 1439; m++) expect(Math.abs(skyDensity(m + 1) - skyDensity(m))).toBeLessThan(0.02);
    expect(Math.abs(skyDensity(0) - skyDensity(1439))).toBeLessThan(0.02);
  });
});

describe('wallpaperFor', () => {
  it('puts the sun high at noon and the moon high at midnight', () => {
    const noon = wallpaperFor(at(12));
    expect(noon).toMatchObject({ phase: 'day', body: 'sun', x: 50, y: 18 });
    const midnight = wallpaperFor(at(0));
    expect(midnight).toMatchObject({ phase: 'night', body: 'moon', x: 50, y: 18 });
    expect(midnight.sky).toBeGreaterThan(noon.sky);
  });

  it('rises at 06:00 and sets at 18:00 on the horizon', () => {
    expect(wallpaperFor(at(6))).toMatchObject({ body: 'sun', x: 10, y: 80 });
    expect(wallpaperFor(at(17, 59))).toMatchObject({ body: 'sun' });
    expect(wallpaperFor(at(18))).toMatchObject({ body: 'moon', x: 10, y: 80 });
    expect(wallpaperFor(at(5, 59))).toMatchObject({ body: 'moon' });
  });

  it('keeps every number finite and in range for every minute of the day', () => {
    for (let m = 0; m < 1440; m++) {
      const s = wallpaperFor(at(0, m));
      finite(s);
      expect(s.minute).toBe(m);
      expect(s.x).toBeGreaterThanOrEqual(10);
      expect(s.x).toBeLessThanOrEqual(90);
      expect(s.y).toBeGreaterThanOrEqual(18);
      expect(s.y).toBeLessThanOrEqual(80);
      for (const b of [...s.bands, s.ground]) {
        expect(Number.isInteger(b)).toBe(true);
        expect(b).toBeGreaterThanOrEqual(0);
        expect(b).toBeLessThanOrEqual(64);
      }
      // The zenith is never lighter than the horizon.
      expect(s.bands[0]).toBeGreaterThanOrEqual(s.bands.at(-1)!);
    }
  });

  it('shows a fixed noon scene for an invalid date', () => {
    const s = wallpaperFor(new Date(NaN));
    finite(s);
    expect(s).toEqual(wallpaperFor(at(12)));
  });

  it('handles odd dates: a daylight-saving change, a leap day, far past and far future', () => {
    for (const d of [new Date(2026, 2, 29, 2, 30), new Date(2026, 9, 25, 2, 30), new Date(2028, 1, 29, 23, 59), new Date(-8.64e15), new Date(8.64e15), new Date(0)]) {
      const s = wallpaperFor(d);
      finite(s);
      expect(s.minute).toBe(d.getHours() * 60 + d.getMinutes());
    }
  });
});

describe('wallpaperCss', () => {
  it('is a data URL of an SVG with only safe characters', () => {
    for (const h of [0, 5, 6, 12, 18, 19, 23]) {
      const css = wallpaperCss(wallpaperFor(at(h, 30)));
      expect(css).toMatch(/^url\("data:image\/svg\+xml,[A-Za-z0-9%\-_.!~*'()]+"\)$/);
      const svg = decode(css);
      expect(svg).toMatch(/^<svg xmlns='http:\/\/www\.w3\.org\/2000\/svg' [^]*<\/svg>$/);
      expect(svg).toMatch(/^[<>/='#%.:() a-zA-Z0-9-]+$/);
      expect(svg).not.toMatch(/NaN|Infinity|undefined|script|href=/i);
    }
  });

  it('differs between noon and midnight, and from minute to minute', () => {
    expect(wallpaperCss(wallpaperFor(at(12)))).not.toBe(wallpaperCss(wallpaperFor(at(0))));
    expect(wallpaperCss(wallpaperFor(at(12)))).not.toBe(wallpaperCss(wallpaperFor(at(12, 1))));
    expect(wallpaperCss(wallpaperFor(at(12, 1, 0)))).toBe(wallpaperCss(wallpaperFor(at(12, 1, 59))));
  });

  it('draws a sun by day and a moon by night', () => {
    expect(decode(wallpaperCss(wallpaperFor(at(12))))).toContain('<line');
    expect(decode(wallpaperCss(wallpaperFor(at(0))))).not.toContain('<line');
  });

  it('falls back to the safe scene when given broken numbers', () => {
    const broken = { ...wallpaperFor(at(3)), x: NaN, y: Infinity } as Scene;
    expect(wallpaperCss(broken)).toBe(wallpaperCss(wallpaperFor(new Date(NaN))));
    const badLevels = { ...wallpaperFor(at(3)), bands: [NaN, -5, 999, 1.5, 3, 3, 3, 3], ground: NaN } as Scene;
    expect(decode(wallpaperCss(badLevels))).not.toMatch(/NaN/);
  });
});

describe('msToNextMinute', () => {
  it('counts down to the next minute', () => {
    expect(msToNextMinute(at(12, 0, 0, 0))).toBe(60_000);
    expect(msToNextMinute(at(12, 0, 30, 0))).toBe(30_000);
    expect(msToNextMinute(at(23, 59, 59, 999))).toBe(1);
  });

  it('waits a full minute for an invalid date', () => {
    expect(msToNextMinute(new Date(NaN))).toBe(60_000);
  });
});
