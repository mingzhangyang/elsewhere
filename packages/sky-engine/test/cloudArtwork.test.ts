import { afterEach, describe, expect, it, vi } from 'vitest';
import { seededRandom } from '../src/lib/random';
import { altocumulus, cirrus, cloudSheet, cumulus, overcastDeckOpacity, stratus } from '../src/moment/clouds';
import { cloudFieldLuminance, createCloudField, sampleCloudField } from '../src/moment/cloudField';
import { blob, mark, noise1, paletteFor } from '../src/moment/paint';
import type { CloudLight } from '../src/moment/clouds';

const light: CloudLight = {
  x: 0.36,
  y: -0.93,
  backlit: 0.28,
  under: 0.2,
  underColour: [250, 180, 125],
};

function recordingCanvas() {
  const operations: string[] = [];
  let depth = 0;
  const handler: ProxyHandler<object> = {
    get: (_target, name) => {
      if (name === 'createLinearGradient' || name === 'createRadialGradient') {
        return () => {
          operations.push(String(name));
          return {
            addColorStop: (at: number, color: string) => operations.push('stop:' + at + ':' + color),
          };
        };
      }
      if (name === 'save') {
        return () => {
          depth++;
          operations.push('save');
        };
      }
      if (name === 'restore') {
        return () => {
          depth--;
          operations.push('restore');
        };
      }
      return (...args: unknown[]) => {
        const parts = args.map((value) => (typeof value === 'number' ? value.toFixed(3) : String(value)));
        operations.push(String(name) + ':' + parts.join(','));
      };
    },
    set: (_target, name, value) => {
      operations.push(String(name) + '=' + String(value));
      return true;
    },
  };
  const canvas = new Proxy({}, handler) as CanvasRenderingContext2D;
  return { canvas, operations, stackDepth: () => depth };
}

const palette = paletteFor(-5, 0.9);

/** A canvas that keeps the pictures worked out for it, so their pixels can be read. */
function pictures() {
  const images: ImageData[] = [];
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
        putImageData: (image: ImageData) => images.push(image),
      });
    },
  );
  const calls: string[] = [];
  const canvas = new Proxy(
    {},
    {
      get: (_target, name) => (name === 'canvas' ? { width: 1200 } : () => calls.push(String(name))),
      set: () => true,
    },
  ) as CanvasRenderingContext2D;
  const alphas = (image: ImageData) => Array.from(image.data).filter((_, i) => i % 4 === 3);
  return { canvas, images, calls, alphas };
}

