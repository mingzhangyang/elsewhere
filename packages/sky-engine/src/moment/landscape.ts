import { seasonalColours, type LandscapeSeason } from './seasons';
import { paintCove } from './coast';
import { paintMountains } from './mountains';
import { paintCity } from './city';
import { paintCountryside } from './countryside';
import type { MomentSnapshot } from '../contracts';
import { seededRandom } from '../lib/random';
import { HORIZON_STEP, ISLAND_TOP, MAST_TOP, horizonAltitude, type HorizonVariant } from './scenery';
import {
  type Palette,
  type Point,
  type Rgb,
  clamp01,
  css,
  deepen,
  glowAt,
  hex,
  mark,
  mix,
  noise1,
} from './paint';
import {
  context2d,
  createScratchCanvas,
  imageSize,
  type RenderContext2D,
  type RenderImage,
} from './scratchCanvas';

/**
 * The land under the illustrated sky. Above the horizon line there is only the chosen horizon
 * variant, under 2° of altitude (scenery.ts). Everything taller (hills, trees, houses, people)
 * is painted on ground below the horizon line and clipped to it, so nothing the app reports as
 * visible is ever hidden. All of it is illustrative.
 */

type ToCanvas = (altitude: number, azimuth: number) => { x: number; y: number; front: boolean };

export interface LandScene {
  season: LandscapeSeason;
  ctx: RenderContext2D;
  width: number;
  height: number;
  unit: number;
  horizonY: number;
  palette: Palette;
  toCanvas: ToCanvas;
  view: MomentSnapshot['view'];
  sky: MomentSnapshot['sky'];
  /** 0 at night to 1 by day. */
  day: number;
  /** 1 in full night, 0 from dusk on. */
  night: number;
  seed: number;
  /** Which side the light comes from, −1 (left) to 1 (right). */
  lightX: number;
  /** How strongly the land is lit: full by day, moonlight at night, little under a dark sky. */
  lightStrength: number;
  /** Half the horizontal field of view, in degrees. */
  halfWidth: number;
  horizon: HorizonVariant;
  landscapeArt?: RenderImage | null;
}

/** Mist lying in a valley: a band of the horizon's colour that fades away above and below. */
export function mist(
  ctx: RenderContext2D,
  y: number,
  width: number,
  colour: Rgb,
  alpha: number,
  depth: number,
) {
  const g = ctx.createLinearGradient(0, y - depth, 0, y + depth);
  g.addColorStop(0, css(colour, 0));
  g.addColorStop(0.5, css(colour, alpha));
  g.addColorStop(1, css(colour, 0));
  ctx.fillStyle = g;
  ctx.fillRect(0, y - depth, width, depth * 2);
}

export interface LayerTone {
  crest: Rgb;
  body: Rgb;
  light: Rgb;
  shade: Rgb;
  /** Depth of the crest-to-body gradient and of the light along the slopes, in pixels. */
  depth: number;
  lightAlpha: number;
  /** Brush marks across the layer. */
  marks: number;
}

/**
 * One layer of land painted like gouache: the body, broad light on the slopes that face the light
 * and shade on those that turn away, loose brush marks that follow the ground, and a broken line
 * of light where a crest catches it.
 */
