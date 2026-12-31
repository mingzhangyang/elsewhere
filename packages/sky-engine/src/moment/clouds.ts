import { type Palette, clamp01, lerp, mix } from './paint';
import {
  fieldNoise,
  fieldWash,
  paintCloudField,
  paintVeilField,
  type WatercolourCloudLight,
} from './cloudField';
import type { RenderContext2D } from './scratchCanvas';

/**
 * The cloud family of the illustrated sky: heaped cumulus lit from where the Sun or Moon really is,
 * level bars of stratus, ribbed fields of altocumulus, combed streaks of cirrus and, under dense
 * cover, a continuous deck. The reported cover controls how much cloud is painted; no invented star
 * or planet position enters this layer.
 */

/** Direction of the Sun/Moon on the canvas and whether its light comes from behind/below a cloud. */
export type CloudLight = WatercolourCloudLight;

const smooth = (t: number) => t * t * (3 - 2 * t);
const step = (a: number, b: number, x: number) => smooth(clamp01((x - a) / (b - a)));
const seedFrom = (random: () => number) => Math.floor(random() * 1e6);

/** Heaped cloud over a level base; `tiers` above 1 builds a taller tower. */
export function cumulus(
  ctx: RenderContext2D,
  x: number,
  y: number,
  size: number,
  palette: Palette,
  light: CloudLight,
  random: () => number,
  tiers = 1,
) {
  paintCloudField(ctx, x, y, size, palette, light, random, tiers);
}

/** Near-horizon stratus: long level bars that taper, break and overlap. */
export function stratus(
  ctx: RenderContext2D,
  x: number,
  y: number,
  length: number,
  palette: Palette,
  light: CloudLight,
  random: () => number,
  unit: number,
) {
  const seed = seedFrom(random);
  paintVeilField(ctx, {
    x,
    y,
    width: length * 1.5,
    height: 78 * unit,
    detail: 260,
    density: (u, v) => {
      const bars = fieldWash(u * 1.6 + 7, v * 4.2, seed);
      const taper = step(1, 0.35, Math.abs(u) + (fieldNoise(v * 5, 2, seed + 3) - 0.5) * 0.5);
      return 0.5 * step(0.47, 0.66, bars) * taper * step(1, 0.3, Math.abs(v));
    },
    // Lit along the upper edge by day, along the belly when the light is low.
    tone: (_u, v) => 0.45 - v * lerp(0.9, -0.7, light.under) + 0.3 * light.backlit,
    shade: mix(palette.cloudBody, palette.cloudShadow, 0.5),
    light: mix(palette.cloudLight, light.underColour, light.under * 0.65),
  });
}

/** Mid-level cloud: small rounded flakes in ribbed, drifting rows. */
export function altocumulus(
  ctx: RenderContext2D,
  x: number,
  y: number,
  size: number,
  palette: Palette,
  light: CloudLight,
  random: () => number,
) {
  const seed = seedFrom(random);
  const lean = (random() - 0.5) * 1.4;
  paintVeilField(ctx, {
    x,
    y,
    width: size * 12,
    height: size * 4.8,
    angle: (random() - 0.5) * 0.12,
    detail: 340,
    density: (u, v) => {
      const drift = fieldNoise(u * 3, v * 2, seed) * 1.1;
      const row = 0.5 + 0.5 * Math.sin((v * 3.1 + u * lean + drift) * Math.PI * 1.55);
      const flakes = fieldNoise(u * 13 + drift * 2, v * 6.5, seed + 4);
      const patch = fieldWash(u * 2.2 + 3, v * 1.6, seed + 8);
      const round = step(1, 0.25, Math.hypot(u, v * 0.95));
      return 0.52 * round * step(0.42, 0.72, row * 0.34 + flakes * 0.46 + patch * 0.28);
    },
    tone: (u, v, density) =>
      0.3 + 0.55 * density + 0.4 * (fieldNoise(u * 13, v * 6.5 + 0.35, seed + 4) - 0.5) + light.backlit * 0.2,
    shade: mix(mix(palette.cloudBody, palette.cloudShadow, 0.6), light.underColour, light.under * 0.45),
    light: mix(palette.cloudLight, light.underColour, light.under * 0.35),
  });
}

