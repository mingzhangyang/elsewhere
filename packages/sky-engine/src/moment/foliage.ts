import { type Point, type Rgb, TAU, blade, blob, clamp01, css, deepen, hex, lerp, mix } from './paint';
import type { RenderContext2D } from './scratchCanvas';

/**
 * The trees and plants of the illustrated land. Foliage is touched in with many small leaf-shaped
 * dabs in three values (shade, body, light), heaped on the side the light comes from, so a crown
 * has an open, uneven edge and no outline.
 */

export interface TreeColours {
  dark: Rgb;
  mid: Rgb;
  light: Rgb;
  bark: Rgb;
}

/** The light the plants stand in, and what the season has done to them. */
export interface PlantLight {
  /** Which side the light comes from, −1 (left) to 1 (right). */
  lightX: number;
  lightStrength: number;
  bare: boolean;
  /** Snow lying on what faces up, already in the scene's light. */
  snow?: Rgb | null;
}

/** Adds leaf-shaped dabs, scattered over a disc or gathered at its rim, to the current path. */
function leaves(
  ctx: RenderContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  size: number,
  count: number,
  random: () => number,
  rim = false,
) {
  for (let i = 0; i < count; i++) {
    const a = random() * TAU,
      d = rim ? 0.84 + random() * 0.26 : Math.sqrt(random()),
      s = size * (0.6 + random() * 0.8),
      turn = random() * Math.PI;
    const x = cx + Math.cos(a) * d * rx,
      y = cy + Math.sin(a) * d * ry;
    ctx.moveTo(x + s * Math.cos(turn), y + s * Math.sin(turn));
    ctx.ellipse(x, y, s, s * 0.56, turn, 0, TAU);
  }
}

/** One leafy mass: a dark body with a ragged rim, then lighter dabs drawn up toward the light. */
function mass(
  ctx: RenderContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  c: TreeColours,
  { lightX, lightStrength }: PlantLight,
  random: () => number,
  detail: number,
  fullness = 1,
) {
  const size = Math.max(rx, ry) * (detail > 1 ? 0.105 : 0.2);
  ctx.fillStyle = css(c.dark);
  ctx.beginPath();
  blob(ctx, cx, cy, rx * 0.94, ry * 0.94, random, 0.14, 9);
  leaves(ctx, cx, cy, rx, ry, size, Math.round(14 * detail), random, true);
  ctx.fill();
  for (const [tone, shift, spread, count, alpha] of [
    [mix(c.dark, c.mid, 0.55), 0.1, 0.86, 16, 0.85],
    [c.mid, 0.22, 0.7, 17, 0.55 + 0.4 * lightStrength],
    [mix(c.mid, c.light, 0.6), 0.36, 0.52, 13, 0.3 + 0.65 * lightStrength],
    [c.light, 0.48, 0.34, 7, 0.15 + 0.8 * lightStrength],
  ] as [Rgb, number, number, number, number][]) {
    ctx.fillStyle = css(tone, alpha);
    ctx.beginPath();
    leaves(
      ctx,
      cx + lightX * rx * shift * 0.8,
      cy - ry * shift * 0.9,
      rx * spread,
      ry * spread,
      size * (1.05 - shift * 0.5),
      Math.round(count * detail * fullness),
      random,
    );
    ctx.fill();
  }
}

/** Forking branches from a point; each fork is thinner and shorter than the last. */
function limbs(
  ctx: RenderContext2D,
  x: number,
  y: number,
  length: number,
  angle: number,
  width: number,
  depth: number,
  random: () => number,
) {
  const x2 = x + Math.cos(angle) * length,
    y2 = y + Math.sin(angle) * length;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.quadraticCurveTo(
    (x + x2) / 2 + (random() - 0.5) * length * 0.2,
    (y + y2) / 2 + (random() - 0.5) * length * 0.12,
    x2,
    y2,
  );
  ctx.stroke();
  if (depth <= 0) return;
  const forks = random() < 0.35 ? 3 : 2;
  for (let i = 0; i < forks; i++) {
    const turn = (i - (forks - 1) / 2) * 0.62 + (random() - 0.5) * 0.34;
    limbs(ctx, x2, y2, length * (0.66 + random() * 0.18), angle + turn, width * 0.62, depth - 1, random);
  }
}

export type TreeKind = 'round' | 'tall' | 'fir';