export function landLayer(scene: LandScene, points: Point[], tone: LayerTone, random: () => number) {
  const { ctx, width, height, unit, lightX } = scene;
  if (points.length < 2) return;
  const top = points.reduce((m, p) => Math.min(m, p.y), Infinity);
  if (top > height) return;
  const path = () => {
    ctx.beginPath();
    ctx.moveTo(points[0].x, height + 10);
    for (const p of points) ctx.lineTo(p.x, p.y);
    ctx.lineTo(points[points.length - 1].x, height + 10);
    ctx.closePath();
  };
  const g = ctx.createLinearGradient(0, top, 0, top + tone.depth * 2.4);
  g.addColorStop(0, css(tone.crest));
  g.addColorStop(1, css(tone.body));
  ctx.fillStyle = g;
  path();
  ctx.fill();
  ctx.save();
  path();
  ctx.clip();
  // Slopes: ground that falls away toward the light is lit, ground that falls the other way is
  // shaded. Each stretch of the crest gets its own strength, so the light swells and fades along it.
  // Glazes revisit each segment 24 times; precompute slope once per point rather than
  // dividing and looking up neighbors for each threshold pass.
  const slopes = points.map((_, i) => {
    const a = points[Math.max(0, i - 2)],
      b = points[Math.min(points.length - 1, i + 3)];
    return ((b.y - a.y) / Math.max(1, b.x - a.x)) * lightX;
  });
  const facing = (i: number) => clamp01((slopes[i] + 0.03) * 4.5);
  const away = (i: number) => clamp01((-slopes[i] - 0.03) * 4.5);
  for (const [pick, colour, alpha] of [
    [away, tone.shade, 0.5],
    [facing, tone.light, tone.lightAlpha],
  ] as [typeof facing, Rgb, number][])
    for (const [reach, share] of [
      [3.2, 0.3],
      [1.5, 0.4],
      [0.6, 0.45],
    ]) {
      const drop = tone.depth * reach;
      // Laid in four thin glazes: each covers the stretches at least that strongly turned.
      const LEVELS = 4;
      ctx.fillStyle = css(colour, (alpha * share) / LEVELS);
      for (let level = 1; level <= LEVELS; level++) {
        const threshold = (level - 0.5) / LEVELS;
        ctx.beginPath();
        for (let i = 0; i < points.length - 1; i++) {
          if (pick(i) < threshold) continue;
          let end = i;
          while (end < points.length - 2 && pick(end + 1) >= threshold) end++;
          // A glaze hugs the crest and swells toward the middle of its stretch, like a brush
          // pressed down and lifted.
          const length = end + 1 - i;
          ctx.moveTo(points[i].x, points[i].y);
          for (let k = i + 1; k <= end + 1; k++) ctx.lineTo(points[k].x, points[k].y);
          for (let k = end; k > i; k--) {
            const t = (k - i) / length;
            const swell = drop * Math.min(1, Math.sin(Math.PI * t) * 1.8);
            ctx.lineTo(points[k].x - lightX * swell * 0.5, points[k].y + swell);
          }
          ctx.closePath();
          i = end;
        }
        ctx.fill();
      }
    }
  // Brush marks following the ground: lighter and darker dabs of the same paint.
  const span = Math.min(height - top, tone.depth * 9);
  for (const [colour, alpha] of [
    [mix(tone.body, tone.light, 0.55), 0.16 + 0.2 * tone.lightAlpha],
    [deepen(tone.body, 0.35), 0.22],
  ] as [Rgb, number][]) {
    ctx.fillStyle = css(colour, alpha);
    ctx.beginPath();
    for (let i = 0; i < tone.marks / 2; i++) {
      const index = Math.floor(random() * (points.length - 1));
      const a = points[index],
        b = points[index + 1];
      const t = random();
      const slope = Math.atan2(b.y - a.y, Math.max(1, b.x - a.x));
      mark(
        ctx,
        a.x + random() * (b.x - a.x),
        a.y + (4 + t * t * span) * 1,
        (14 + random() * 50 + t * 40) * unit,
        (1.5 + random() * 3.5 + t * 3) * unit,
        slope * (1 - t) + (random() - 0.5) * 0.12,
        0,
      );
    }
    ctx.fill();
  }
  ctx.restore();
  // The crest catches the light in broken touches, not as an outline.
  ctx.strokeStyle = css(tone.light, Math.min(1, tone.lightAlpha * 1.2));
  ctx.lineWidth = 1.4 * unit;
  ctx.lineCap = 'round';
  ctx.beginPath();
  for (let i = 0; i < points.length - 1; i++)
    if (facing(i) > 0.25 && random() < 0.7 && points[i].x > -20 && points[i].x < width + 20) {
      ctx.moveTo(points[i].x, points[i].y + 0.6 * unit);
      ctx.lineTo(points[i + 1].x, points[i + 1].y + 0.6 * unit);
    }
  ctx.stroke();
}

