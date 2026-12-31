import { clamp01, glowAt, lerp, mix, type Palette, type Rgb } from './paint';
import { context2d, createScratchCanvas, type RenderContext2D } from './scratchCanvas';

/**
 * Clouds for postcard snapshots, painted as small pixel fields rather than as outlines: a heap of
 * billows over a level base for cumulus, and drawn-out washes for the sheets and streaks above it.
 * Each field is worked out once from its seed on a bounded grid and laid onto the canvas enlarged,
 * so its edges stay as soft as a loaded brush leaves them. The live 3D weather is not involved.
 */
export interface WatercolourCloudLight {
  x: number;
  y: number;
  backlit: number;
  under: number;
  underColour: Rgb;
}

const smooth = (t: number) => t * t * (3 - 2 * t);
const step = (a: number, b: number, x: number) => smooth(clamp01((x - a) / (b - a)));

/** A repeatable number in [0, 1) for a lattice point. */
function hash(x: number, y: number, seed: number): number {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(seed, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1103515245);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Smooth value noise in [0, 1). */
export function fieldNoise(x: number, y: number, seed: number): number {
  const i = Math.floor(x),
    j = Math.floor(y);
  const u = smooth(x - i),
    v = smooth(y - j);
  return lerp(
    lerp(hash(i, j, seed), hash(i + 1, j, seed), u),
    lerp(hash(i, j + 1, seed), hash(i + 1, j + 1, seed), u),
    v,
  );
}

/** Three sizes of value noise, in [0, 1). */
export const fieldWash = (x: number, y: number, seed: number) =>
  fieldNoise(x, y, seed) * 0.55 +
  fieldNoise(x * 2.1 + 5, y * 2.1 + 9, seed + 1) * 0.29 +
  fieldNoise(x * 4.3 + 2, y * 4.3 + 7, seed + 2) * 0.16;

/**
 * Rounded bumps, about 1 at the middle of a cell and 0 between cells: the billows of a heaped cloud.
 * Neighbouring cells melt into one another, so there is a soft fold between bumps and never a crease.
 */
function billows(x: number, y: number, seed: number): number {
  const i = Math.floor(x),
    j = Math.floor(y);
  let sum = 0;
  for (let b = -1; b <= 1; b++)
    for (let a = -1; a <= 1; a++) {
      const dx = i + a + hash(i + a, j + b, seed) - x;
      const dy = j + b + hash(i + a, j + b, seed + 31) - y;
      sum += Math.exp(-7 * (dx * dx + dy * dy));
    }
  return Math.min(1, 1 + Math.log(sum) / 7);
}

/** One billow: its middle, its two radii and how far forward it stands. */
type Mass = [x: number, y: number, rx: number, ry: number, forward: number];

export interface CloudField {
  seed: number;
  masses: Mass[];
}

/** The field spans these units each way of the point a cloud is placed by; its base lies near 0. */
export const FIELD = { half: 2.33, up: 1.9, down: 0.64 } as const;

/**
 * A heap over a level base: two to four steep-sided domes of different heights, the tallest off the
 * middle, with rounder billows budding from their shoulders and low banks trailing out to the sides.
 */
export function createCloudField(random: () => number, tiers = 1): CloudField {
  const seed = (random() * 0x7fffffff) >>> 0;
  const masses: Mass[] = [];
  const add = (x: number, y: number, rx: number, ry: number, forward: number) =>
    masses.push([x, y, rx, ry, forward]);
  const domes = tiers > 1 ? 4 : 3;
  const tallest = Math.floor(random() * domes);
  const height = (tiers > 1 ? 1.2 : 0.84) * (0.88 + random() * 0.24);
  const start = -1.02 + (random() - 0.5) * 0.3;
  for (let i = 0; i < domes; i++) {
    const x = start + (i * 2.1) / Math.max(1, domes - 1) + (random() - 0.5) * 0.22;
    const h = height * (i === tallest ? 1 : 0.46 + random() * 0.3);
    const r = 0.34 + h * 0.2;
    // The dome's trunk, then its head: about as wide at the shoulder as at the foot.
    add(x, -h * 0.3, r * 1.25, h * 0.5 + 0.06, 0);
    add(x + (random() - 0.5) * 0.1, -h * 0.68, r, h * 0.36 + 0.04, 0.08);
    for (let k = 0; k < 4; k++) {
      const turn = -Math.PI * (0.08 + 0.84 * ((k + random()) / 4));
      const bud = r * (0.4 + random() * 0.22);
      add(x + Math.cos(turn) * r * 0.86, -h * 0.66 + Math.sin(turn) * h * 0.3, bud, bud * 0.92, 0.16);
    }
  }
  for (let i = 0; i < 6; i++) {
    const x = ((i + 0.5) / 6 - 0.5) * 3.5 + (random() - 0.5) * 0.3;
    const r = 0.17 + random() * 0.12;
    add(x, -r * 0.45, r * 2.1, r, 0.1 + random() * 0.1);
  }
  return { seed, masses };
}

/**
 * The cloud's relief at a point: how far its surface bulges toward the viewer, below 0 outside it.
 * Domes give the form; two sizes of billow break the surface and, more, the outline.
 */
export function cloudRelief(field: CloudField, u: number, v: number): number {
  const drift = fieldNoise(u * 1.7 + 11, v * 1.7 + 3, field.seed) - 0.5;
  const lift = fieldNoise(u * 1.9 + 41, v * 1.9 + 23, field.seed + 5) - 0.5;
  const x = u + drift * 0.2;
  const y = v + lift * 0.14;
  // Overlapping masses are joined smoothly: the log of a sum of exponentials.
  let sum = 0;
  for (const [mx, my, rx, ry, forward] of field.masses) {
    const dx = (x - mx) / rx,
      dy = (y - my) / ry;
    const d = dx * dx + dy * dy;
    if (d > 2.6) continue;
    const bulge = d < 1 ? Math.sqrt(1 - d * 0.96) - 0.2 + forward : (1 - d) * 0.6 + forward - 0.2;
    sum += Math.exp(bulge * 9);
  }
  if (sum <= 0) return -1;
  let form = Math.log(sum) / 9;
  if (form < -0.6) return -1;
  // Billows shrink toward the base, where the cloud flattens out, and matter most at the outline.
  const body = step(0.12, -0.34, v) * (0.55 + 0.45 * step(0.75, 0.1, form));
  form +=
    (billows(x * 3.1, y * 3.5, field.seed + 7) - 0.66) * 0.42 * body +
    (billows(x * 7 + 4, y * 7.6, field.seed + 9) - 0.66) * 0.15 * body;
  // The level, slightly ragged underside.
  const base = 0.05 + (fieldNoise(u * 2.6, 3, field.seed + 13) - 0.5) * 0.12;
  return form - Math.max(0, v - base) * 5;
}

/** Paint density at a point: a firm edge along the crown, a lost one along the base. */
export function sampleCloudField(field: CloudField, u: number, v: number): number {
  const relief = cloudRelief(field, u, v);
  if (relief <= -1) return 0;
  const softness = lerp(0.52, 1.05, step(-0.5, 0.1, v));
  return densityOf(relief, softness, u);
}

/** The most a heaped cloud covers the sky behind it: a thin wash, so the blue comes through. */
const CLOUD_BODY = 0.72;

const densityOf = (relief: number, softness: number, u: number) =>
  step(-0.14 - softness * 0.3, softness, relief) *
  // Thicker toward the middle of each dome, thinner where the wash runs out.
  (0.58 + 0.42 * step(0.05, 0.95, relief)) *
  // Both ends thin out to nothing inside the field.
  step(2.28, 1.5, Math.abs(u));

/**
 * How brightly the cloud's surface is painted, 0 (shade) to 1 (light). `gradientX` and `gradientY`
 * are the slope of its relief, so a bulge is lit on the side of the real Sun or Moon wherever that
 * is, `shadow` (0 to 1) is what nearer bulges throw on it, and the underside stays in shade unless
 * the light comes from below.
 */
export function cloudFieldLuminance(
  v: number,
  gradientX: number,
  gradientY: number,
  shadow: number,
  light: WatercolourCloudLight,
): number {
  const length = Math.hypot(gradientX, gradientY, 1);
  const facing = (-gradientX * light.x - gradientY * light.y + 0.62) / (length * 1.18);
  const belly = step(-0.85, 0.06, v) * (light.y < 0 ? 0.4 : -0.18);
  return clamp01(0.36 + facing * 0.62 - shadow * 0.24 - belly - light.backlit * 0.16);
}

/** A canvas for a pixel field, or null where only drawing calls are recorded. */
function fieldCanvas(ctx: RenderContext2D, columns: number, rows: number) {
  // A document canvas on the main thread, an OffscreenCanvas in a Worker.
  const canvas = typeof ctx.canvas?.width === 'number' ? createScratchCanvas(columns, rows) : null;
  const c = canvas && context2d(canvas);
  return canvas && c ? { canvas, c } : null;
}

/** Paint one heaped cloud whose base sits near `y`, `size` pixels to the field's unit. */
export function paintCloudField(
  ctx: RenderContext2D,
  x: number,
  y: number,
  size: number,
  palette: Palette,
  light: WatercolourCloudLight,
  random: () => number,
  tiers = 1,
): CloudField {
  const field = createCloudField(random, tiers);
  const width = size * FIELD.half * 2;
  const height = size * (FIELD.up + FIELD.down);
  const cell = Math.max(1.25, size * 0.0135);
  const columns = Math.max(8, Math.ceil(width / cell));
  const rows = Math.max(8, Math.ceil(height / cell));
  const target = fieldCanvas(ctx, columns, rows);
  if (!target) {
    // A Canvas-less recorder (or an environment without any 2D canvas) keeps a soft fallback.
    ctx.save();
    for (const m of field.masses)
      glowAt(ctx, x + size * m[0], y + size * m[1], size * Math.max(m[2], m[3]), palette.cloudLight, 0.1);
    ctx.restore();
    return field;
  }
  const du = (FIELD.half * 2) / columns;
  const dv = (FIELD.up + FIELD.down) / rows;
  const relief = new Float32Array(columns * rows);
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < columns; i++)
      relief[j * columns + i] = cloudRelief(field, -FIELD.half + (i + 0.5) * du, -FIELD.up + (j + 0.5) * dv);
  const at = (i: number, j: number) =>
    relief[
      Math.max(0, Math.min(rows - 1, Math.round(j))) * columns +
        Math.max(0, Math.min(columns - 1, Math.round(i)))
    ];
  const image = target.c.createImageData(columns, rows);
  const pixels = image.data;
  const shade = mix(
    mix(palette.cloudShadow, palette.cloudBody, 0.56),
    light.underColour,
    Math.min(0.75, light.under * 0.6),
  );
  const body = mix(palette.cloudBody, light.underColour, Math.min(0.5, light.under * 0.3));
  const lit = palette.cloudLight;
  const rim = mix(palette.cloudLight, palette.glow, 0.6);
  let n = 0;
  for (let j = 0; j < rows; j++) {
    const v = -FIELD.up + (j + 0.5) * dv;
    const softness = lerp(0.52, 1.05, step(-0.5, 0.1, v));
    for (let i = 0; i < columns; i++, n += 4) {
      const r = relief[j * columns + i];
      if (r < -0.4) continue;
      const u = -FIELD.half + (i + 0.5) * du;
      const density = densityOf(r, softness, u);
      if (density <= 0.004) continue;
      const gx = (Math.max(-0.3, at(i + 1, j)) - Math.max(-0.3, at(i - 1, j))) / (2 * du);
      const gy = (Math.max(-0.3, at(i, j + 1)) - Math.max(-0.3, at(i, j - 1))) / (2 * dv);
      // Bulges between this point and the light throw their shade on it.
      let shadow = 0;
      for (let k = 1; k <= 5; k++) {
        const reach = 0.08 * k;
        shadow += clamp01(
          (at(i + (light.x * reach) / du, j + (light.y * reach) / dv) - r - reach * 0.6) * 1.4,
        );
      }
      const pigment = fieldNoise(u * 5.5, v * 5.5, field.seed + 17) - 0.5;
      const tone =
        cloudFieldLuminance(v, gx * 0.2, gy * 0.2, Math.min(1, shadow / 2.4), light) + pigment * 0.1;
      // Three laid-in values, shade, body and light, that run into one another at their edges.
      const toBody = step(0.06, 0.44, tone);
      const toLight = step(0.4, 0.76, tone);
      const edge = light.backlit * (1 - step(0.25, 0.95, density)) * 0.8;
      for (let ch = 0; ch < 3; ch++) {
        const value = lerp(lerp(shade[ch], body[ch], toBody), lit[ch], toLight);
        pixels[n + ch] = lerp(value, rim[ch], edge);
      }
      pixels[n + 3] = 255 * density * (CLOUD_BODY + pigment * 0.16);
    }
  }
  target.c.putImageData(image, 0, 0);
  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(target.canvas, x - size * FIELD.half, y - size * FIELD.up, width, height);
  ctx.restore();
  return field;
}