/** High cirrus: combed streaks that gather at one end and fan out, thin enough to see through. */
export function cirrus(
  ctx: RenderContext2D,
  x: number,
  y: number,
  length: number,
  palette: Palette,
  light: CloudLight,
  random: () => number,
) {
  const seed = seedFrom(random);
  const turned = random() < 0.5 ? -1 : 1;
  const bend = 0.5 + random() * 0.5;
  const tint = mix(palette.cloudLight, light.underColour, 0.45 * light.under + 0.2 * light.backlit);
  paintVeilField(ctx, {
    x,
    y,
    width: length * 1.6,
    height: length * 0.55,
    angle: (random() - 0.5) * 0.24,
    detail: 360,
    density: (across, v) => {
      const u = across * turned;
      // Threads run along curves that spread toward the tail.
      const fan = 1 + (u + 1) * 0.55;
      const w = (v + bend * (u * u * 0.5 - 0.2)) / fan;
      const threads = fieldNoise(u * 1.5, w * 24, seed) * 0.6 + fieldNoise(u * 3.2, w * 52, seed + 2) * 0.4;
      const tufts = fieldWash(u * 1.7 + 4, w * 2.6, seed + 6);
      const ends = step(-1, -0.55, u) * step(1, 0.1, u);
      return 0.34 * ends * step(0.62, 0.12, Math.abs(w)) * step(0.38, 0.86, threads * 0.5 + tufts * 0.62);
    },
    tone: () => 1,
    shade: tint,
    light: tint,
  });
}

/** Full-overcast coverage is a continuous layer; lighter cover keeps gaps between veils. */
export function overcastDeckOpacity(amount: number): number {
  const t = clamp01((clamp01(amount) - 0.74) / 0.26);
  return 0.94 * t * t * (3 - 2 * t);
}

/** A deck of rolled cloud over the whole sky: broken below dense cover, closed above it. */
export function cloudSheet(
  ctx: RenderContext2D,
  width: number,
  top: number,
  bottom: number,
  palette: Palette,
  light: CloudLight,
  random: () => number,
  amount: number,
) {
  if (bottom <= top || amount <= 0) return;
  const cover = clamp01(amount);
  const deck = overcastDeckOpacity(cover);
  const seed = seedFrom(random);
  const span = bottom - top;
  const across = Math.max(1.4, (width / span) * 1.7);
  // Rolls crowd together toward the horizon, as a level deck does in perspective.
  const depth = (v: number) => 1.5 / (1.14 - (v + 1) / 2);
  const rolls = (u: number, v: number) => {
    const d = depth(v);
    return fieldWash(u * across * (0.55 + d * 0.16), d * 1.25, seed);
  };
  paintVeilField(ctx, {
    x: width / 2,
    y: top + span / 2,
    width,
    height: span,
    detail: 300,
    density: (u, v) => {
      const veil = (0.16 + 0.42 * cover) * step(0.66 - cover * 0.3, 0.86 - cover * 0.3, rolls(u, v));
      return Math.max(deck, veil) * step(1, 0.72, v);
    },
    // Each roll is lit on its upper side and shaded beneath, found from the roll just above it.
    tone: (u, v) =>
      0.5 + (rolls(u, v) - rolls(u - light.x * 0.05, v - 0.07)) * 2.5 + (rolls(u, v) - 0.5) * 0.8,
    shade: mix(
      mix(palette.cloudBody, palette.cloudShadow, 0.4 + 0.2 * light.backlit),
      light.underColour,
      light.under * 0.3,
    ),
    light: mix(palette.cloudLight, light.underColour, light.under * 0.3),
  });
}
