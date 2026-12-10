import type { IllustrationPattern, MomentSnapshot } from '../contracts';
import type { Star } from '../types';
import type { StarCatalog } from '../domain/stars';
import { planetVisibilityFactors, starVisibilityFactors } from '../domain/starVisibility';
import { seededRandom } from '../lib/random';
import { type Rgb, TAU, clamp01, css, glowAt, hex, mix } from './paint';
import { label, paintMoon, paintPatternLines, type IllustrationText, type ToCanvas } from './illustration';
import { landscapeSeason } from './seasons';
import type { RenderContext2D } from './scratchCanvas';

/**
 * The nocturne: a second illustrated style for twilight and night. A deep cobalt sky fading to teal
 * at the horizon, with the calculated stars, planets and Moon as the subject, over a small, distant
 * town on the far side of a wide square: turquoise plaster houses with amber windows, wall lamps
 * whose yellow pools light the plaster, one clock tower, a row of trees and quay lamps whose light
 * lies in broken reflections on the square when the weather is wet.
 *
 * What stays calculated: every star, planet, the Sun and the Moon sit where the projection puts
 * them, and which of them appear follows the visibility model, so twilight, cloud and light
 * pollution show fewer. What is illustrative: the town, its trees and lamps, sizes and colours.
 * Rooftops stay under 2° of altitude. The thin tree crowns and the tower's spire may cross the sky,
 * so every calculated object is stamped again over them at the end: nothing reported visible is
 * hidden. Cloud is painted as soft, dim masses in proportion to the cover (their shapes and places
 * are illustrative); fainter stars behind them are not drawn, while the Sun, Moon, planets and
 * first-magnitude stars stay over them, as in the watercolour. Nothing is invented in the sky: no
 * Milky Way, meteors or falling rain or snow; the sky's texture stays in its own blues and never
 * makes a star-like point. Rain shows only as a wet, reflecting square, snow as a pale one.
 */

export interface NocturneDetails {
  /** Undefined uses the built-in patterns; an empty array paints no pattern. */
  patterns?: readonly IllustrationPattern[];
  /** The catalog whose built-in patterns are drawn when `patterns` is undefined. */
  catalog?: StarCatalog;
}

/** Turquoise and cobalt, with amber lamplight as the only warm colour. */
export interface NocturnePalette {
  zenith: Rgb;
  upper: Rgb;
  lower: Rgb;
  horizon: Rgb;
  wall: Rgb;
  wallDark: Rgb;
  ground: Rgb;
  groundNear: Rgb;
  ink: Rgb;
  lamp: Rgb;
  lampCore: Rgb;
  window: Rgb;
  windowDeep: Rgb;
}

/** The palette for a Sun altitude: brightest at the blue hour (−5°), deepest from −12°. */
export function nocturnePalette(sunAltitude: number): NocturnePalette {
  const blueHour = clamp01((sunAltitude + 12) / 7);
  const at = (night: string, dusk: string) => mix(hex(night), hex(dusk), blueHour);
  return {
    zenith: at('#071c4f', '#0f3c86'),
    upper: at('#0d3577', '#1a62ad'),
    lower: at('#15559a', '#2a86b4'),
    horizon: at('#1f6e9c', '#47a3b8'),
    wall: at('#1b7891', '#2a9db3'),
    wallDark: at('#10506a', '#1a7189'),
    ground: at('#1c3c63', '#2a5a7c'),
    groundNear: at('#132a4a', '#1e4566'),
    ink: hex('#081427'),
    lamp: hex('#ffcf5a'),
    lampCore: hex('#fff3c4'),
    window: hex('#ffa236'),
    windowDeep: hex('#b8441a'),
  };
}

const LEAVES: Record<'spring' | 'summer' | 'autumn', Rgb[]> = {
  autumn: [hex('#e09a2c'), hex('#f2bf45'), hex('#c7651d'), hex('#b8842c')],
  summer: [hex('#2f6f5a'), hex('#3d8268'), hex('#285e52'), hex('#4a8c6a')],
  spring: [hex('#5c9a6a'), hex('#77ad72'), hex('#e8b9c8'), hex('#f3d3dc')],
};
const STAR_TINTS = [hex('#dbe8ff'), hex('#fff9e8'), hex('#ffe6b0'), hex('#ffc89c')];
const starTint = (ci: number | null | undefined): Rgb =>
  STAR_TINTS[ci == null || ci < 0.05 ? 0 : ci < 0.6 ? 1 : ci < 1.1 ? 2 : 3];
