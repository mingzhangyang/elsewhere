import { seededRandom } from '../lib/random';
import { crown, distantTrees } from './foliage';
import { at, heightOf, landLight } from './landLight';
import { type LandScene, landLayer, mist } from './landscape';
import { paintMeadow } from './meadow';
import {
  type Point,
  type Rgb,
  TAU,
  clamp01,
  css,
  deepen,
  glowAt,
  hex,
  lerp,
  mark,
  mix,
  noise1,
} from './paint';

/**
 * Open country below the ridge: blue downs, a hillside of small fields between hedgerows, a cottage
 * at the end of its lane and a near meadow under one broad tree. Turf, crops, leaves and flowers
 * follow the season, with snow on all of it in winter. A place keeps its country as the hours pass.
 */
export function paintCountryside(scene: LandScene, haze: Rgb, far: Rgb) {
  const { ctx, width, height, unit, horizonY, palette, view, day, seed, lightX, lightStrength } = scene;
  const ground = height - horizonY;
  const reach = Math.min(ground, 640 * unit);
  const land = landLight(scene, far);
  const { paints, winter, lit, shadeOf, snow, trees, accents, firs, plants } = land;
  const side = seededRandom(seed + 41)() < 0.5 ? -1 : 1;
  const brush = seededRandom(seed + 71);

  // Azimuth across the canvas, near enough for placing illustrative ground.
  const azAt = (x: number) => view.heading + (x / width - 0.5) * 2 * scene.halfWidth;
  const crest = (base: number, swing: number, channel: number, scale: number, tilt: number) => {
    const noise = noise1(seed + channel);
    const points: Point[] = [];
    for (let x = -24; x <= width + 24; x += 8) {
      const az = azAt(x);
      const roll = noise(az / scale) * 0.8 + noise(az / (scale * 0.31)) * 0.2;
      points.push({
        x,
        y: horizonY + reach * Math.max(0.015, base + swing * roll + tilt * side * (x / width - 0.5)),
      });
    }
    return points;
  };
  const downs = crest(0.02, 0.13, 11, 11, 0.04);
  const fieldHill = crest(0.08, 0.2, 23, 17, -0.13);
  const homeHill = crest(0.3, 0.2, 53, 19, 0.16);
  const meadow = crest(0.6, 0.16, 37, 22, -0.24).map((p) => ({
    x: p.x,
    y: p.y + (ground - reach) * 0.6,
  }));

  /** A loose line of trees along a crest: singles, pairs and small woods, some firs among them. */
  const hedgerow = (points: Point[], size: number, density: number, air: number, random: () => number) => {
    let run = 0;
    let fir = false;
    const stride = Math.max(1, Math.round((size * 0.62) / 8));
    for (let i = 0; i < points.length; i += stride) {
      if (run <= 0 && random() < density * stride) {
        run = 1 + Math.floor(random() * random() * 9);
        fir = random() < (winter ? 0.5 : 0.24);
      }
      if (run-- <= 0) continue;
      const p = points[i];
      const pick = random();
      const kind = fir ? 'fir' : pick < 0.16 ? 'tall' : 'round';
      const h = Math.min(
        size * (0.6 + random() * 0.65) * (kind === 'round' ? 1 : 1.35),
        p.y - horizonY - 2 * unit,
      );
      if (h < 3 * unit) continue;
      const x = p.x + (random() - 0.5) * size * 0.4;
      const y = p.y + (1 + random() * 3) * unit;
      ctx.fillStyle = css(shadeOf(lit(paints.near, air), 0.5), 0.3);
      ctx.beginPath();
      ctx.ellipse(x - lightX * h * 0.34, y, h * 0.5, h * 0.07, 0, 0, TAU);
      ctx.fill();
      const tones = kind === 'fir' ? firs : pick > 0.74 ? accents : trees;
      crown(ctx, x, y, h, kind, distantTrees(tones, far, air), plants, random);
    }
  };

  // The downs: half air already, with the lines of far hedges on them.
  mist(ctx, horizonY + 12 * unit, width, haze, 0.4, 34 * unit);
  landLayer(
    scene,
    downs,
    {
      crest: mix(far, lit(paints.turf), 0.24),
      body: mix(mix(far, lit(paints.turf), 0.42), haze, 0.2),
      light: mix(lit(paints.turf), haze, 0.35),
      shade: deepen(far, 0.14),
      depth: 14 * unit,
      lightAlpha: 0.5 * lightStrength,
      marks: 60,
    },
    brush,
  );
  hedgerow(downs, 11 * unit, 0.055, 0.66, seededRandom(seed + 81));

  // The hillside of fields.
  const fieldTop = heightOf(fieldHill);
  const homeTop = heightOf(homeHill);
  mist(ctx, Math.min(...fieldHill.map((p) => p.y)) + 8 * unit, width, haze, 0.34, 48 * unit);
  landLayer(
    scene,
    fieldHill,
    {
      crest: lit(paints.turf, 0.34),
      body: lit(paints.turf, 0.22),
      light: mix(lit(paints.turf), palette.landLight, 0.25),
      shade: shadeOf(lit(paints.turf, 0.2), 0.3),
      depth: 24 * unit,
      lightAlpha: 0.4 * lightStrength,
      marks: 60,
    },
    brush,
  );
  paintFields();
  hedgerow(fieldHill, 20 * unit, 0.05, 0.4, seededRandom(seed + 82));

  // The home hill, with its lane.
  mist(ctx, Math.min(...homeHill.map((p) => p.y)) + 8 * unit, width, haze, 0.26, 54 * unit);
  landLayer(
    scene,
    homeHill,
    {
      crest: mix(lit(paints.turf, 0.08), palette.landLight, 0.12),
      body: lit(paints.near, 0.06),
      light: mix(lit(paints.turf), palette.landLight, winter ? 0.12 : 0.4),
      shade: shadeOf(lit(paints.near), 0.36),
      depth: 30 * unit,
      lightAlpha: 0.62 * lightStrength,
      marks: 130,
    },
    brush,
  );
  const home = at(homeHill, width * (side < 0 ? 0.36 : 0.62));
  const homeHeight = Math.min(home.y - horizonY - 5 * unit, 42 * unit);
  const showHome = homeHeight > 16 * unit;
  const meadowTop = heightOf(meadow);
  if (showHome) paintLane();
  hedgerow(
    homeHill.filter((p) => Math.abs(p.x - home.x) > homeHeight * 2.3),
    34 * unit,
    0.034,
    0.14,
    seededRandom(seed + 83),
  );
  if (showHome) paintHome();

  if (ground > 70 * unit) paintMeadow(scene, haze, land, meadow, side);

  /** Small fields between hedges: strips across the hill, each sown or mown a little differently. */
  function paintFields() {
    const random = seededRandom(seed + 61);
    const rows = [0, 0.3, 0.62, 1.04];
    const wave = noise1(seed + 63);
    const yAt = (x: number, d: number) => {
      const top = fieldTop(x) + 1.5 * unit;
      const bottom = Math.max(top + 4 * unit, homeTop(x) + 12 * unit);
      return lerp(top, bottom, d === 0 ? 0 : d + (wave(x / (150 * unit) + d * 40) - 0.5) * 0.14);
    };
    const hedges: Point[][] = [];
    for (let r = 0; r < rows.length - 1; r++) {
      const depth = (rows[r] + rows[r + 1]) / 2;
      const slant = (random() - 0.5) * 60 * unit;
      let x = -40 * unit - random() * 90 * unit;
      while (x < width + 40 * unit) {
        const w = (90 + random() * 150) * unit * (0.7 + depth * 0.7);
        const colour = lit(paints.crops[Math.floor(random() * paints.crops.length)], 0.36 - depth * 0.26);
        const edge = (d: number, from: number, to: number) => {
          const shift = slant * (d - rows[r]);
          return Array.from({ length: 13 }, (_, i) => {
            const px = lerp(from, to, i / 12) + shift;
            return { x: px, y: yAt(px, d) };
          });
        };
        const upper = edge(rows[r], x, x + w),
          lower = edge(rows[r + 1], x, x + w);
        const field = () => {
          ctx.beginPath();
          for (const p of upper) ctx.lineTo(p.x, p.y);
          for (const p of [...lower].reverse()) ctx.lineTo(p.x, p.y);
          ctx.closePath();
        };
        ctx.fillStyle = css(colour, 0.82);
        field();
        ctx.fill();
        // Furrows and drills converge toward the crest; pasture is only touched in.
        if (random() < 0.55) {
          ctx.strokeStyle = css(shadeOf(colour, 0.3), 0.32);
          ctx.lineWidth = 0.9 * unit;
          ctx.beginPath();
          const drills = 7 + Math.floor(random() * 7);
          for (let k = 1; k < drills; k++) {
            const i = (k / drills) * 12;
            const a = upper[Math.floor(i)],
              b = lower[Math.floor(i)];
            const nudge = (i % 1) * (w / 12);
            ctx.moveTo(a.x + nudge, a.y + 1 * unit);
            ctx.lineTo(b.x + nudge * 1.1, b.y - 1 * unit);
          }
          ctx.stroke();
        } else {
          ctx.fillStyle = css(mix(colour, palette.landLight, 0.4), 0.3);
          ctx.beginPath();
          for (let k = 0; k < 9; k++) {
            const px = x + random() * w;
            const py = lerp(yAt(px, rows[r]), yAt(px, rows[r + 1]), 0.15 + random() * 0.7);
            mark(ctx, px, py, (14 + random() * 26) * unit, (1 + random()) * unit, 0, 0);
          }
          ctx.fill();
        }
        if (random() < 0.7) hedges.push([upper[12], lower[12]]);
        x += w;
      }
      if (r) {
        const line: Point[] = [];
        for (let px = -10; px <= width + 10; px += 12 * unit) line.push({ x: px, y: yAt(px, rows[r]) });
        hedges.push(line);
      }
    }
    // Hedges between them: a broken run of small dark dabs, lighter on top (snow-capped in winter).
    const hedge = distantTrees(trees, far, 0.34);
    for (const [colour, lift, alpha] of [
      [winter ? mix(hedge.dark, hedge.bark, 0.5) : hedge.dark, 0, 0.82],
      [snow ? mix(snow, far, 0.2) : hedge.mid, 1.5, 0.75],
    ] as [Rgb, number, number][]) {
      const dabs = seededRandom(seed + 65);
      ctx.fillStyle = css(colour, alpha);
      ctx.beginPath();
      for (const line of hedges)
        for (let i = 0; i < line.length - 1; i++) {
          const a = line[i],
            b = line[i + 1];
          const steps = Math.max(1, Math.round(Math.hypot(b.x - a.x, b.y - a.y) / (4.5 * unit)));
          for (let k = 0; k < steps; k++) {
            const t = (k + dabs()) / steps;
            const size = (1.6 + dabs() * 2) * unit;
            if (dabs() < 0.14) continue;
            const px = lerp(a.x, b.x, t),
              py = lerp(a.y, b.y, t) - (lift + 0.6) * unit;
            ctx.moveTo(px + size * 1.3, py);
            ctx.ellipse(px, py, size * (lift ? 0.9 : 1.3), size * (lift ? 0.5 : 0.95), 0, 0, TAU);
          }
        }
      ctx.fill();
    }
    if (winter || day < 0.4) return;
    // A few sheep, no more than touches of white.
    const flock = seededRandom(seed + 67);
    const cx = width * (0.2 + flock() * 0.6);
    const wool = mix(lit('#fbf7ec'), haze, 0.12);
    for (let i = 0; i < 6; i++) {
      const x = cx + (flock() - 0.5) * 120 * unit;
      const y = lerp(yAt(x, 0.62), yAt(x, 1.04), 0.12 + flock() * 0.4);
      const s = (2.4 + flock()) * unit;
      if (y > homeTop(x) - 3 * unit) continue;
      ctx.fillStyle = css(deepen(wool, 0.45), 0.9);
      ctx.beginPath();
      ctx.ellipse(x + s * 1.1 * (flock() < 0.5 ? -1 : 1), y - s * 0.4, s * 0.45, s * 0.4, 0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = css(wool);
      ctx.beginPath();
      ctx.ellipse(x, y - s * 0.5, s * 1.15, s * 0.75, 0, 0, TAU);
      ctx.fill();
    }
  }

  /** The lane from the cottage door, widening as it winds down behind the meadow. */
  function paintLane() {
    const random = seededRandom(seed + 45);
    const startX = home.x - side * homeHeight * 0.1,
      startY = home.y + 4 * unit;
    const endX = home.x - side * (90 + random() * 90) * unit;
    const endY = meadowTop(endX) + 14 * unit;
    if (endY - startY < 14 * unit) return;
    ribbon(startX, startY, endX, endY, 2.2 * unit, 17 * unit, -side * 70 * unit);
  }

  /** A ribbon of trodden ground between two points, bowed to one side then the other. */
  function ribbon(x0: number, y0: number, x1: number, y1: number, w0: number, w1: number, bow: number) {
    const wander = noise1(seed + 47);
    const course = Array.from({ length: 25 }, (_, i) => {
      const t = i / 24;
      return {
        x: lerp(x0, x1, t) + Math.sin(t * Math.PI * 1.7) * bow * (0.4 + 0.6 * t) * 0.7,
        y: lerp(y0, y1, t ** 1.25),
        w: lerp(w0, w1, t * t) * (0.9 + 0.2 * wander(t * 9)),
      };
    });
    const dirt = winter ? shadeOf(lit('#d5dfea'), 0.14) : lit('#e2cda4', 0.08);
    for (const [colour, grow, drop, alpha] of [
      [shadeOf(lit(paints.near), 0.4), 1.22, 1.2 * unit, 0.4],
      [dirt, 1, 0, 0.95],
    ] as [Rgb, number, number, number][]) {
      ctx.fillStyle = css(colour, alpha);
      ctx.beginPath();
      for (const p of course) ctx.lineTo(p.x - p.w * grow, p.y + drop);
      for (const p of [...course].reverse()) ctx.lineTo(p.x + p.w * grow, p.y + drop);
      ctx.closePath();
      ctx.fill();
    }
    // Cart ruts, and the grass that grows between them.
    ctx.strokeStyle = css(mix(dirt, lit(paints.near), 0.6), 0.55);
    ctx.lineCap = 'round';
    for (let i = 6; i < course.length - 1; i++) {
      if (wander(i * 1.3 + 50) < 0.35) continue;
      ctx.lineWidth = course[i].w * 0.24;
      ctx.beginPath();
      ctx.moveTo(course[i].x, course[i].y);
      ctx.lineTo(course[i + 1].x, course[i + 1].y);
      ctx.stroke();
    }
  }

  function paintHome() {
    const glow = clamp01(1.25 - day * 1.6);
    const x = home.x,
      y = home.y + 4 * unit;
    const garden = seededRandom(seed + 47);
    // Two trees behind the house and shrubs beside it.
    for (const [dx, size] of [
      [-1.02, 1.02],
      [1.1, 0.8],
    ]) {
      const h = Math.min(homeHeight * size * 1.1, y - horizonY - 3 * unit);
      crown(ctx, x + dx * homeHeight, y, h, 'round', distantTrees(trees, far, 0.08), plants, garden);
    }
    cottage(
      scene,
      x,
      y,
      homeHeight,
      {
        wall: mix(lit('#f8eeda'), palette.landMid, 0.18 * (1 - day)),
        roof: lit('#b9573d'),
        trim: mix(palette.landLight, palette.cloudLight, 0.5),
        snow,
      },
      glow,
    );
    for (const dx of [-0.86, 0.9, 1.5]) {
      const h = homeHeight * (0.26 + garden() * 0.14);
      crown(
        ctx,
        x + dx * homeHeight,
        y + 2 * unit,
        h,
        'round',
        garden() < 0.4 ? accents : trees,
        plants,
        garden,
      );
    }
    // A thread of chimney smoke once the lamps are lit.
    const cx = x + homeHeight * 0.36,
      cy = y - homeHeight * 1.06;
    const rise = Math.min(homeHeight * 0.9, cy - horizonY - 1 * unit);
    if (glow > 0.3 && rise > 6 * unit) {
      for (let i = 0; i < 9; i++) {
        const t = i / 8;
        glowAt(
          ctx,
          cx + Math.sin(t * 4.2) * 4 * unit * t - lightX * t * 8 * unit,
          cy - rise * t * 0.86,
          (3 + t * 6) * unit,
          palette.cloudLight,
          0.34 * (1 - t * 0.8),
        );
      }
    }
  }
}

interface HouseColours {
  wall: Rgb;
  roof: Rgb;
  trim: Rgb;
  snow: Rgb | null;
}

/**
 * A cottage seen side-on: a long wall under a pitched roof with a chimney. Its windows glow warm
 * once the light fades (`glow` 0 to 1).
 */
function cottage(scene: LandScene, x: number, y: number, h: number, c: HouseColours, glow: number) {
  const { ctx, lightX } = scene;
  const w = h * 1.4;
  const eave = y - h * 0.5;
  // The wall, lighter toward the light, shaded under the eave.
  const wall = ctx.createLinearGradient(x - w / 2, 0, x + w / 2, 0);
  wall.addColorStop(lightX > 0 ? 1 : 0, css(c.wall));
  wall.addColorStop(lightX > 0 ? 0 : 1, css(deepen(c.wall, 0.24)));
  ctx.fillStyle = wall;
  ctx.fillRect(x - w / 2, eave, w, y - eave + h * 0.03);
  ctx.fillStyle = css(deepen(c.wall, 0.4), 0.5);
  ctx.fillRect(x - w / 2, eave, w, h * 0.08);
  // Chimney, then the roof over it: a sagging ridge and courses of tile, or snow.
  ctx.fillStyle = css(deepen(c.roof, 0.28));
  ctx.fillRect(x + w * 0.18, y - h * 1.08, h * 0.14, h * 0.32);
  const roof = () => {
    ctx.beginPath();
    ctx.moveTo(x - w * 0.59, eave + h * 0.05);
    ctx.lineTo(x - w * 0.41, y - h);
    ctx.quadraticCurveTo(x, y - h * 0.975, x + w * 0.41, y - h);
    ctx.lineTo(x + w * 0.59, eave + h * 0.05);
    ctx.quadraticCurveTo(x, eave + h * 0.02, x - w * 0.59, eave + h * 0.05);
    ctx.closePath();
  };
  ctx.fillStyle = css(c.snow ?? c.roof);
  roof();
  ctx.fill();
  ctx.strokeStyle = css(deepen(c.snow ?? c.roof, 0.3), c.snow ? 0.2 : 0.4);
  ctx.lineWidth = h * 0.02;
  ctx.lineCap = 'round';
  ctx.beginPath();
  for (let i = 1; i < 5; i++) {
    const t = i / 5;
    const half = w * lerp(0.41, 0.58, t),
      cy = lerp(y - h, eave + h * 0.04, t);
    for (let k = -4 + (i % 2); k < 5; k += 2) {
      ctx.moveTo(x + (k / 5) * half - half * 0.11, cy);
      ctx.lineTo(x + (k / 5) * half + half * 0.11, cy);
    }
  }
  ctx.stroke();
  // Light along the ridge.
  ctx.strokeStyle = css(mix(c.snow ?? c.roof, c.trim, 0.6), 0.75);
  ctx.lineWidth = h * 0.05;
  ctx.beginPath();
  ctx.moveTo(x - w * 0.4, y - h * 0.985);
  ctx.quadraticCurveTo(x, y - h * 0.96, x + w * 0.4, y - h * 0.985);
  ctx.stroke();
  // Door and windows; the windows light up at dusk and spill onto the ground.
  ctx.fillStyle = css(deepen(mix(c.roof, hex('#3f6f78'), 0.75), 0.18));
  ctx.fillRect(x - h * 0.075, y - h * 0.32, h * 0.15, h * 0.34);
  const pane = mix(mix(c.wall, hex('#6f8fb4'), 0.65), hex('#ffdc8c'), glow);
  for (const side of [-0.32, 0.3]) {
    const wx = x + side * w,
      wy = y - h * 0.29;
    if (glow > 0.15) glowAt(ctx, wx, wy, h * 0.9, hex('#ffc56e'), 0.42 * glow);
    ctx.fillStyle = css(mix(c.wall, hex('#ffffff'), 0.35));
    ctx.fillRect(wx - h * 0.1, wy - h * 0.11, h * 0.2, h * 0.22);
    ctx.fillStyle = css(pane);
    ctx.fillRect(wx - h * 0.075, wy - h * 0.085, h * 0.15, h * 0.17);
    ctx.fillStyle = css(deepen(c.wall, 0.4), 0.7);
    ctx.fillRect(wx - h * 0.008, wy - h * 0.085, h * 0.016, h * 0.17);
    ctx.fillRect(wx - h * 0.075, wy - h * 0.008, h * 0.15, h * 0.016);
  }
  if (glow > 0.15) {
    ctx.save();
    ctx.translate(x, y + h * 0.06);
    ctx.scale(1, 0.22);
    glowAt(ctx, 0, 0, w * 0.9, hex('#ffc56e'), 0.32 * glow);
    ctx.restore();
  }
}
