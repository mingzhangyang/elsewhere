import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { calculateSky } from '../src/domain/astronomy';
import { paintLandscape, type LandScene } from '../src/moment/landscape';
import { paletteFor } from '../src/moment/paint';
import type { HorizonVariant } from '../src/moment/scenery';
import { NEW_YORK } from './fixtures/locations';

/**
 * The land of an illustrated image belongs to its place: painted from the seed of the place, never
 * from fixed artwork, and the same at every hour. Only the light on it changes.
 */
const sky = calculateSky(NEW_YORK, new Date('2026-06-15T16:00:00Z'));
const horizonY = 600;

let pictures: ImageData[] = [];
beforeEach(() => {
  pictures = [];
  vi.stubGlobal('document', undefined);
  vi.stubGlobal(
    'OffscreenCanvas',
    class {
      getContext = () => ({
        createImageData: (width: number, height: number) => ({
          width,
          height,
          data: new Uint8ClampedArray(width * height * 4),
        }),
        putImageData: (image: ImageData) => pictures.push(image),
      });
    },
  );
});
afterEach(() => vi.unstubAllGlobals());

function paint(horizon: HorizonVariant, seed: number, day = 1, overrides: Partial<LandScene> = {}) {
  pictures = [];
  const calls: string[] = [];
  const clips: number[][] = [];
  const ctx = new Proxy(
    {},
    {
      get: (_target, name) => {
        if (name === 'createLinearGradient' || name === 'createRadialGradient')
          return () => ({ addColorStop: () => {} });
        return (...args: unknown[]) => {
          if (name === 'rect') clips.push(args as number[]);
          const numbers = args.map((v) => (typeof v === 'number' ? v.toFixed(2) : '-'));
          calls.push(`${String(name)}:${numbers.join(',')}`);
        };
      },
      set: (_target, name, value) => {
        if (typeof value === 'string') calls.push(`${String(name)}=${value}`);
        return true;
      },
    },
  ) as CanvasRenderingContext2D;
  paintLandscape({
    ctx,
    width: 900,
    height: 900,
    unit: 0.9,
    horizonY,
    palette: paletteFor(day ? 30 : -20, 0),
    toCanvas: (altitude: number, azimuth: number) => ({
      x: 450 + azimuth * 14,
      y: horizonY - altitude * 14,
      front: true,
    }),
    view: { heading: 0, altitude: 10, fov: 60 },
    sky,
    day,
    night: 1 - day,
    season: 'summer',
    seed,
    lightX: day ? -0.7 : 0.6,
    lightStrength: day ? 1 : 0.3,
    halfWidth: 33,
    horizon,
    ...overrides,
  });
  // Where the worked-out pictures are painted at all: their outlines, whatever the light on them.
  const outlines = pictures.map((image) => Array.from(image.data).filter((_, i) => i % 4 === 3));
  return { calls, clips, outlines };
}

describe('the land of a place', () => {
  it.each(['ridge', 'mountains', 'sea', 'city'] as const)('paints the %s without any artwork', (horizon) => {
    const first = paint(horizon, 42);
    expect(first.calls.length).toBeGreaterThan(400);
    // The same picture every time for one place and one hour, and another one elsewhere.
    expect(paint(horizon, 42)).toEqual(first);
    expect(paint(horizon, 43).calls).not.toEqual(first.calls);
    // Taller scenery is held under the horizon line by one clip.
    expect(first.clips.filter(([, y]) => y > horizonY && y < horizonY + 2).length).toBeGreaterThan(0);
  });

  it.each(['mountains', 'sea'] as const)('keeps the shape of the %s from day to night', (horizon) => {
    const noon = paint(horizon, 42, 1).outlines;
    expect(noon.length).toBeGreaterThan(0);
    expect(paint(horizon, 42, 0).outlines).toEqual(noon);
    expect(paint(horizon, 43, 1).outlines).not.toEqual(noon);
  });

  it('keeps the houses of the city from day to night', () => {
    const rects = (day: number) =>
      paint('city', 42, day).calls.filter((call) => call.startsWith('fillRect:'));
    const midnight = new Set(rects(0));
    const noon = rects(1);
    expect(noon.length).toBeGreaterThan(500);
    expect(noon.filter((rect) => midnight.has(rect)).length / noon.length).toBeGreaterThan(0.9);
  });

  it('leaves the range below the top of its picture, never cut off flat', () => {
    for (const seed of [1, 7, 42, 99, 2026]) {
      paint('mountains', seed);
      const [image] = pictures;
      const top = Array.from({ length: image.width }, (_, x) => image.data[x * 4 + 3]);
      expect(Math.max(...top), String(seed)).toBe(0);
    }
  });

  it('paints nothing when the ground is outside the image', () => {
    expect(paint('mountains', 42, 1, { horizonY: 1000 }).calls).toEqual([]);
  });
});
