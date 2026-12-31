import { seededRandom } from '../lib/random';
import { landLight } from './landLight';
import type { LandScene } from './landscape';
import { fieldNoise } from './cloudField';
import { context2d, createScratchCanvas, imageSize } from './scratchCanvas';
import { gather, soften } from './strokes';
import { clamp01, css, deepen, glowAt, hex, lerp, mark, mix, noise1, type Rgb } from './paint';
import { seasonalColours } from './seasons';

// The rock of the headland and its shaded side: chalk, sandstone, limestone, slate.
const ROCKS: [string, string][] = [
  ['#f3ead8', '#b9ad9e'],
  ['#d99e6c', '#a4684e'],
  ['#d9cbb2', '#978a7c'],
  ['#8d939c', '#5b606e'],
];

/** A tidal cove seen from above. The same shoreline guides the sand, shoals and incoming surf. */
export function paintCove(scene: LandScene) {
  const { ctx, width, height, horizonY, day, seed, palette, season, unit, lightX, lightStrength } = scene;
  const land = landLight(scene, mix(palette.landFar, palette.horizon, 0.3));
  const depth = height - horizonY;
  if (depth < 10 * unit) return;
  const random = seededRandom(seed + 103);
  const weathering = noise1(seed + 105);
  const side = random() < 0.5 ? -1 : 1;
  const reach = Math.min(0.56 * width, depth * 2.45);
  const tones = seasonalColours[season];
  const local = (colour: string) => mix(deepen(palette.landMid, 0.38), hex(colour), 0.04 + day * 0.94);
  const sand = local(tones.sand);
  const shallow = local(tones.shallow);
  const foam = mix(palette.horizon, hex('#fff7df'), day * 0.9);
  const surf = (season === 'winter' ? 1.25 : season === 'summer' ? 0.8 : 1) * reach;
  const shore = (t: number) => reach * (0.11 + 0.74 * t * t - 0.065 * Math.sin(t * Math.PI * 2));
  const yAt = (t: number) => horizonY + depth * (0.44 + 0.56 * t);
  ctx.save();
  ctx.translate(side > 0 ? 0 : width, 0);
  ctx.scale(side, 1);

  // Draw nested strips from offshore towards the dry beach. Break up the wave crests along their length.
  const band = (offset: number, colour: Rgb, alpha: number) => {
    ctx.fillStyle = css(colour, alpha);
    ctx.beginPath();
    ctx.moveTo(-2, yAt(0));
    for (let i = 0; i <= 84; i++) {
      const t = i / 84;
      const swell = (0.24 + 0.76 * t) * (0.89 + 0.17 * weathering(t * 15 + offset * 8));
      ctx.lineTo(shore(t) + offset * surf * swell, yAt(t));
    }
    ctx.lineTo(-2, height + 1);
    ctx.fill();
  };
  band(0.58, shallow, 0.18);
  band(0.33, shallow, 0.35);
  band(0.14, shallow, 0.48);
  band(0.018, foam, 0.94);
  band(0, mix(sand, shallow, 0.28), 1);
  band(-0.08, sand, 1);
  for (let line = 1; line <= 4; line++) {
    const offset = surf * (0.09 * line + 0.015 * line * line);
    for (let t = 0; t < 1; ) {
      const span = (0.044 + random() * 0.13) / Math.sqrt(line);
      const points = Array.from({ length: 17 }, (_, j) => {
        const u = j / 16,
          q = t + span * u;
        return {
          x: shore(q) + offset * (0.21 + 0.79 * q) + surf * 0.018 * weathering(23 * q + line),
          y: yAt(q),
          curl: Math.sin(Math.PI * u) * depth * (0.004 + q * 0.022) * (0.7 + 0.3 * weathering(80 * q)),
        };
      });
      // The lit lip spills onto a darker translucent face, tapering at both ends.
      for (const [colour, thickness] of [
        [deepen(shallow, 0.2), 1.5],
        [foam, 0.5],
      ] as const) {
        ctx.fillStyle = css(colour, (0.72 - line * 0.13) * (colour === foam ? 1 : 0.5));
        ctx.beginPath();
        for (const p of points) ctx.lineTo(p.x, p.y);
        for (let j = points.length - 1; j >= 0; j--) {
          const p = points[j];
          ctx.lineTo(p.x, p.y + p.curl * thickness);
        }
        ctx.fill();
      }
      t += span + random() * 0.032;
    }
  }

  // Little skipping stones and seaweed gather just above the high-water mark.
  for (let i = 0; i < 115; i++) {
    const t = random();
    const x = shore(t) * (0.12 + random() * 0.8);
    ctx.fillStyle = css(deepen(sand, 0.48), 0.22 + random() * 0.26);
    ctx.beginPath();
    ctx.ellipse(x, yAt(t), (0.8 + 2 * t * random()) * unit, (0.4 + t) * unit, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  const rock = scene.landscapeArt;
  if (rock) {
    const { width: rockWidth, height: rockHeight } = imageSize(rock);
    const w = reach * 0.93;
    const h = (w * rockHeight) / rockWidth;
    const base = yAt(0.14);
    // Break the reflected cliff into short horizontal bands as the water recedes from its foot.
    ctx.save();
    ctx.translate(0, base);
    ctx.scale(1, -0.32);
    for (let i = 0; i < 13; i++) {
      const v = i / 13;
      ctx.globalAlpha = 0.24 * (1 - v);
      const slice = rockHeight / 13;
      ctx.drawImage(
        rock,
        0,
        rockHeight - (i + 1) * slice,
        rockWidth,
        slice * 0.75,
        (weathering(i * 0.7) - 0.5) * 12 * unit,
        (-(i + 1) * h) / 13,
        w,
        (h / 13) * 0.75,
      );
    }
    ctx.restore();
    ctx.drawImage(rock, 0, base - h, w, h);
    for (let i = 0; i < 42; i++) {
      const t = random();
      ctx.fillStyle = css(foam, 0.16 + random() * 0.36);
      ctx.beginPath();
      ctx.ellipse(
        w * t,
        base + (random() - 0.5) * h * 0.1,
        (1 + random() * 7) * unit,
        (0.4 + random() * 0.65) * unit,
        0,
        0,
        Math.PI * 2,
      );
      ctx.fill();
    }
  } else paintHeadland();
  // Marram follows the dune ridge. The same clumps flower in spring and carry seed in autumn.
  const duneY = (t: number) => height - depth * (0.17 * (1 - t * t) + 0.03 * Math.cos(4 * t));
  const duneWidth = reach * 0.44;
  ctx.beginPath();
  ctx.moveTo(0, height);
  for (let i = 0; i <= 42; i++) ctx.lineTo((duneWidth * i) / 42, duneY(i / 42));
  ctx.lineTo(duneWidth, height);
  ctx.fillStyle = css(mix(sand, local(tones.turf), 0.5));
  ctx.fill();
  for (let i = 0; i < 108; i++) {
    const t = random();
    const x = duneWidth * t;
    const y = lerp(duneY(t), height, random());
    const h = depth * (0.017 + random() * 0.081) * (1.18 - t * 0.65);
    for (let j = 0; j < 5; j++) {
      const sway = (random() - 0.38) * h;
      const tip = y - h * (0.48 + random() * 0.55);
      ctx.fillStyle = css(mix(local(tones.turf), deepen(sand, 0.38), random() * 0.8));
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(x + sway * 0.28, tip + h * 0.16, x + sway, tip);
      ctx.quadraticCurveTo(x + sway * 0.24 + h * 0.09, tip + h * 0.27, x + h * 0.06, y);
      ctx.fill();
      if (j === 0 && (season === 'spring' || season === 'autumn')) {
        ctx.fillStyle = css(local(season === 'spring' ? '#e3a6b3' : '#bd8a58'));
        ctx.beginPath();
        ctx.ellipse(x + sway, tip, h * 0.11, h * (season === 'spring' ? 0.11 : 0.22), 0.3, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  ctx.restore();

  /** A headland of this coast's own rock, with stacks off its point and sometimes a lighthouse. */
  function paintHeadland() {
    const form = seededRandom(seed + 109);
    const profile = noise1(seed + 111);
    const bays = noise1(seed + 113);
    const [stone, dark] = ROCKS[Math.floor(form() * ROCKS.length)];
    // The seaward light: the picture is mirrored when the beach lies to the right.
    const light = lightX * side;
    const face = land.lit(stone);
    const shade = mix(land.shadeOf(land.lit(dark), 0.3), palette.cloudShadow, 0.14);
    const cap = land.snow ?? land.lit(tones.turf);
    const length = reach * (0.72 + form() * 0.3);
    const base = yAt(0.14);
    const tall = Math.min((base - horizonY) * 0.72, length * (0.2 + form() * 0.09));
    const drop = 0.62 + form() * 0.3;
    /** Height of the cliff along the headland, falling to the sea at its point. */
    const crestAt = (t: number) =>
      tall *
      (0.6 + 0.62 * profile(t * 3.1)) *
      (1 - 0.72 * Math.max(0, (t - drop) / (1 - drop)) ** 1.5) *
      (1 - Math.max(0, (t - 0.94) / 0.06) ** 2) *
      0.86;
    const footAt = (t: number) => base + (bays(t * 7) - 0.5) * tall * 0.1;

    const rockMass = (x0: number, w: number, top: (t: number) => number, foot: (t: number) => number) => {
      const steps = Math.max(8, Math.round(w / (5 * unit)));
      // The rock standing in the water: broken level strokes under its foot.
      ctx.fillStyle = css(mix(shade, shallow, 0.35), 0.3);
      ctx.beginPath();
      for (let k = 0; k < 26; k++) {
        const v = form();
        mark(
          ctx,
          x0 + w * form(),
          base + v * tall * 0.62,
          (18 + form() * 50) * unit * (1 - v * 0.5),
          1.5 * unit,
        );
      }
      ctx.fill();
      rockFace(x0, w, top, foot);
      // Turf over the edge, hanging lower in places.
      for (const [colour, thick, alpha] of [
        [land.shadeOf(cap, 0.3), 1, 0.9],
        [mix(cap, palette.landLight, 0.35), 0.52, 0.5 + 0.5 * lightStrength],
      ] as [Rgb, number, number][]) {
        ctx.fillStyle = css(colour, alpha);
        ctx.beginPath();
        for (let i = 0; i <= steps; i++)
          ctx.lineTo(x0 + (w * i) / steps, foot(i / steps) - top(i / steps) - 0.8 * unit);
        for (let i = steps; i >= 0; i--) {
          const t = i / steps;
          const hang = tall * 0.055 * (0.3 + 1.4 * bays(t * 27 + 5)) * Math.min(1, top(t) / (tall * 0.4));
          ctx.lineTo(x0 + w * t, foot(t) - top(t) + hang * thick);
        }
        ctx.fill();
      }
    };

    /**
     * The face of the rock, worked out on a small grid and gathered into strokes: buttresses and
     * clefts run down it, beds lie across it, and each side is lit or shaded as it faces the light.
     */
    function rockFace(x0: number, w: number, top: (t: number) => number, foot: (t: number) => number) {
      const px = 1.7 * unit;
      const high = base - tall * 1.3;
      const cols = Math.ceil(w / px),
        rows = Math.ceil((base + tall * 0.12 - high) / px);
      const sheet = createScratchCanvas(cols, rows);
      const into = sheet && context2d(sheet);
      if (!sheet || !into) return;
      const own = Math.floor(form() * 1e6);
      const relief = (x: number, y: number) => {
        const lean = x + (fieldNoise(x / 60, y / 34, own) - 0.5) * 34;
        const cleft = Math.abs(2 * fieldNoise(lean / 34, y / 170, own + 1) - 1);
        const rib = Math.abs(2 * fieldNoise(lean / 13, y / 74, own + 2) - 1);
        return cleft * 0.95 + rib * 0.4 + fieldNoise(x / 7, y / 12, own + 3) * 0.24;
      };
      const pixels = new Float32Array(cols * rows * 3);
      const alpha = new Float32Array(cols * rows);
      const wet = deepen(shade, 0.4);
      const bright = mix(face, palette.cloudLight, 0.3 * day);
      for (let c = 0; c < cols; c++) {
        const t = clamp01((c + 0.5) / cols);
        const bottom = (foot(t) - high) / px;
        const edge = bottom - top(t) / px;
        for (let r = 0; r < rows; r++) {
          const i = r * cols + c;
          alpha[i] = clamp01(r - edge + 0.5) * clamp01(bottom - r + 0.5);
          const x = c * px * (1 / unit),
            y = r * px * (1 / unit);
          const slope = (relief(x + 3.4, y) - relief(x - 3.4, y)) * light;
          const depth = relief(x, y);
          const bed = fieldNoise(x / 70, y / 7 + 3 * fieldNoise(x / 90, 4, own + 5), own + 4);
          const facing = 0.5 + slope * 1.15 + (depth - 0.75) * 0.5 - (bed > 0.6 ? 0.13 : 0);
          const value =
            0.27 +
            (facing > 0.34 ? 0.26 : 0) +
            (facing > 0.52 ? 0.28 : 0) +
            (facing > 0.72 ? 0.24 : 0) +
            0.14 * facing;
          const lit = clamp01(value * (0.5 + 0.5 * lightStrength));
          const tide = clamp01(1 - (bottom - r) / (rows * 0.13));
          for (let j = 0; j < 3; j++) {
            const v = shade[j] + (bright[j] - shade[j]) * lit;
            pixels[i * 3 + j] = v + (wet[j] - v) * 0.7 * tide;
          }
        }
      }
      const strokes = soften(gather(pixels, cols, rows, 1), cols, rows);
      const image = into.createImageData(cols, rows);
      for (let i = 0; i < cols * rows; i++) {
        for (let j = 0; j < 3; j++) image.data[i * 4 + j] = strokes[i * 3 + j];
        image.data[i * 4 + 3] = alpha[i] * 255;
      }
      into.putImageData(image, 0, 0);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(sheet, x0, high, cols * px, rows * px);
    }

    // Stacks left standing off the point, the farthest the smallest.
    const stacks = Math.floor(form() * 3.4);
    for (let k = stacks; k >= 1; k--) {
      const w = length * (0.05 + form() * 0.05);
      const h = tall * (0.62 - k * 0.1 + form() * 0.2);
      const x = length * (1.0 + k * (0.09 + form() * 0.05));
      rockMass(
        x,
        w,
        (t) => h * (0.8 + 0.3 * profile(t * 2 + k * 9)) * Math.min(1, 6 * t + 0.35, 6 * (1 - t) + 0.35),
        () => base,
      );
    }
    // The grass behind the edge, rising a little inland, seen because the viewer stands higher.
    const inland = (t: number) => {
      const room = footAt(t) - horizonY - 4 * unit;
      return Math.min(room, crestAt(t) * (1.06 + 0.5 * (1 - t) ** 0.8 * (0.5 + bays(t * 2.3 + 11))));
    };
    const slope = ctx.createLinearGradient(0, base - tall * 1.35, 0, base - tall * 0.4);
    slope.addColorStop(0, css(mix(cap, palette.landLight, 0.2)));
    slope.addColorStop(1, css(land.shadeOf(cap, 0.2)));
    ctx.fillStyle = slope;
    ctx.beginPath();
    for (let i = 0; i <= 60; i++) ctx.lineTo((length * i) / 60 - 4 * unit, footAt(i / 60) - inland(i / 60));
    for (let i = 60; i >= 0; i--)
      ctx.lineTo((length * i) / 60 - 4 * unit, footAt(i / 60) - crestAt(i / 60) * 0.9);
    ctx.fill();
    for (let i = 0; i < 34; i++) {
      const t = form() * 0.9;
      const v = form();
      const y = footAt(t) - lerp(crestAt(t), inland(t), v);
      ctx.fillStyle = css(form() < 0.5 ? land.shadeOf(cap, 0.3) : mix(cap, palette.landLight, 0.5), 0.3);
      ctx.beginPath();
      mark(ctx, length * t, y, (16 + form() * 40) * unit, (0.8 + form() * 1.4) * unit, 0.04);
      ctx.fill();
    }
    if (form() < 0.62) lighthouse(length * (0.28 + form() * 0.4));
    rockMass(-4 * unit, length, crestAt, footAt);
    // Fallen blocks, and the white of the swell around everything that stands in it.
    for (let i = 0; i < 24; i++) {
      const x = form() * length * 1.02;
      const s = (1.6 + form() * form() * 7) * unit;
      ctx.fillStyle = css(mix(shade, face, form() * 0.5));
      ctx.beginPath();
      ctx.ellipse(x, base + (form() - 0.2) * 4 * unit, s * 1.4, s * 0.8, 0, Math.PI, 0);
      ctx.fill();
    }
    ctx.fillStyle = css(foam, 0.62);
    ctx.beginPath();
    for (let i = 0; i < 46; i++)
      mark(
        ctx,
        form() * length * 1.03,
        base + (form() * 5 - 1) * unit,
        (8 + form() * 26) * unit,
        (0.6 + form()) * unit,
      );
    ctx.fill();

    /** A white tower on the headland, lit from dusk on. */
    function lighthouse(x: number) {
      const t = x / length;
      const foot = footAt(t) - lerp(crestAt(t), inland(t), 0.45);
      const h = Math.min(tall * 0.72, foot - horizonY - 3 * unit);
      if (h < 14 * unit) return;
      const w = h * 0.2;
      const white = land.lit('#fbf5ea');
      const red = land.lit('#c8503f');
      const glow = clamp01(1.25 - day * 1.6);
      const tower = (from: number, to: number, colour: Rgb) => {
        const at = (v: number) => w * (0.5 - 0.17 * v);
        ctx.fillStyle = css(colour);
        ctx.beginPath();
        ctx.moveTo(x - at(from), foot - h * from);
        ctx.lineTo(x - at(to), foot - h * to);
        ctx.lineTo(x + at(to), foot - h * to);
        ctx.lineTo(x + at(from), foot - h * from);
        ctx.fill();
      };
      tower(0, 0.8, white);
      tower(0.26, 0.46, red);
      ctx.fillStyle = css(deepen(white, 0.42), 0.4);
      ctx.fillRect(light > 0 ? x - w * 0.42 : x + w * 0.08, foot - h * 0.8, w * 0.32, h * 0.8);
      ctx.fillStyle = css(deepen(red, 0.3));
      ctx.fillRect(x - w * 0.46, foot - h * 0.82, w * 0.92, h * 0.035);
      ctx.fillStyle = css(mix(deepen(white, 0.3), hex('#ffe3a0'), glow));
      ctx.fillRect(x - w * 0.24, foot - h * 0.92, w * 0.48, h * 0.1);
      ctx.fillStyle = css(red);
      ctx.beginPath();
      ctx.moveTo(x - w * 0.34, foot - h * 0.915);
      ctx.quadraticCurveTo(x, foot - h * 1.03, x + w * 0.34, foot - h * 0.915);
      ctx.fill();
      if (glow > 0.15) glowAt(ctx, x, foot - h * 0.87, h * 0.8, hex('#ffe3a0'), 0.75 * glow);
    }
  }
}
