import { describe, expect, it } from 'vitest';
import { calculateSky } from '@orangely/sky-engine/internal/domain/astronomy';
import { paintCity } from '@orangely/sky-engine/internal/moment/city';
import type { LandScene } from '@orangely/sky-engine/internal/moment/landscape';
import { paletteFor } from '@orangely/sky-engine/internal/moment/paint';
import { NEW_YORK } from './fixtures/locations';

const LAMP = 'rgba(255,211,126,';

/** Records the fill colours and rectangles of the painted city. */
function recorder() {
  const rects: { x: number; y: number; h: number; fill: string }[] = [];
  const state = { fillStyle: '' as unknown };
  const ctx = new Proxy(state, {
    get: (target, key) => {
      if (key === 'fillStyle') return target.fillStyle;
      if (key === 'fillRect')
        return (x: number, y: number, _w: number, h: number) =>
          rects.push({ x, y, h, fill: String(target.fillStyle) });
      if (key === 'createLinearGradient' || key === 'createRadialGradient')
        return () => ({ addColorStop: () => {} });
      return () => {};
    },
    set: (target, key, value) => {
      if (key === 'fillStyle') target.fillStyle = value;
      return true;
    },
  });
  return { ctx, rects };
}

function city(day: number, seed = 42) {
  const { ctx, rects } = recorder();
  const sky = calculateSky(NEW_YORK, new Date('2026-11-13T04:00:00Z'));
  const horizonY = 600;
  const scene = {
    season: 'autumn',
    ctx,
    width: 1200,
    height: 800,
    unit: 1,
    horizonY,
    palette: paletteFor(day ? 30 : -30, 0),
    toCanvas: () => ({ x: 0, y: 0, front: true }),
    view: { heading: 180, altitude: 14, fov: 66 },
    sky,
    day,
    night: 1 - day,
    seed,
    lightX: 1,
    lightStrength: day,
    halfWidth: 33,
    horizon: 'city',
  } as unknown as LandScene;
  paintCity(scene, [120, 140, 170]);
  return { rects, horizonY };
}

describe('painted city', () => {
  it('lights its windows and lamps at night, none by day', () => {
    const lit = (day: number) => city(day).rects.filter((r) => r.fill.startsWith(LAMP)).length;
    expect(lit(1)).toBe(0);
    expect(lit(0)).toBeGreaterThan(200);
  });

  it('keeps every building, window and wall below the horizon line', () => {
    for (const day of [0, 1]) {
      const { rects, horizonY } = city(day);
      expect(rects.length).toBeGreaterThan(500);
      // Rectangles may be drawn upward (negative height): the top edge is the smaller y.
      for (const r of rects) expect(Math.min(r.y, r.y + r.h)).toBeGreaterThan(horizonY - 1.5);
    }
  });

  it('paints the same city for the same place', () => {
    const a = city(1).rects.map((r) => [r.x, r.y]);
    expect(city(1).rects.map((r) => [r.x, r.y])).toEqual(a);
    expect(city(1, 43).rects.map((r) => [r.x, r.y])).not.toEqual(a);
  });
});