/** Sea to the horizon: washes that mirror the sky, brushed swell, a path of light, a far boat. */
function paintSea(scene: LandScene, haze: Rgb) {
  const { ctx, width, height, horizonY, unit, palette, sky, view, toCanvas, night, day, seed } = scene;
  const deep = mix(palette.landNear, hex(seasonalColours[scene.season].sea), day * 0.85);
  const water = ctx.createLinearGradient(0, horizonY, 0, Math.max(height, horizonY + 10));
  water.addColorStop(0, css(mix(palette.horizon, palette.landFar, 0.4)));
  water.addColorStop(0.32, css(mix(palette.lower, deep, 0.55)));
  water.addColorStop(1, css(deep));
  ctx.fillStyle = water;
  ctx.fillRect(0, horizonY, width, height - horizonY + 10);
  // Low islands far out, already half haze.
  const isles = seededRandom(seed + 7);
  const n = noise1(seed + 8);
  for (let k = 0; k < 2; k++) {
    const centre = view.heading + (isles() - 0.5) * 2 * scene.halfWidth,
      span = 6 + isles() * 12,
      tall = 0.5 + isles() * 0.7;
    ctx.fillStyle = css(mix(palette.landFar, haze, 0.45 + 0.2 * k));
    ctx.beginPath();
    let started = false;
    for (let a = -span; a <= span; a += 0.5) {
      const shape = Math.max(0, 1 - (a / span) ** 2) * (0.55 + 0.45 * n((centre + a) / 2.5));
      const p = toCanvas(Math.min(ISLAND_TOP, tall * shape), centre + a);
      if (!p.front) continue;
      if (started) ctx.lineTo(p.x, p.y);
      else ctx.moveTo(p.x, horizonY + 1);
      ctx.lineTo(p.x, p.y);
      started = true;
    }
    const end = toCanvas(0, centre + span);
    if (end.front) ctx.lineTo(end.x, horizonY + 1);
    ctx.closePath();
    ctx.fill();
  }
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, horizonY, width, height - horizonY + 10);
  ctx.clip();
  mist(ctx, horizonY + 10 * unit, width, haze, 0.35, 26 * unit);
  // Broad, level washes first: the sea is never one flat colour.
  const washes = seededRandom(seed + 13);
  for (let i = 0; i < 16; i++) {
    const t = washes();
    ctx.fillStyle = css(washes() < 0.5 ? mix(deep, palette.lower, 0.45) : deepen(deep, 0.14), 0.12);
    ctx.beginPath();
    mark(
      ctx,
      washes() * width,
      horizonY + (0.06 + 0.94 * t) * (height - horizonY),
      width * (0.4 + washes() * 0.6),
      (4 + 20 * t) * unit,
    );
    ctx.fill();
  }
  // Swell: tapered strokes, fine and close far out, broad and loose near the viewer.
  const waves = seededRandom(seed + 3);
  const room = height - horizonY;
  for (const [colour, alpha, count] of [
    [deepen(deep, 0.22), 0.17, 90],
    [mix(palette.lower, palette.cloudLight, 0.5), 0.2, 120],
  ] as [Rgb, number, number][]) {
    ctx.fillStyle = css(colour, alpha);
    ctx.beginPath();
    for (let i = 0; i < count; i++) {
      const t = waves();
      const y = horizonY + 3 * unit + t * t * room;
      mark(
        ctx,
        waves() * width,
        y,
        (17 + t * 82) * unit * (0.5 + waves()),
        (0.7 + t * 2.8) * unit,
        0,
        -(1 + t * 3) * unit,
      );
    }
    ctx.fill();
  }
  // The path of light under the Moon or a low Sun: broken strokes that widen toward the viewer.
  const source =
    sky.moon.visible && night > 0.05
      ? sky.moon
      : sky.sun.visible
        ? sky.sun
        : sky.moon.visible
          ? sky.moon
          : null;
  if (source) {
    const s = toCanvas(source.altitude, source.azimuth);
    if (s.front && s.x > -100 && s.x < width + 100) {
      const moonlit = source === sky.moon;
      const brightness = moonlit ? (0.3 + 0.6 * sky.moon.illumination) * (1 - day * 0.7) : 0.9;
      const colour = moonlit ? hex('#f4f0d8') : mix(palette.glow, hex('#fff6d8'), 0.5);
      const glitter = seededRandom(seed + 5);
      ctx.save();
      ctx.translate(s.x, horizonY);
      ctx.scale(1, 2.2);
      glowAt(ctx, 0, room * 0.1, room * 0.5, colour, 0.16 * brightness);
      ctx.restore();
      for (let y = horizonY + 2 * unit, i = 0; y < height; y += (3.5 + i * 0.5) * unit, i++) {
        const t = (y - horizonY) / room;
        const spread = (10 + t * 150) * unit * (moonlit ? 0.8 : 1);
        ctx.fillStyle = css(colour, brightness * (0.85 - 0.45 * t));
        ctx.beginPath();
        for (let k = 0; k < 3; k++) {
          const off = (glitter() - 0.5) * 2;
          mark(
            ctx,
            s.x + off * Math.abs(off) * spread,
            y,
            (10 + glitter() * 30 + t * 90) * unit * (1 - Math.abs(off) * 0.6),
            (0.9 + t * 3.2) * unit,
            0,
            0,
          );
        }
        ctx.fill();
      }
    }
  }
  ctx.restore();
  // A small sailing boat far out, with a lantern at night.
  const boatAz = view.heading + (seededRandom(seed + 9)() - 0.5) * view.fov * 0.8;
  const b = toCanvas(0, boatAz),
    mast = toCanvas(MAST_TOP, boatAz);
  if (b.front && b.x > 40 && b.x < width - 40) {
    const s = Math.max(4, b.y - mast.y);
    ctx.fillStyle = css(deepen(palette.landNear, 0.3));
    ctx.beginPath();
    ctx.moveTo(b.x - s * 0.7, b.y - s * 0.1);
    ctx.lineTo(b.x + s * 0.7, b.y - s * 0.1);
    ctx.lineTo(b.x + s * 0.5, b.y + s * 0.06);
    ctx.lineTo(b.x - s * 0.5, b.y + s * 0.06);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = css(mix(hex('#d8704a'), deepen(palette.landFar, 0.2), 0.15 + 0.6 * (1 - day)));
    ctx.beginPath();
    ctx.moveTo(b.x - s * 0.05, b.y - s * 0.14);
    ctx.lineTo(b.x - s * 0.05, b.y - s);
    ctx.quadraticCurveTo(b.x + s * 0.4, b.y - s * 0.55, b.x + s * 0.48, b.y - s * 0.18);
    ctx.closePath();
    ctx.fill();
    if (night > 0.3) glowAt(ctx, b.x + s * 0.5, b.y - s * 0.25, s * 0.9, hex('#ffcf7a'), 0.8 * night);
  }
}