/** A fir near the viewer: drooping boughs in ragged tiers, light on their tips and snow lying on them. */
function oldFir(
  ctx: RenderContext2D,
  x: number,
  y: number,
  h: number,
  c: TreeColours,
  { lightX, lightStrength, snow }: PlantLight,
  random: () => number,
) {
  ctx.fillStyle = css(c.bark);
  ctx.beginPath();
  ctx.moveTo(x - h * 0.017, y + h * 0.01);
  ctx.lineTo(x, y - h * 0.9);
  ctx.lineTo(x + h * 0.017, y + h * 0.01);
  ctx.fill();
  // The dark inside the tree, so no light shows between the boughs.
  ctx.fillStyle = css(deepen(c.dark, 0.12));
  ctx.beginPath();
  ctx.moveTo(x, y - h * 0.94);
  ctx.quadraticCurveTo(x - h * 0.05, y - h * 0.5, x - h * 0.13, y - h * 0.09);
  ctx.quadraticCurveTo(x, y - h * 0.05, x + h * 0.13, y - h * 0.09);
  ctx.quadraticCurveTo(x + h * 0.05, y - h * 0.5, x, y - h * 0.94);
  ctx.fill();
  const tiers = 15;
  const lean = (random() - 0.5) * h * 0.02;
  for (let i = tiers - 1; i >= 0; i--) {
    const t = i / (tiers - 1);
    const top = y - h * (1 - 0.86 * t ** 0.94);
    const cx = x + lean * (1 - t);
    const spread = h * (0.028 + 0.2 * t ** 0.85) * (0.86 + random() * 0.28);
    const boughs = 5 + Math.round(t * 5);
    for (const lit of [false, true]) {
      ctx.fillStyle = css(
        lit
          ? (snow ?? mix(c.mid, c.light, 0.25 + 0.5 * lightStrength))
          : mix(c.dark, c.mid, 0.18 + 0.2 * random()),
        lit ? (snow ? 0.9 : 0.35 + 0.5 * lightStrength) : 1,
      );
      ctx.beginPath();
      for (let k = 0; k < boughs; k++) {
        const u = (k / (boughs - 1)) * 2 - 1;
        // The lit pass touches only the boughs that reach toward the light.
        if (lit && (u * lightX < -0.25 || random() < (snow ? 0.2 : 0.34))) continue;
        const reach = spread * u * (0.85 + random() * 0.3);
        const drop = h * (0.055 + 0.05 * t) * (0.75 + 0.5 * (1 - Math.abs(u))) * (0.85 + random() * 0.3);
        const wide = spread * 0.24 * (lit ? 0.62 : 1);
        const tipX = cx + reach,
          tipY = top + drop - (lit ? h * 0.008 : 0);
        ctx.moveTo(cx + reach * 0.15, top - h * 0.012);
        ctx.quadraticCurveTo(cx + reach * 0.75 - wide, top + drop * 0.35, tipX - wide * 0.5, tipY);
        ctx.quadraticCurveTo(tipX, tipY - drop * 0.12, tipX + wide * 0.5, tipY);
        ctx.quadraticCurveTo(cx + reach * 0.75 + wide, top + drop * 0.35, cx + reach * 0.15, top - h * 0.012);
      }
      ctx.fill();
    }
  }
}

/** One small tree in the middle distance, standing at (x, y) and `h` tall. */
export function crown(
  ctx: RenderContext2D,
  x: number,
  y: number,
  h: number,
  kind: TreeKind,
  c: TreeColours,
  light: PlantLight,
  random: () => number,
) {
  const { lightX, lightStrength, snow } = light;
  if (kind === 'fir' && h > 60) {
    oldFir(ctx, x, y, h, c, light, random);
    return;
  }
  if (kind === 'fir') {
    // Tiers of boughs, each wider than the one above, lit along one side.
    const tiers = 5;
    for (const lit of [false, true]) {
      ctx.fillStyle = css(
        lit ? (snow ?? mix(c.mid, c.light, 0.35)) : c.dark,
        lit ? (snow ? 0.85 : 0.25 + 0.6 * lightStrength) : 1,
      );
      ctx.beginPath();
      for (let i = 0; i < tiers; i++) {
        const top = y - h * (1 - i * 0.17),
          foot = top + h * 0.32;
        const w = h * (0.08 + i * 0.045) * (lit ? 0.62 : 1);
        const cx = x + (lit ? lightX * w * 0.42 : 0);
        ctx.moveTo(cx, top);
        ctx.quadraticCurveTo(cx - w * 0.35, foot - h * 0.1, cx - w, foot + (random() - 0.5) * h * 0.03);
        ctx.quadraticCurveTo(cx, foot - h * (lit ? 0.12 : 0.03), cx + w, foot + (random() - 0.5) * h * 0.03);
        ctx.quadraticCurveTo(cx + w * 0.35, foot - h * 0.1, cx, top);
      }
      ctx.fill();
    }
    return;
  }
  const slim = kind === 'tall';
  ctx.strokeStyle = css(c.bark);
  ctx.lineCap = 'round';
  if (light.bare) {
    limbs(ctx, x, y, h * 0.34, -Math.PI / 2 + (random() - 0.5) * 0.1, Math.max(0.8, h * 0.06), 3, random);
    // The haze of twigs too fine to draw.
    ctx.fillStyle = css(mix(c.bark, c.mid, 0.35), 0.24);
    ctx.beginPath();
    blob(ctx, x, y - h * 0.62, h * (slim ? 0.2 : 0.36), h * 0.36, random, 0.16, 8);
    ctx.fill();
    return;
  }
  ctx.lineWidth = Math.max(0.8, h * 0.07);
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x, y - h * 0.4);
  ctx.stroke();
  const lobes: [number, number, number, number][] = slim
    ? [
        [0, -0.34, 0.17, 0.24],
        [0.02, -0.68, 0.14, 0.3],
      ]
    : [
        [-0.24, -0.42, 0.26, 0.24],
        [0.26, -0.4, 0.25, 0.23],
        [(random() - 0.5) * 0.14, -0.66, 0.33, 0.32],
      ];
  for (const [fx, fy, rx, ry] of lobes)
    mass(
      ctx,
      x + (fx + (random() - 0.5) * 0.06) * h,
      y + fy * h,
      rx * h * (0.9 + random() * 0.25),
      ry * h * (0.9 + random() * 0.2),
      c,
      light,
      random,
      h > 26 ? 0.9 : 0.55,
    );
}