const WHITE = hex('#ffffff');

/** Smooth value noise in [0, 1). */
function valueNoise(seed: number) {
  const h = (x: number, y: number) => {
    const s = Math.sin(x * 127.1 + y * 311.7 + seed * 17.3) * 43758.5453;
    return s - Math.floor(s);
  };
  return (x: number, y: number) => {
    const xi = Math.floor(x),
      yi = Math.floor(y);
    const xf = x - xi,
      yf = y - yi;
    const u = xf * xf * (3 - 2 * xf),
      v = yf * yf * (3 - 2 * yf);
    const top = h(xi, yi) + (h(xi + 1, yi) - h(xi, yi)) * u;
    const bottom = h(xi, yi + 1) + (h(xi + 1, yi + 1) - h(xi, yi + 1)) * u;
    return top + (bottom - top) * v;
  };
}

/** Shift a colour's lightness and hue a little: the divisionist jitter. */
function jitter(c: Rgb, random: () => number, amount: number): Rgb {
  const l = (random() - 0.5) * 2 * amount;
  const g = (random() - 0.5) * amount * 0.9;
  return [c[0] + l * 0.8 - g * 0.6, c[1] + l + g, c[2] + l * 1.1 + g * 0.3].map((v) =>
    Math.max(0, Math.min(255, Math.round(v))),
  ) as Rgb;
}

function dab(
  ctx: RenderContext2D,
  x: number,
  y: number,
  length: number,
  width: number,
  angle: number,
  colour: Rgb,
  alpha: number,
) {
  ctx.strokeStyle = css(colour, alpha);
  ctx.lineWidth = width;
  const dx = Math.cos(angle) * length * 0.5,
    dy = Math.sin(angle) * length * 0.5;
  ctx.beginPath();
  ctx.moveTo(x - dx, y - dy);
  ctx.lineTo(x + dx, y + dy);
  ctx.stroke();
}

/** A branching tree; returns its twig tips for foliage. */
function branch(
  ctx: RenderContext2D,
  x: number,
  y: number,
  length: number,
  angle: number,
  width: number,
  depth: number,
  random: () => number,
  tips: { x: number; y: number }[],
  ink: Rgb,
) {
  const x2 = x + Math.cos(angle) * length,
    y2 = y + Math.sin(angle) * length;
  ctx.strokeStyle = css(ink);
  ctx.lineCap = 'round';
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.quadraticCurveTo(
    (x + x2) / 2 + (random() - 0.5) * length * 0.18,
    (y + y2) / 2 + (random() - 0.5) * length * 0.08,
    x2,
    y2,
  );
  ctx.stroke();
  if (depth === 0 || width < 0.7) {
    tips.push({ x: x2, y: y2 });
    return;
  }
  const n = depth > 4 ? 2 : 2 + (random() < 0.5 ? 1 : 0);
  for (let i = 0; i < n; i++) {
    const spread = (random() - 0.5) * 1.1 + (i - (n - 1) / 2) * 0.5;
    branch(
      ctx,
      x2,
      y2,
      length * (0.62 + random() * 0.2),
      angle + spread * 0.75,
      width * 0.64,
      depth - 1,
      random,
      tips,
      ink,
    );
  }
}

/** Rooftops (not the tower's spire or tree crowns) stay below this altitude, in degrees. */
export const NOCTURNE_ROOF_TOP = 1.95;