export function paintLandscape(scene: LandScene) {
  const { ctx, width, height, unit, horizonY, toCanvas, view, seed, horizon } = scene;
  if (horizonY > height + 40 * unit) return;
  const { lightStrength, palette } = scene;
  const left = view.heading - 100,
    right = view.heading + 100;
  const edge = (altitude: (az: number) => number, step: number) => {
    const points: Point[] = [];
    for (let az = left; az <= right; az += step) {
      const p = toCanvas(altitude(az), az);
      if (p.front) points.push(p);
    }
    return points;
  };
  const haze = mix(palette.horizon, palette.glow, 0.25);
  const twilight = 1 - clamp01(Math.abs(scene.sky.sunAltitude) / 12);
  const far = mix(palette.landFar, palette.horizon, 0.32 + 0.28 * twilight);
  const brush = seededRandom(seed + 71);
  const light = mix(palette.landLight, palette.glow, 0.15);

  // The horizon variant itself: the only scenery above the horizon line, under 2°.
  if (horizon === 'sea') paintSea(scene, haze);
  else if (horizon === 'ridge') {
    const farEdge = edge((az) => horizonAltitude(horizon, az), HORIZON_STEP[horizon] / 5);
    landLayer(
      scene,
      farEdge,
      {
        crest: mix(far, palette.horizon, 0.12),
        body: mix(far, haze, 0.35),
        light: mix(light, haze, 0.4),
        shade: deepen(far, 0.25),
        depth: 12 * unit,
        lightAlpha: 0.4 * lightStrength,
        marks: 30,
      },
      brush,
    );
  }

  // Everything else stands on ground below the horizon line.
  const ground = height - horizonY;
  if (ground <= 1) return;
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, horizonY + 1, width, ground + 10);
  ctx.clip();
  if (horizon === 'city') {
    paintCity(scene, haze);
    ctx.restore();
    return;
  }
  if (horizon === 'mountains') {
    const art = scene.landscapeArt;
    if (art) {
      const { width: artWidth, height: artHeight } = imageSize(art);
      const scale = Math.max(width / artWidth, ground / artHeight);
      const w = artWidth * scale;
      const fullHeight = artHeight * scale;
      // Keep the valley floor in shallow postcard strips. Cap the compression for high sky views.
      const h = horizon === 'mountains' ? Math.max(ground, fullHeight * 0.52) : fullHeight;
      const x = (width - w) / 2;
      // The artwork is laid on its own sheet, so the sky's light can be washed over it alone.
      const sheet = createScratchCanvas(width, Math.ceil(h));
      const art2d = sheet && context2d(sheet);
      const into = art2d ?? ctx;
      const y = art2d ? 0 : horizonY + 1;
      if (horizon === 'mountains') {
        // The valley renders have a small gap at the bottom. Extend an opaque foreground row
        // behind it, preserving each season's rock/snow colours and the transparent skyline.
        const row = Math.floor(artHeight * 0.94);
        const top = (row / artHeight) * h;
        into.drawImage(art, 0, row, artWidth, 1, x, y + top, w, h - top);
      }
      into.drawImage(art, x, y, w, h);
      if (art2d) {
        // One light for painted sky and pictured land: the horizon's colour, stronger with distance
        // and in twilight, as the air between softens the far skyline.
        const air = mix(palette.horizon, palette.glow, 0.35 * twilight);
        const wash = art2d.createLinearGradient(0, 0, 0, h);
        wash.addColorStop(0, css(air, 0.3 + 0.3 * twilight));
        wash.addColorStop(0.75, css(air, 0.06));
        art2d.globalCompositeOperation = 'source-atop';
        art2d.fillStyle = wash;
        art2d.fillRect(0, 0, width, h);
        ctx.drawImage(sheet, 0, horizonY + 1);
      }
    } else paintMountains(scene, haze, far);
    ctx.restore();
    return;
  }
  if (horizon === 'sea') {
    paintCove(scene);
    ctx.restore();
    return;
  }
  paintCountryside(scene, haze, far);
  ctx.restore();
}
