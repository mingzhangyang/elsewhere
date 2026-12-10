import { seededRandom } from '../lib/random';
import { crown, type LandScene } from './landscape';
import { clamp01, css, deepen, glowAt, hex, mark, mix, type Rgb } from './paint';
import { seasonalColours } from './seasons';

// Stone, plaster and brick, by day; dusk and night bring them toward the land's shade.
const FACADES = ['#e2d2b4', '#cf9a74', '#a9b4bf', '#efe3c9', '#b5715a', '#c8bca4', '#8f9fae'].map(hex);
const LAMP = hex('#ffd37e');

interface Block {
  x: number;
  w: number;
  h: number;
  colour: Rgb;
  kind: number;
  seed: number;
}

/**
 * A riverside city seen from high ground across the water, painted in washes: buildings each at
 * their own depth, paler with distance and gathered around a downtown, lit windows from dusk on,
 * trees and lamps along the quay, and the city's light broken on the river. Everything is below the horizon line and illustrative.
 */
export function paintCity(scene: LandScene, haze: Rgb) {
  const { ctx, width, height, horizonY, unit, palette, day, seed, lightStrength, season } = scene;
  const ground = height - horizonY;
  if (ground < 12 * unit) return;
  const random = seededRandom(seed + 211);
  const dusk = 1 - day;
  // Lit windows come on through twilight: none by day, most at night.
  const lit = clamp01(dusk * 1.4 - 0.25);
  const quay = horizonY + ground * 0.68;
  const riverTop = quay + Math.max(3 * unit, ground * 0.035);

  // The city from the horizon to the quay, painted far to near in thin slices of depth. Each
  // building sits at its own depth and the blocks gather and thin across the city, so it reads as
  // one city seen at a slant rather than as rows of facades.
  const span = quay - horizonY;
  const tones = seasonalColours[season];
  const park = mix(deepen(palette.landMid, 0.2), hex(tones.turf), 0.15 + 0.55 * day);
  const reflections: { x: number; w: number; colour: Rgb; alpha: number }[] = [];
  const landmarkX = width * (0.22 + random() * 0.56);
  const landmarkDepth = 0.55 + random() * 0.15;
  // Downtown: the towers gather around the landmark and thin out toward the edges of the city.
  const downtown = (x: number) => 0.5 + 0.9 * Math.exp(-(((x - landmarkX) / (width * 0.24)) ** 2));
  // Districts: where the blocks crowd and where they open onto streets, squares and parks.
  const waves = [0, 1, 2].map((i) => ({
    k: ((2 + i * 3 + random() * 2) * Math.PI) / width,
    phase: random() * Math.PI * 2,
    drift: (random() - 0.5) * width * 0.6,
  }));
  const crowd = (x: number, d: number) =>
    waves.reduce((sum, w) => sum + Math.sin((x + w.drift * d) * w.k + w.phase), 0) / 3;
  const tone = (colour: Rgb, air: number) =>
    mix(
      mix(
        deepen(palette.landMid, 0.15),
        mix(colour, mix(palette.landLight, palette.glow, 0.2), 0.18),
        0.12 + 0.88 * day,
      ),
      haze,
      air,
    );
  const airAt = (d: number) => Math.pow(1 - d, 1.4) * 0.85 + 0.1;
  // The city's fabric: streets and low roofs too small to draw one by one, darkening forward.
  const fabric = ctx.createLinearGradient(0, horizonY, 0, quay);
  fabric.addColorStop(0, css(deepen(tone(FACADES[5], airAt(0.05)), 0.18)));
  fabric.addColorStop(1, css(deepen(tone(FACADES[5], airAt(1)), 0.4)));
  ctx.fillStyle = fabric;
  ctx.fillRect(0, horizonY + 1, width, span + 1 * unit);

  const slices = 14;
  for (let i = 0; i < slices; i++) {
    const near = i / (slices - 1);
    const d = 0.05 + 0.95 * near;
    const gap = (span * 0.95) / (slices - 1);
    const far = d < 0.12;
    const scale = Math.max(0.15, d) * ground;
    // Low buildings packed in the fabric, too small for windows: small faces of mixed stone and
    // brick, lighter at the roofline, so the ground between towers reads as city.
    const bit = (4 + d * 9) * unit;
    const sliceTop = horizonY + span * d - gap;
    for (let x = -bit + random() * bit; x < width; x += bit * (0.6 + random() * 0.7)) {
      const y = sliceTop + random() * gap * 1.2;
      if (y <= horizonY + 2 * unit) continue;
      const air = airAt((y - horizonY) / span);
      // Where the city opens up, trees in parks and along avenues instead of roofs.
      if (d > 0.2 && random() > 0.75 + 0.5 * crowd(x, d)) {
        ctx.fillStyle = css(mix(deepen(park, random() * 0.25), haze, air));
        ctx.beginPath();
        mark(ctx, x + bit / 2, y - bit * 0.3, bit * (0.9 + random() * 0.6), bit * 0.6, 0, 0);
        ctx.fill();
        continue;
      }
      const face = tone(FACADES[Math.floor(random() * FACADES.length)], air);
      const h = Math.min(bit * (0.4 + random() * 0.7), y - horizonY - 1 * unit);
      const w = bit * (0.6 + random() * 0.6);
      ctx.fillStyle = css(deepen(face, 0.05 + random() * 0.25));
      ctx.fillRect(x, y - h, w, h);
      ctx.fillStyle = css(mix(face, palette.cloudLight, 0.25), 0.5 * day);
      ctx.fillRect(x, y - h, w * 0.9, 0.8 * unit);
      if (lit > 0.05 && random() < 0.12 + 0.2 * d) {
        const size = (0.9 + random() * 0.6) * unit;
        ctx.fillStyle = css(LAMP, (0.35 + 0.3 * random()) * lit * (1 - air * 0.5));
        ctx.fillRect(x + w * random() * 0.7, y - h * (0.3 + random() * 0.5), size, size);
      }
    }
    // The buildings of this slice, each at its own depth within it.
    const blocks: (Block & { base: number; air: number })[] = [];
    for (let x = -20 * unit; x < width + 20 * unit; ) {
      const shape = random();
      // Mostly mid-width blocks, some slender towers, some long low halls.
      const w = (shape < 0.15 ? 0.025 : shape > 0.88 ? 0.14 : 0.04 + random() * 0.06) * scale * (far ? 2 : 1);
      // Dense downtown, open districts between, and a full frontage along the quay.
      const busy = 0.15 + 0.55 * crowd(x, d) + 0.45 * (downtown(x) - 0.5) + (i === slices - 1 ? 0.4 : 0);
      if (random() > busy) {
        x += w * (0.6 + random() * 1.2);
        continue;
      }
      const base = Math.min(quay, horizonY + span * d + (random() - 0.5) * gap * 1.4);
      const bd = (base - horizonY) / span;
      const room = Math.max(2 * unit, base - horizonY - 2 * unit);
      const tall = random();
      const reach = far
        ? 0.04 + tall * 0.06
        : (shape > 0.88 ? 0.05 + tall * 0.06 : 0.07 + tall * tall * tall * (shape < 0.15 ? 0.6 : 0.42)) *
          downtown(x + w / 2);
      blocks.push({
        x,
        w,
        h: Math.min(room, scale * reach) * (0.7 + random() * 0.3),
        colour: FACADES[Math.floor(random() * FACADES.length)],
        kind: Math.floor(random() * 4),
        seed: Math.floor(random() * 1e6),
        base,
        air: airAt(bd),
      });
      x += w * (0.7 + random() * 0.5);
    }
    if (d < landmarkDepth && landmarkDepth <= d + 0.95 / (slices - 1)) {
      const w = scale * 0.07;
      const base = horizonY + span * landmarkDepth;
      blocks.push({
        x: landmarkX - w / 2,
        w,
        // The tallest thing in the city, in pale stone that holds the last light.
        h: Math.max(2 * unit, base - horizonY - 2 * unit),
        colour: FACADES[3],
        kind: 4,
        seed: seed + 5,
        base,
        air: airAt(landmarkDepth),
      });
    }
    // Farther first, then taller behind shorter, so silhouettes overlap like a city.
    blocks.sort((a, b) => a.base - b.base || b.h - a.h);
    for (const b of blocks) {
      const body = tone(b.colour, b.air);
      paintBuilding(scene, b, b.base, body, b.air, lit, far);
      if (d > 0.2) reflections.push({ x: b.x, w: b.w, colour: body, alpha: 0.75 - b.air * 0.5 });
    }
  }
  // Haze lying over the far city, thinning toward the viewer.
  const air = ctx.createLinearGradient(0, horizonY + 1, 0, horizonY + span * 0.5);
  air.addColorStop(0, css(haze, 0.35));
  air.addColorStop(1, css(haze, 0));
  ctx.fillStyle = air;
  ctx.fillRect(0, horizonY + 1, width, span * 0.5);

  // The quay: an embankment wall in shade, its coping catching the light.
  const wallTop = quay - 1 * unit;
  ctx.fillStyle = css(mix(deepen(palette.landMid, 0.3), hex('#a89c88'), 0.15 + 0.6 * day));
  ctx.fillRect(0, wallTop, width, riverTop - wallTop + 1);
  ctx.fillStyle = css(mix(palette.landLight, palette.cloudLight, 0.4), 0.25 + 0.45 * lightStrength);
  ctx.fillRect(0, wallTop, width, 1.2 * unit);

  // Trees along the quay in the season's colours, and lamps between them.
  const trees = {
    dark: deepen(mix(palette.landNear, hex(tones.turf), 0.3 * day), 0.2),
    mid: mix(palette.landNear, hex(tones.turf), 0.25 + 0.5 * day),
    light: mix(palette.leafLight, hex(tones.leaf), 0.8 * day),
    bark: deepen(palette.landNear, 0.3),
  };
  const size = Math.min(ground * 0.07, quay - horizonY - 4 * unit);
  const lamps: number[] = [];
  if (size > 4 * unit) {
    const grove = seededRandom(seed + 223);
    for (let x = grove() * size; x < width + size; x += size * (1.1 + grove() * 0.5)) {
      if (grove() < 0.15) {
        lamps.push(x);
        continue;
      }
      crown(scene, x, wallTop, size * (0.8 + grove() * 0.35), false, trees, grove);
    }
  }
  for (const x of lamps) {
    const top = wallTop - size * 0.9;
    ctx.strokeStyle = css(deepen(palette.landNear, 0.4));
    ctx.lineWidth = 1.2 * unit;
    ctx.beginPath();
    ctx.moveTo(x, wallTop);
    ctx.lineTo(x, top);
    ctx.stroke();
    glowAt(ctx, x, top, 12 * unit, LAMP, 0.9 * lit);
  }

  // The river: the sky's colour near the far bank, deepening toward the viewer.
  const river = ctx.createLinearGradient(0, riverTop, 0, height);
  river.addColorStop(0, css(mix(palette.horizon, palette.lower, 0.4)));
  river.addColorStop(1, css(mix(deepen(palette.landNear, 0.2), hex(tones.sea), 0.5 * day)));
  ctx.fillStyle = river;
  ctx.fillRect(0, riverTop, width, height - riverTop + 1);
  // Buildings in the water: soft vertical washes of their colours, broken by ripples.
  const depthOfRiver = height - riverTop;
  for (const r of reflections) {
    ctx.fillStyle = css(r.colour, r.alpha * 0.55);
    ctx.beginPath();
    for (let y = riverTop + 1 * unit; y < height; y += 4 * unit) {
      const t = (y - riverTop) / depthOfRiver;
      if (random() < 0.25 + t * 0.4) continue;
      mark(
        ctx,
        r.x + r.w / 2 + (random() - 0.5) * r.w * 0.3,
        y,
        r.w * (0.7 + random() * 0.4),
        1.6 * unit,
        0,
        0,
      );
    }
    ctx.fill();
  }
  // Lamplight and lit windows in the water: long broken streaks.
  if (lit > 0.05) {
    ctx.fillStyle = css(LAMP, 0.55 * lit);
    ctx.beginPath();
    const lights = [...lamps, ...reflections.filter(() => random() < 0.5).map((r) => r.x + r.w * random())];
    for (const x of lights)
      for (let y = riverTop + 2 * unit; y < height; y += (3 + random() * 5) * unit) {
        const t = (y - riverTop) / depthOfRiver;
        if (random() < 0.35 + t * 0.35) continue;
        mark(
          ctx,
          x + (random() - 0.5) * (2 + t * 10) * unit,
          y,
          (4 + random() * 8 + t * 10) * unit,
          0.9 * unit,
          0,
          0,
        );
      }
    ctx.fill();
  }
  // Ripples: light and dark strokes, closer far out, longer near the viewer.
  for (const [colour, alpha] of [
    [mix(palette.lower, palette.cloudLight, 0.5), 0.22],
    [deepen(palette.landNear, 0.3), 0.18],
  ] as [Rgb, number][]) {
    ctx.fillStyle = css(colour, alpha);
    ctx.beginPath();
    for (let i = 0; i < 70; i++) {
      const t = random();
      mark(
        ctx,
        random() * width,
        riverTop + t * t * depthOfRiver,
        (12 + t * 60) * unit,
        (0.5 + t * 1.6) * unit,
        0,
        0,
      );
    }
    ctx.fill();
  }
}