export function drawNocturne(
  ctx: RenderContext2D,
  width: number,
  height: number,
  snapshot: MomentSnapshot,
  toCanvas: ToCanvas,
  text: IllustrationText,
  font: string,
  details: NocturneDetails = {},
) {
  const { sky, weather, layers, view } = snapshot;
  const unit = height / 1000;
  const P = nocturnePalette(sky.sunAltitude);
  const night = clamp01((-sky.sunAltitude - 6) / 8);
  const cover = clamp01(weather.cloudCover / 100);
  const urban = snapshot.skyBrightness === 'city' ? 1 : snapshot.skyBrightness === 'suburban' ? 0.75 : 0.5;
  const seed =
    (Math.floor(snapshot.instant.getTime() / 3600000) * 31 +
      Math.round(snapshot.location.latitude * 10) * 7 +
      Math.round(snapshot.location.longitude * 10)) >>>
    0;
  // A place keeps its town as the sky moves.
  const placeSeed =
    (Math.imul(Math.round(snapshot.location.latitude * 100), 73856093) ^
      Math.imul(Math.round(snapshot.location.longitude * 100), 19349663)) >>>
    0;
  const random = seededRandom(seed + 5);
  const town = seededRandom(placeSeed + 17);
  // Window lighting must never advance the town geometry stream.
  const windowLight = seededRandom(placeSeed + 41);
  const inView = (p: { x: number; y: number; front: boolean }, margin = 40) =>
    p.front && p.x > -margin && p.x < width + margin && p.y > -margin && p.y < height + margin;
  const horizon = toCanvas(0, view.heading);
  const oneDegree = toCanvas(1, view.heading);
  // At the poles the projection's non-front sentinel is at the canvas center, not the horizon.
  // Use a distant finite horizon on the correct side of the frame for the sky gradient.
  const horizonY = horizon.front ? horizon.y : height * (view.altitude > 0 ? 1000 : -1000);
  const degPx = horizon.front && oneDegree.front ? Math.max(0.5, horizonY - oneDegree.y) : 0.5;
  const baseY = horizonY + 0.9 * degPx;
  const sceneryShown = horizon.front && horizonY < height + 10 * unit && baseY > -10 * unit;
  const season = landscapeSeason(snapshot);
  const precipitating = weather.precipitation > 0.05;
  const snowy = precipitating && weather.temperature <= 0.5;
  const wet = precipitating && !snowy;

  // Looking entirely below the town, there is no sky or skyline to paint.
  if (!sceneryShown && horizonY < 0) {
    ctx.fillStyle = css(snowy ? hex('#7f97ad') : wet ? mix(P.groundNear, P.lower, 0.5) : P.groundNear);
    ctx.fillRect(0, 0, width, height);
    return;
  }

  // 1. The sky: cobalt at the zenith to teal at the horizon.
  const highest = Math.min(89, view.altitude + view.fov);
  const top = toCanvas(highest, view.heading).y;
  const span = horizonY - top || 1;
  const skyAt = (y: number): Rgb => {
    const t = clamp01((y - top) / span);
    return t < 0.45
      ? mix(P.zenith, P.upper, t / 0.45)
      : t < 0.8
        ? mix(P.upper, P.lower, (t - 0.45) / 0.35)
        : mix(P.lower, P.horizon, (t - 0.8) / 0.2);
  };
  const gradient = ctx.createLinearGradient(0, top, 0, horizonY);
  for (const t of [0, 0.45, 0.8, 1]) gradient.addColorStop(t, css(skyAt(top + t * span)));
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, width, height);
  const skyBottom = Math.max(0, Math.min(height, horizonY + 6 * unit));
  // The town's light, low over the roofs: the only warm note in the sky.
  const glowTop = horizonY - 260 * unit;
  const townGlow = ctx.createLinearGradient(0, glowTop, 0, horizonY);
  townGlow.addColorStop(0, 'rgba(120,200,190,0)');
  townGlow.addColorStop(1, css(mix(P.horizon, hex('#c9b46a'), 0.55), 0.3 + 0.2 * urban));
  ctx.fillStyle = townGlow;
  ctx.fillRect(0, glowTop, width, 262 * unit);
  // Cloud: a light veil, and soft masses where an illustrative field falls under the cover.
  const field = valueNoise(seed + 29);
  const cloudAt = (x: number, y: number) => {
    if (cover < 0.05 || y > skyBottom) return 0;
    const n = field(x / (260 * unit), y / (170 * unit)) * 0.7 + field(x / (90 * unit), y / (70 * unit)) * 0.3;
    return clamp01((cover * 1.08 - n) * 4);
  };
  if (cover > 0.05) {
    ctx.fillStyle = css(mix(P.upper, hex('#3b5370'), 0.5), cover * 0.2);
    ctx.fillRect(0, 0, width, skyBottom);
    const body = mix(mix(P.upper, hex('#46566e'), 0.55), P.horizon, 0.15);
    const step = 36 * unit;
    for (let y = 0; y < skyBottom; y += step)
      for (let x = 0; x < width + step; x += step) {
        const c = cloudAt(x, y);
        if (c > 0.05) glowAt(ctx, x, y, step * 1.9, body, 0.42 * c);
      }
  }
  const moonAt = sky.moon.visible ? toCanvas(sky.moon.altitude, sky.moon.azimuth) : null;
  const moon = moonAt && inView(moonAt, 120) ? moonAt : null;
  if (moon) glowAt(ctx, moon.x, moon.y, 420 * unit, hex('#cfe8e0'), 0.32 * sky.moon.illumination);
  // A fine grain in the sky's own blues, never star-like.
  const grain = seededRandom(seed + 61);
  const grains = Math.round(0.008 * (width / unit) * (skyBottom / unit));
  ctx.lineCap = 'round';
  for (let i = 0; i < grains; i++) {
    const x = grain() * width,
      y = grain() * skyBottom;
    const base = skyAt(y);
    const colour = grain() < 0.12 ? mix(base, hex('#5fc4c4'), 0.25) : jitter(base, grain, 14);
    dab(
      ctx,
      x,
      y,
      (0.5 + grain() * 2) * unit,
      (1.6 + grain() * 1.4) * unit,
      grain() * Math.PI,
      colour,
      0.22 + grain() * 0.2,
    );
  }

  // 2. The calculated objects, through the visibility model. Painted now, and stamped again last.
  type Mark = { x: number; y: number; magnitude: number; tint: Rgb; alpha: number; altitude: number };
  const marks: Mark[] = [];
  const named: { name: string; x: number; y: number; top?: number }[] = [];
  if (layers.stars) {
    const stars: Star[] = sky.stars.filter((s) => s.altitude > 0 && s.magnitude < 5.2).slice(0, 900);
    for (const star of stars) {
      const p = toCanvas(star.altitude, star.azimuth);
      if (!inView(p)) continue;
      const clouded = star.magnitude < 1.6 ? 0 : cloudAt(p.x, p.y);
      const share =
        starVisibilityFactors(star, sky, weather, snapshot.skyBrightness).combined * (1 - clouded);
      if (share < 0.06) continue;
      marks.push({
        x: p.x,
        y: p.y,
        magnitude: star.magnitude,
        tint: starTint(star.colorIndex),
        alpha: Math.min(1, 0.3 + share * 0.7),
        altitude: star.altitude,
      });
      if (layers.labels && star.magnitude < 1.3 && star.name) {
        const r = Math.max(1.4, (4.9 - star.magnitude) * 0.95) * unit;
        named.push({
          name: text.object({ ...star, kind: 'star' }),
          x: p.x,
          y: p.y + r * 6,
          top: p.y - r * 6,
        });
      }
    }
  }
  for (const planet of sky.planets) {
    if (!planet.visible) continue;
    const share = planetVisibilityFactors(planet, sky, weather, snapshot.skyBrightness).combined;
    if (share < 0.15) continue;
    const p = toCanvas(planet.altitude, planet.azimuth);
    if (!inView(p)) continue;
    marks.push({
      x: p.x,
      y: p.y,
      magnitude: Math.min(planet.magnitude, 0) - 0.6,
      tint: hex('#fff1cf'),
      alpha: Math.min(1, 0.4 + share * 0.6),
      altitude: planet.altitude,
    });
    if (layers.labels)
      named.push({
        name: text.object({ ...planet, kind: 'planet' }),
        x: p.x,
        y: p.y + 16 * unit,
        top: p.y - 16 * unit,
      });
  }
  const sunAt = sky.sun.visible ? toCanvas(sky.sun.altitude, sky.sun.azimuth) : null;
  const sun = sunAt && inView(sunAt, 120) ? sunAt : null;
  if (layers.labels && moon)
    named.push({
      name: text.object({ ...sky.moon, id: 'moon', name: 'Moon', kind: 'moon' }),
      x: moon.x,
      y: moon.y + 56 * unit,
      top: moon.y - 56 * unit,
    });
  if (layers.labels && sun)
    named.push({
      name: text.object({ ...sky.sun, id: 'sun', name: 'Sun', kind: 'sun' }),
      x: sun.x,
      y: sun.y + 50 * unit,
      top: sun.y - 50 * unit,
    });
  /** Paints the marks on one side of the roof limit: below it before the town, above it last. */
  const stamp = (above: boolean) => {
    const side = (altitude: number) => altitude >= NOCTURNE_ROOF_TOP === above;
    ctx.lineCap = 'round';
    for (const m of marks) {
      if (above && m.altitude < NOCTURNE_ROOF_TOP) continue;
      const r = Math.max(1.4, (4.9 - m.magnitude) * 0.95) * unit;
      if (!above) glowAt(ctx, m.x, m.y, r * 7, m.tint, 0.22 * m.alpha);
      if (m.magnitude < 1.4)
        for (const [angle, length] of [
          [0, 6],
          [Math.PI / 2, 7.5],
          [Math.PI / 4, 3],
          [-Math.PI / 4, 3],
        ])
          dab(ctx, m.x, m.y, r * length, r * 0.45, angle + 0.1, mix(m.tint, WHITE, 0.4), 0.75 * m.alpha);
      ctx.fillStyle = css(mix(m.tint, WHITE, 0.5), Math.min(1, 0.55 + m.alpha * 0.5));
      ctx.beginPath();
      ctx.ellipse(m.x, m.y, r, r * 0.85, 0.4, 0, TAU);
      ctx.fill();
    }
    if (sun && side(sky.sun.altitude)) {
      glowAt(ctx, sun.x, sun.y, 180 * unit, hex('#ffe9b0'), 0.5);
      ctx.fillStyle = '#fff1c4';
      ctx.beginPath();
      ctx.arc(sun.x, sun.y, 30 * unit, 0, TAU);
      ctx.fill();
    }
    // The Moon is painted once, with its halo: over the town when it stands above the roofs.
    if (moon && side(sky.moon.altitude))
      paintMoon(ctx, moon.x, moon.y, 40 * unit, sky.moon.illumination, sky.moon.brightLimbAngle, 0);
  };
  stamp(false);

  // 3. Line patterns, as in the watercolour.
  named.push(...paintPatternLines(ctx, snapshot, toCanvas, inView, unit, text, details));

  // 4. The far side of a wide square: small turquoise houses, roofs under 2°, one clock tower.
  const lights: { x: number; s: number }[] = [];
  const towerX = width * (0.22 + town() * 0.56);
  if (sceneryShown) {
    const haze = (c: Rgb, t: number) => mix(c, P.horizon, t);
    const roofCap = snowy ? hex('#dfe9f2') : null;
    let x0 = -10 * unit;
    while (x0 < width + 10 * unit) {
      const bw = (50 + town() * 70) * unit;
      const roof = horizonY - (0.35 + town() * 0.4) * degPx;
      const wallC = haze(mix(P.wall, P.wallDark, town() * 0.5), 0.1);
      ctx.fillStyle = css(wallC);
      ctx.fillRect(x0, roof, bw + 1, baseY - roof);
      // a mansard roof, never above the roof limit
      const capTop = Math.max(horizonY - NOCTURNE_ROOF_TOP * degPx, roof - 0.3 * degPx);
      ctx.fillStyle = css(roofCap ? mix(roofCap, P.wallDark, 0.25) : haze(mix(P.wallDark, P.ink, 0.45), 0.2));
      ctx.beginPath();
      ctx.moveTo(x0, roof + 2 * unit);
      ctx.lineTo(x0 + 6 * unit, capTop);
      ctx.lineTo(x0 + bw - 6 * unit, capTop);
      ctx.lineTo(x0 + bw, roof + 2 * unit);
      ctx.fill();
      // windows: a dark frame, then a warm pane deepening to red-brown at its edges
      const cols = Math.max(2, Math.floor(bw / (17 * unit)));
      const rows = Math.max(1, Math.floor((baseY - roof - 14 * unit) / (15 * unit)));
      for (let f = 0; f < rows; f++)
        for (let c = 0; c < cols; c++) {
          const wx = x0 + ((c + 0.5) / cols) * bw - 3 * unit;
          const wy = roof + 8 * unit + f * 15 * unit;
          if (wy + 8 * unit > baseY - 2 * unit) continue;
          const lit = windowLight() < 0.15 + 0.35 * night;
          // Consume a fixed pair of draws even for an unlit pane.
          const brightPane = windowLight() < 0.3;
          ctx.fillStyle = css(mix(P.ink, P.wallDark, 0.3), 0.9);
          ctx.fillRect(wx - 1 * unit, wy - 1 * unit, 8 * unit, 11 * unit);
          if (lit) {
            glowAt(ctx, wx + 3 * unit, wy + 5 * unit, 14 * unit, P.window, 0.3);
            ctx.fillStyle = css(P.windowDeep);
            ctx.fillRect(wx, wy, 6 * unit, 9 * unit);
            ctx.fillStyle = css(brightPane ? mix(P.window, P.lampCore, 0.5) : P.window);
            ctx.fillRect(wx + 1 * unit, wy + 1.5 * unit, 4 * unit, 6.5 * unit);
            lights.push({ x: wx + 3 * unit, s: 0.25 });
          } else {
            ctx.fillStyle = css(mix(P.wallDark, P.ink, 0.4));
            ctx.fillRect(wx, wy, 6 * unit, 9 * unit);
          }
        }
      // plaster mottling, a wall lamp whose yellow pool lights the turquoise, a lit doorway
      ctx.save();
      ctx.beginPath();
      ctx.rect(x0, roof, bw, baseY - roof);
      ctx.clip();
      for (let i = 0; i < bw / unit; i++)
        dab(
          ctx,
          x0 + random() * bw,
          roof + random() * (baseY - roof),
          (2 + random() * 4) * unit,
          1.6 * unit,
          random() - 0.5,
          jitter(wallC, random, 22),
          0.25,
        );
      if (town() < 0.55) {
        const lx = x0 + bw * (0.2 + town() * 0.6),
          ly = roof + (baseY - roof) * 0.45;
        glowAt(ctx, lx, ly + 3 * unit, 46 * unit, hex('#e8d24a'), 0.55 * (0.4 + 0.6 * night));
        glowAt(ctx, lx, ly, 18 * unit, P.lamp, 0.8);
        glowAt(ctx, lx, ly, 5 * unit, P.lampCore, 1);
        lights.push({ x: lx, s: 0.7 });
      }
      if (town() < 0.6) {
        const dx = x0 + bw * (0.25 + town() * 0.5);
        glowAt(ctx, dx, baseY - 6 * unit, 22 * unit, P.window, 0.35);
        ctx.fillStyle = css(P.windowDeep);
        ctx.fillRect(dx - 4 * unit, baseY - 14 * unit, 8 * unit, 14 * unit);
        ctx.fillStyle = css(P.window);
        ctx.fillRect(dx - 2.5 * unit, baseY - 12 * unit, 5 * unit, 11 * unit);
        lights.push({ x: dx, s: 0.6 });
      }
      ctx.restore();
      x0 += bw;
    }

    // The clock tower: its body to the roof limit, a thin spire above (stamped over at the end).
    const tw = 1.7 * degPx;
    const bodyTop = horizonY - NOCTURNE_ROOF_TOP * degPx;
    const tip = horizonY - 3.6 * degPx;
    ctx.fillStyle = css(haze(mix(P.wall, hex('#9fd0c8'), 0.15), 0.08));
    ctx.fillRect(towerX - tw / 2, bodyTop, tw, baseY - bodyTop);
    ctx.fillStyle = css(haze(P.wallDark, 0.2), 0.55);
    ctx.fillRect(towerX + tw * 0.12, bodyTop, tw * 0.38, baseY - bodyTop);
    ctx.fillStyle = css(roofCap ? mix(roofCap, P.wallDark, 0.3) : haze(mix(P.wallDark, P.ink, 0.5), 0.15));
    ctx.fillRect(towerX - tw * 0.62, bodyTop - 1.5 * unit, tw * 1.24, 3 * unit);
    ctx.beginPath();
    ctx.moveTo(towerX - tw * 0.58, bodyTop - 1 * unit);
    ctx.lineTo(towerX - tw * 0.08, tip + 0.5 * degPx);
    ctx.lineTo(towerX, tip);
    ctx.lineTo(towerX + tw * 0.08, tip + 0.5 * degPx);
    ctx.lineTo(towerX + tw * 0.58, bodyTop - 1 * unit);
    ctx.fill();
    ctx.fillStyle = css(P.window, 0.7);
    ctx.fillRect(towerX - tw * 0.1, bodyTop - 0.55 * degPx, tw * 0.2, 0.18 * degPx);
    for (const dx of [-0.22, 0.22]) {
      ctx.fillStyle = css(P.window, 0.85);
      ctx.fillRect(towerX + dx * tw - 1.5 * unit, bodyTop + 0.12 * degPx, 3 * unit, 0.22 * degPx);
    }
    const clockY = bodyTop + 0.55 * degPx;
    glowAt(ctx, towerX, clockY, 40 * unit, P.lamp, 0.6);
    ctx.fillStyle = css(P.lampCore);
    ctx.beginPath();
    ctx.arc(towerX, clockY, 0.34 * degPx, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = css(P.ink, 0.8);
    ctx.lineWidth = 1 * unit;
    ctx.beginPath();
    ctx.moveTo(towerX, clockY);
    ctx.lineTo(towerX, clockY - 0.24 * degPx);
    ctx.moveTo(towerX, clockY);
    ctx.lineTo(towerX + 0.17 * degPx, clockY + 0.07 * degPx);
    ctx.stroke();
    lights.push({ x: towerX, s: 0.8 });
    for (let k = 1; k <= 2; k++) {
      ctx.fillStyle = css(windowLight() < 0.6 ? P.window : haze(P.wallDark, 0.15));
      ctx.fillRect(towerX - 2.5 * unit, clockY + 0.2 * degPx + k * 0.5 * degPx, 5 * unit, 8 * unit);
    }
    ctx.fillStyle = css(mix(P.ink, P.wallDark, 0.3));
    ctx.fillRect(0, baseY - 1 * unit, width, 4 * unit);

    // 5. The square in front: open and empty; wet and reflecting, pale with snow, or dry.
    const near = wet
      ? mix(P.horizon, P.ground, 0.4)
      : snowy
        ? hex('#a9bccb')
        : mix(P.ground, P.horizon, 0.25);
    const far = wet
      ? mix(mix(P.lower, P.ground, 0.45), P.groundNear, 0.5)
      : snowy
        ? hex('#7f97ad')
        : P.groundNear;
    const square = ctx.createLinearGradient(0, baseY, 0, height);
    square.addColorStop(0, css(near));
    square.addColorStop(1, css(far));
    ctx.fillStyle = square;
    ctx.fillRect(0, baseY + 3 * unit, width, height - baseY);
    const stones = Math.round(0.0042 * (width / unit) * (Math.max(0, height - baseY) / unit));
    for (let i = 0; i < stones; i++) {
      const y = baseY + 3 * unit + Math.pow(random(), 0.9) * (height - baseY);
      const depth = clamp01((y - baseY) / Math.max(1, height - baseY));
      ctx.fillStyle = css(jitter(mix(near, far, depth), random, 22), 0.5);
      ctx.beginPath();
      ctx.ellipse(random() * width, y, (2 + depth * 8) * unit, (0.8 + depth * 2.4) * unit, 0, 0, TAU);
      ctx.fill();
    }
    if (!wet && !snowy && season === 'autumn') {
      for (let i = 0; i < 500; i++) {
        const y = baseY + 6 * unit + Math.pow(random(), 0.7) * (height - baseY);
        const depth = clamp01((y - baseY) / Math.max(1, height - baseY));
        ctx.fillStyle = css(
          mix(LEAVES.autumn[Math.floor(random() * 4)], P.groundNear, 0.35 + 0.25 * night),
          0.75,
        );
        ctx.beginPath();
        ctx.ellipse(
          random() * width,
          y,
          (1 + depth * 3) * unit,
          (0.6 + depth * 1.4) * unit,
          random(),
          0,
          TAU,
        );
        ctx.fill();
      }
    }
    const lampXs: number[] = [];
    for (let x = width * (0.08 + town() * 0.1); x < width; x += width * (0.22 + town() * 0.1)) {
      if (Math.abs(x - towerX) > 40 * unit) lampXs.push(x);
    }
    const lampTop = baseY - 2.6 * degPx;
    for (const lx of lampXs) {
      glowAt(ctx, lx, lampTop, 70 * unit, P.lamp, 0.45);
      lights.push({ x: lx, s: 0.9 });
    }

    // 6. A row of distant trees, kept clear of the tower.
    const ink = mix(mix(P.ink, P.wallDark, 0.25), P.horizon, 0.18);
    const tips: { x: number; y: number }[] = [];
    const grove = seededRandom(placeSeed + 100);
    const leafy = season !== 'winter';
    for (let x = width * 0.03; x < width; x += (55 + grove() * 90) * unit) {
      if (grove() < 0.25 || Math.abs(x - towerX) < 60 * unit) continue;
      const h = (2 + grove() * 1.6) * degPx;
      const by = baseY + 1 * unit;
      const crownY = by - h * 0.45;
      branch(ctx, x, by, by - crownY, -Math.PI / 2 + (grove() - 0.5) * 0.08, 2.4 * unit, 0, grove, [], ink);
      const limbs = 3 + Math.floor(grove() * 3);
      for (let i = 0; i < limbs; i++) {
        const angle = -Math.PI / 2 + (i - (limbs - 1) / 2) * 0.35 + (grove() - 0.5) * 0.25;
        branch(
          ctx,
          x,
          crownY,
          h * (0.22 + grove() * 0.12),
          angle,
          1.6 * unit,
          leafy ? 3 : 4,
          grove,
          tips,
          ink,
        );
      }
    }
    if (leafy) {
      const palette = LEAVES[season as 'spring' | 'summer' | 'autumn'];
      const leaves = seededRandom(placeSeed + 9);
      for (const t of tips)
        for (let i = 0; i < (season === 'autumn' ? 4 : 6); i++) {
          ctx.fillStyle = css(mix(palette[Math.floor(leaves() * 4)], P.wallDark, 0.3 + 0.3 * night), 0.85);
          ctx.beginPath();
          ctx.ellipse(
            t.x + (leaves() - 0.5) * 18 * unit,
            t.y + (leaves() - 0.5) * 14 * unit,
            (1.4 + leaves() * 1.4) * unit,
            (1 + leaves()) * unit,
            leaves() * 3,
            0,
            TAU,
          );
          ctx.fill();
        }
    }
    for (const lx of lampXs) {
      ctx.strokeStyle = css(P.ink);
      ctx.lineWidth = 2 * unit;
      ctx.beginPath();
      ctx.moveTo(lx, baseY + 2 * unit);
      ctx.lineTo(lx, lampTop + 4 * unit);
      ctx.stroke();
      glowAt(ctx, lx, lampTop, 14 * unit, P.lampCore, 0.95);
    }
    // Reflections: long and broken on a wet square, faint pools on a dry one, none on snow.
    for (const light of lights) {
      if (wet) {
        for (let i = 0; i < 40 * light.s + 4; i++) {
          const t = Math.pow(random(), 1.4);
          dab(
            ctx,
            light.x + (random() - 0.5) * (4 + t * 16) * unit,
            baseY + 6 * unit + t * (height - baseY) * 0.9,
            (5 + random() * 10 + t * 8) * unit,
            (1.4 + random() * 1.6) * unit,
            (random() - 0.5) * 0.2,
            random() < 0.3 ? P.lampCore : P.window,
            (0.7 - t * 0.5) * Math.min(1, light.s + 0.3),
          );
        }
      } else if (!snowy && light.s > 0.5) glowAt(ctx, light.x, baseY + 14 * unit, 60 * unit, P.window, 0.16);
    }
    if (wet && moon) {
      for (let i = 0; i < 40; i++) {
        const t = Math.pow(random(), 1.2);
        dab(
          ctx,
          moon.x + (random() - 0.5) * (8 + t * 30) * unit,
          baseY + 10 * unit + t * (height - baseY) * 0.85,
          (8 + random() * 14) * unit,
          2 * unit,
          0,
          hex('#fff1c8'),
          0.4 - t * 0.3,
        );
      }
    }
  }

  // 7. Every calculated object above the rooftops again, over the trees and the spire.
  stamp(true);

  const size = 21 * unit;
  for (const { name, x, y, top: above } of named) {
    const needsSpace = sceneryShown && y + size * 1.3 > horizonY - 2 * degPx;
    const at = needsSpace && above !== undefined ? above - size * 1.25 : y;
    if (inView({ x, y: at, front: true }, 0)) label(ctx, name, x, at, size, font, false);
  }
}