export interface VeilShape {
  x: number;
  y: number;
  width: number;
  height: number;
  angle?: number;
  /** Density in [0, 1] at a point of the shape, both coordinates from -1 to 1. */
  density: (u: number, v: number) => number;
  /** Where the paint runs from `shade` (0) to `light` (1) at a point of that density. */
  tone: (u: number, v: number, density: number) => number;
  shade: Rgb;
  light: Rgb;
  /** The most cells across the longer side. */
  detail?: number;
}

/** Lay a drawn-out wash of cloud: sheets, ribbons and streaks, all without an outline. */
export function paintVeilField(ctx: RenderContext2D, veil: VeilShape) {
  const { width, height, detail = 240 } = veil;
  if (!(width > 0 && height > 0)) return;
  const scale = Math.min(0.6, detail / Math.max(width, height));
  const columns = Math.max(8, Math.ceil(width * scale));
  const rows = Math.max(8, Math.ceil(height * scale));
  const target = fieldCanvas(ctx, columns, rows);
  ctx.save();
  ctx.translate(veil.x, veil.y);
  if (veil.angle) ctx.rotate(veil.angle);
  if (!target) {
    ctx.scale(width / height, 1);
    glowAt(ctx, 0, 0, height / 2, veil.light, 0.6 * veil.density(0, 0));
    ctx.restore();
    return;
  }
  const image = target.c.createImageData(columns, rows);
  const pixels = image.data;
  for (let j = 0, n = 0; j < rows; j++) {
    const v = ((j + 0.5) / rows) * 2 - 1;
    for (let i = 0; i < columns; i++, n += 4) {
      const u = ((i + 0.5) / columns) * 2 - 1;
      const density = clamp01(veil.density(u, v));
      if (density < 0.004) continue;
      const tone = clamp01(veil.tone(u, v, density));
      for (let ch = 0; ch < 3; ch++) pixels[n + ch] = lerp(veil.shade[ch], veil.light[ch], tone);
      pixels[n + 3] = 255 * density;
    }
  }
  target.c.putImageData(image, 0, 0);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(target.canvas, -width / 2, -height / 2, width, height);
  ctx.restore();
}