describe('illustrated postcard watercolor cloud treatment', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('keeps brush paths deterministic without temporary midpoint or affine arrays', () => {
    const a = recordingCanvas();
    const b = recordingCanvas();
    blob(a.canvas, 100, 90, 25, 17, seededRandom(2026), 0.22, 9);
    blob(b.canvas, 100, 90, 25, 17, seededRandom(2026), 0.22, 9);
    expect(a.operations).toEqual(b.operations);
    expect(a.operations.filter((op) => op.startsWith('quadraticCurveTo:'))).toHaveLength(9);

    const x = 100;
    const y = 75;
    const length = 30;
    const thickness = 3;
    const angle = Math.PI / 5;
    const bow = -2;
    const c = Math.cos(angle);
    const sine = Math.sin(angle);
    const half = length / 2;
    const at = (u: number, v: number) => [x + u * c - v * sine, y + u * sine + v * c];
    const p = recordingCanvas();
    mark(p.canvas, x, y, length, thickness, angle, bow);
    const formatted = (...values: number[]) => values.map((value) => value.toFixed(3)).join(',');
    expect(p.operations).toEqual([
      'moveTo:' + formatted(...at(-half, 0)),
      'quadraticCurveTo:' + formatted(...at(0, bow - thickness), ...at(half, 0)),
      'quadraticCurveTo:' + formatted(...at(0, bow + thickness), ...at(-half, 0)),
    ]);
  });

  it('uses modulo-equivalent, branchless seeded noise across negative inputs', () => {
    const noise = noise1(163);
    for (const x of [-1000.25, -256.5, -1.75, 0.5, 255.25, 1000.75])
      expect(noise(x)).toBeCloseTo(noise(x + 256), 10);
  });

  it('uses deterministic feathered pigment rather than a sharp summit silhouette', () => {
    const first = createCloudField(seededRandom(2026), 2);
    const second = createCloudField(seededRandom(2026), 2);
    const alternate = createCloudField(seededRandom(163), 2);
    expect(first).toEqual(second);
    expect(first).not.toEqual(alternate);
    expect(first.masses.length).toBeGreaterThanOrEqual(9);
    expect(sampleCloudField(first, 0, -0.65)).toBeGreaterThan(0.55);
    expect(sampleCloudField(first, -2.33, -1.9)).toBeLessThan(0.01);
    expect(sampleCloudField(first, 2.33, 0.64)).toBeLessThan(0.01);
    const samples = Array.from({ length: 30 }, (_, i) => sampleCloudField(first, -2.1 + i * 0.14, -0.8));
    expect(new Set(samples.map((a) => a.toFixed(3))).size).toBeGreaterThan(15);
    expect(samples.every((alpha) => Number.isFinite(alpha) && alpha >= 0 && alpha <= 1)).toBe(true);
  });

  it('keeps a heaped cloud light: the sky shows through its thickest paint', () => {
    for (const seed of [163, 2026, 78121]) {
      const { canvas, images, calls, alphas } = pictures();
      cumulus(canvas, 480, 320, 105, palette, light, seededRandom(seed), 2);
      expect(images).toHaveLength(1);
      expect(calls.filter((name) => name === 'drawImage')).toHaveLength(1);
      const [image] = images;
      const paint = alphas(image);
      expect(Math.max(...paint)).toBeGreaterThan(0.5 * 255);
      expect(Math.max(...paint)).toBeLessThan(0.82 * 255);
      // It never reaches the edge of its picture, which would cut it off in a straight line.
      const { width, height } = image;
      const border = paint.filter((_, i) => {
        const x = i % width,
          y = Math.floor(i / width);
        return x === 0 || x === width - 1 || y === 0 || y === height - 1;
      });
      expect(Math.max(...border)).toBeLessThan(3);
    }
  });

  it('keeps the recording-context fallback soft and the Canvas stack balanced', () => {
    const run = () => {
      const record = recordingCanvas();
      cumulus(record.canvas, 480, 320, 105, palette, light, seededRandom(2026), 2);
      return record;
    };
    const first = run();
    const second = run();
    expect(first.operations).toEqual(second.operations);
    expect(first.stackDepth()).toBe(0);
    expect(first.operations.filter((op) => op === 'createRadialGradient').length).toBeGreaterThan(8);
    expect(first.operations.filter((op) => op.startsWith('quadraticCurveTo:'))).toHaveLength(0);
    expect(first.operations.some((op) => op.includes('rgba('))).toBe(true);
  });

  it('uses translucent veils without an outline rather than a row of shaded spheres', () => {
    const { canvas, images, calls, alphas } = pictures();
    const random = seededRandom(86);
    stratus(canvas, 600, 430, 450, palette, light, random, 0.8);
    altocumulus(canvas, 600, 240, 34, palette, light, random);
    cirrus(canvas, 550, 165, 390, palette, light, random);
    expect(images.length).toBeGreaterThanOrEqual(3);
    for (const image of images) expect(Math.max(...alphas(image))).toBeLessThan(0.62 * 255);
    for (const name of ['ellipse', 'arc', 'stroke']) expect(calls).not.toContain(name);
    expect(calls.filter((name) => name === 'save')).toHaveLength(
      calls.filter((name) => name === 'restore').length,
    );
  });

  it('closes the sky only under full cover, and leaves a broken deck thin', () => {
    const thickest = (cover: number) => {
      const { canvas, images, alphas } = pictures();
      cloudSheet(canvas, 1200, 0, 780, palette, light, seededRandom(163), cover);
      expect(images).toHaveLength(1);
      return Math.max(...alphas(images[0])) / 255;
    };
    expect(thickest(1)).toBeGreaterThan(0.9);
    expect(thickest(0.6)).toBeLessThan(0.5);
  });

  it('adds a continuous overcast deck only for dense reported cover', () => {
    expect(overcastDeckOpacity(0)).toBe(0);
    expect(overcastDeckOpacity(0.6)).toBe(0);
    expect(overcastDeckOpacity(0.86)).toBeGreaterThan(0.1);
    expect(overcastDeckOpacity(0.86)).toBeLessThan(0.9);
    expect(overcastDeckOpacity(1)).toBeGreaterThan(0.9);
    expect(overcastDeckOpacity(1)).toBeLessThan(1);
  });

  it('shades the crown and underside using the vertical component of light', () => {
    const above = { ...light, x: 0, y: -1, backlit: 0 };
    const below = { ...light, x: 0, y: 1, backlit: 0 };
    const upperFromAbove = cloudFieldLuminance(-0.8, 0, 0.35, 0, above);
    const upperFromBelow = cloudFieldLuminance(-0.8, 0, 0.35, 0, below);
    const lowerFromAbove = cloudFieldLuminance(0.3, 0, -0.35, 0, above);
    const lowerFromBelow = cloudFieldLuminance(0.3, 0, -0.35, 0, below);
    expect(upperFromAbove).toBeGreaterThan(upperFromBelow);
    expect(lowerFromBelow).toBeGreaterThan(lowerFromAbove);
    expect(upperFromAbove).not.toBe(upperFromBelow);
  });

  it('does not paint an overcast veil when weather is clear', () => {
    const record = recordingCanvas();
    cloudSheet(record.canvas, 1200, 0, 800, palette, light, seededRandom(1), 0);
    expect(record.operations).toEqual([]);
  });
});