/** The broad-leaved tree of the foreground: a flared, forking trunk under heaped leafy masses. */
export function broadleaf(
  ctx: RenderContext2D,
  x: number,
  y: number,
  h: number,
  c: TreeColours,
  light: PlantLight,
  random: () => number,
) {
  const { lightX, lightStrength, bare, snow } = light;
  const lean = (random() - 0.5) * 0.08 * h;
  const fork = { x: x + lean * 0.6, y: y - h * 0.34 };
  const masses = (
    [
      [-0.3, -0.52, 0.2, 0.17],
      [0.31, -0.54, 0.2, 0.17],
      [0, -0.62, 0.26, 0.22],
      [-0.2, -0.72, 0.2, 0.17],
      [0.2, -0.74, 0.2, 0.17],
      [-0.41, -0.42, 0.13, 0.1],
      [0.42, -0.43, 0.13, 0.1],
      [0.01, -0.86, 0.19, 0.14],
      [-0.1, -0.47, 0.17, 0.12],
      [0.17, -0.48, 0.16, 0.11],
    ] as [number, number, number, number][]
  ).map(([fx, fy, rx, ry]) => ({
    x: x + lean + (fx + (random() - 0.5) * 0.05) * h,
    y: y + (fy + (random() - 0.5) * 0.04) * h,
    rx: rx * h * (0.92 + random() * 0.2),
    ry: ry * h * (0.92 + random() * 0.2),
  }));
  ctx.fillStyle = css(c.bark);
  ctx.beginPath();
  ctx.moveTo(x - h * 0.075, y + h * 0.012);
  ctx.quadraticCurveTo(x - h * 0.03, y - h * 0.05, fork.x - h * 0.03, fork.y);
  ctx.lineTo(fork.x + h * 0.03, fork.y);
  ctx.quadraticCurveTo(x + h * 0.034, y - h * 0.05, x + h * 0.08, y + h * 0.012);
  ctx.quadraticCurveTo(x, y - h * 0.012, x - h * 0.075, y + h * 0.012);
  ctx.fill();
  ctx.strokeStyle = css(c.bark);
  ctx.lineCap = 'round';
  if (bare) {
    for (const [turn, reach] of [
      [-1.05, 0.15],
      [-0.55, 0.17],
      [-0.08, 0.175],
      [0.45, 0.17],
      [1, 0.15],
    ])
      limbs(ctx, fork.x, fork.y + h * 0.015, h * reach, -Math.PI / 2 + turn, h * 0.028, 5, random);
  } else {
    for (const m of masses.slice(0, 7)) {
      ctx.lineWidth = h * 0.018;
      ctx.beginPath();
      ctx.moveTo(fork.x, fork.y + h * 0.02);
      ctx.quadraticCurveTo(lerp(fork.x, m.x, 0.3), lerp(fork.y, m.y, 0.75), m.x, m.y + m.ry * 0.3);
      ctx.stroke();
    }
  }
  // Light down one side of the trunk, and snow in the crook of it.
  ctx.strokeStyle = css(mix(c.bark, c.light, 0.45), 0.6 * lightStrength);
  ctx.lineWidth = h * 0.013;
  ctx.beginPath();
  ctx.moveTo(x + lightX * h * 0.034, y - h * 0.03);
  ctx.quadraticCurveTo(x + lightX * h * 0.018, y - h * 0.16, fork.x + lightX * h * 0.018, fork.y);
  ctx.stroke();
  if (snow) {
    ctx.fillStyle = css(snow, 0.9);
    ctx.beginPath();
    ctx.ellipse(fork.x, fork.y - h * 0.004, h * 0.034, h * 0.012, 0, 0, TAU);
    ctx.ellipse(x - h * 0.02, y + h * 0.012, h * 0.12, h * 0.018, 0, 0, TAU);
    ctx.fill();
  }
  if (bare) return;
  // One light on the whole crown: masses high and toward it are bright, those below and behind,
  // and the ones at the back, stay in shade.
  masses.forEach((m, i) => {
    const turned = clamp01(
      0.42 + (lightX * (m.x - x) * 1.1) / h + ((y - h * 0.6 - m.y) * 1.5) / h - (i < 3 ? 0.22 : 0),
    );
    const tones: TreeColours = {
      dark: mix(deepen(c.dark, 0.12), mix(c.dark, c.mid, 0.3), turned),
      mid: mix(mix(c.dark, c.mid, 0.45), c.mid, turned),
      light: mix(mix(c.mid, c.dark, 0.2), c.light, turned),
      bark: c.bark,
    };
    mass(ctx, m.x, m.y, m.rx, m.ry, tones, light, random, 4.2);
  });
}