/** One building: a wash for the front, a darker side away from the light, a roof, and windows. */
function paintBuilding(
  scene: LandScene,
  b: Block,
  base: number,
  body: Rgb,
  air: number,
  lit: number,
  far: boolean,
) {
  const { ctx, unit, lightX, lightStrength, palette, day } = scene;
  const random = seededRandom(b.seed);
  const top = base - b.h;
  const side = far ? 0 : b.w * 0.16;
  const sideX = lightX >= 0 ? b.x - side : b.x + b.w;
  // The side turned from the light.
  if (side) {
    ctx.fillStyle = css(deepen(body, 0.22 + 0.1 * lightStrength));
    ctx.beginPath();
    ctx.moveTo(sideX, base);
    ctx.lineTo(sideX, top + side * 0.35);
    ctx.lineTo(sideX + side, top);
    ctx.lineTo(sideX + side, base);
    ctx.fill();
  }
  // The front, laid wet: lighter at the top where it meets the sky.
  const front = ctx.createLinearGradient(0, top, 0, base);
  front.addColorStop(0, css(mix(body, palette.cloudLight, 0.12 * day)));
  front.addColorStop(1, css(deepen(body, 0.1)));
  ctx.fillStyle = front;
  ctx.beginPath();
  if (b.kind === 4) {
    // The city's landmark: a tower that narrows in steps to a spire.
    const steps = 4;
    let w = b.w,
      y = base;
    const cx = b.x + b.w / 2;
    for (let i = 0; i < steps; i++) {
      const h = (b.h * 0.85) / steps;
      ctx.rect(cx - w / 2, y - h, w, h + 0.5);
      y -= h;
      w *= 0.78;
    }
    ctx.moveTo(cx - w / 2, y);
    ctx.lineTo(cx, base - b.h);
    ctx.lineTo(cx + w / 2, y);
  } else if (b.kind === 3 && !far) {
    // An older building with a pitched roof.
    ctx.rect(b.x, top + b.w * 0.18, b.w, b.h - b.w * 0.18);
    ctx.moveTo(b.x - 0.5 * unit, top + b.w * 0.2);
    ctx.lineTo(b.x + b.w / 2, top);
    ctx.lineTo(b.x + b.w + 0.5 * unit, top + b.w * 0.2);
  } else if (b.kind === 2 && !far) {
    // A set-back top.
    ctx.rect(b.x, top + b.h * 0.18, b.w, b.h * 0.82);
    ctx.rect(b.x + b.w * 0.18, top, b.w * 0.64, b.h * 0.2);
  } else ctx.rect(b.x, top, b.w, b.h);
  ctx.fill();
  // Pigment pooled at the edges of the wash.
  ctx.strokeStyle = css(deepen(body, 0.4), 0.2 * (1 - air));
  ctx.lineWidth = 1.1 * unit;
  ctx.stroke();
  // Light on the edge that faces it.
  if (!far && lightStrength > 0.1) {
    ctx.fillStyle = css(mix(palette.glow, palette.cloudLight, 0.5), 0.35 * lightStrength * (1 - air));
    ctx.fillRect(lightX >= 0 ? b.x + b.w - b.w * 0.12 : b.x, top + b.h * 0.1, b.w * 0.12, b.h * 0.9);
  }
  // Windows: a grid of small marks; from dusk on, some of them glow.
  const cell = Math.max(2.4 * unit, b.w / (3 + Math.floor(random() * 4)));
  if (far || b.w < 6 * unit) {
    if (lit > 0.05) {
      ctx.fillStyle = css(LAMP, 0.55 * lit * (1 - air * 0.5));
      for (let i = 0; i < 3; i++)
        if (random() < 0.6) ctx.fillRect(b.x + random() * b.w, top + random() * b.h, 1.2 * unit, 1.2 * unit);
    }
    return;
  }
  const ww = cell * 0.42,
    wh = cell * 0.55;
  const glass = mix(deepen(body, 0.3), palette.lower, 0.35);
  const startY = b.kind === 4 ? base - b.h * 0.8 : top + cell * (b.kind === 3 ? 1.2 : 0.7);
  for (let y = startY; y < base - cell * 0.9; y += cell * 1.15)
    for (let x = b.x + cell * 0.3; x < b.x + b.w - ww; x += cell) {
      const glow = random() < 0.45 + 0.25 * random();
      if (lit > 0.05 && glow) {
        ctx.fillStyle = css(
          mix(LAMP, hex('#ffb35c'), random() * 0.6),
          (0.6 + 0.4 * random()) * lit * (1 - air * 0.6),
        );
      } else ctx.fillStyle = css(glass, (0.35 + random() * 0.3) * (1 - air * 0.7));
      ctx.fillRect(x, y, ww, wh);
    }
}