/** Grass tufts at the given roots: thin tapered blades, some of them catching the light. */
export function grass(
  ctx: RenderContext2D,
  roots: (Point & { size: number })[],
  dark: Rgb,
  light: Rgb,
  lightX: number,
  strength: number,
  random: () => number,
) {
  for (const lit of [false, true]) {
    ctx.fillStyle = css(lit ? light : dark, lit ? 0.35 + 0.55 * strength : 0.9);
    ctx.beginPath();
    for (const { x, y, size } of roots) {
      if (lit && random() < 0.45) continue;
      const blades = 4 + Math.floor(random() * 4);
      const sway = (random() - 0.4) * size * 0.5;
      for (let k = 0; k < blades; k++) {
        const h = size * (0.5 + random() * 0.6) * (lit ? 0.85 : 1);
        const at = (k / blades - 0.5) * size * 0.7;
        blade(ctx, x + at, y, h, sway + at * 0.7 + (lit ? lightX * size * 0.06 : 0), size * 0.045);
      }
    }
    ctx.fill();
  }
}

/** Meadow flowers: small uneven petals of one colour with a darker heart. */
export function flowers(
  ctx: RenderContext2D,
  heads: (Point & { size: number })[],
  petal: Rgb,
  stalk: Rgb,
  random: () => number,
) {
  ctx.strokeStyle = css(stalk, 0.8);
  ctx.lineCap = 'round';
  for (const { x, y, size } of heads) {
    ctx.lineWidth = Math.max(0.5, size * 0.22);
    ctx.beginPath();
    ctx.moveTo(x + (random() - 0.5) * size, y + size * (2.6 + random() * 1.6));
    ctx.quadraticCurveTo(x, y + size * 1.4, x, y);
    ctx.stroke();
  }
  ctx.fillStyle = css(petal, 0.95);
  ctx.beginPath();
  for (const { x, y, size } of heads)
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * TAU + random();
      const px = x + Math.cos(a) * size * 0.5,
        py = y + Math.sin(a) * size * 0.36;
      ctx.moveTo(px + size * 0.5, py);
      ctx.ellipse(px, py, size * 0.5, size * 0.4, a, 0, TAU);
    }
  ctx.fill();
  ctx.fillStyle = css(deepen(mix(petal, hex('#e0a030'), 0.5), 0.2), 0.8);
  ctx.beginPath();
  for (const { x, y, size } of heads) {
    ctx.moveTo(x + size * 0.24, y);
    ctx.ellipse(x, y, size * 0.24, size * 0.18, 0, 0, TAU);
  }
  ctx.fill();
}

/** How far a plant colour is taken into the air between it and the viewer. */
export const distantTrees = (c: TreeColours, air: Rgb, amount: number): TreeColours => ({
  dark: mix(c.dark, air, clamp01(amount)),
  mid: mix(c.mid, air, clamp01(amount * 0.9)),
  light: mix(c.light, air, clamp01(amount * 0.75)),
  bark: mix(c.bark, air, clamp01(amount)),
});
