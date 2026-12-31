import { seededRandom } from '../lib/random';
import { type TreeColours, crown, distantTrees } from './foliage';
import { type LandLight, heightOf, landLight } from './landLight';
import { type LandScene, landLayer, mist } from './landscape';
import { type Point, type Rgb, clamp01, css, deepen, glowAt, hex, lerp, mark, mix, noise1 } from './paint';
import { seasonalColours } from './seasons';

// A few plasters and stones that sit well together, roofs of tile and slate, and the towers' glass.
const WALLS = ['#f2e4c8', '#e9cfa4', '#e6b98f', '#dfa488', '#f4ede0', '#d9d3c6', '#c9d3d4'];
const ROOFS = ['#bd6a48', '#c97c52', '#a9573f', '#8c7168', '#6f8096'];
const TOWERS = ['#b9c8d6', '#cfd6da', '#9fb3c8', '#e2dccd', '#c4b7a8'];
const AWNINGS = ['#d0574a', '#4f8c86', '#e0a63f', '#5f78a8'];
const LAMP = hex('#ffd37e');

interface Facade {
  x: number;
  w: number;
  h: number;
  base: number;
  /** Distance as air in front of it, 0 near to 1 gone. */
  air: number;
  seed: number;
}

/**
 * A riverside city seen across the water, painted in layers: hills behind it, towers standing in
 * the haze of downtown, rows of plastered houses under tiled roofs stepping down to the quay, and
 * their colours broken on the river. From dusk on the windows light up; in winter there is snow on
 * the roofs. A place keeps its city as the hours pass. All of it lies below the horizon line and is
 * illustrative.
 */
export function paintCity(scene: LandScene, haze: Rgb) {
  const { ctx, width, height, horizonY, unit, palette, day, seed, lightStrength, season } = scene;
  const ground = height - horizonY;
  if (ground < 12 * unit) return;
  const random = seededRandom(seed + 211);
  // Lit windows come on through twilight: none by day, most at night.
  const lit = clamp01((1 - day) * 1.4 - 0.25);
  const tones = seasonalColours[season];
  const land = landLight(scene, mix(haze, palette.landFar, 0.3));
  const quay = horizonY + ground * 0.7;
  const riverTop = quay + Math.max(3 * unit, ground * 0.035);
  const span = quay - horizonY;
  const reflections: { x: number; w: number; colour: Rgb; alpha: number }[] = [];
  const airAt = (d: number) => 0.06 + 0.78 * (1 - d) ** 1.35;

  // Hills behind the city, the last of them hardly more than air.
  const rolls = noise1(seed + 213);
  // How many touches a hill takes depends on the light, so they never draw on the city's own numbers.
  const brush = seededRandom(seed + 215);
  for (const [base, swing, scale, air] of [
    [0.03, 0.16, 260, 0.62],
    [0.12, 0.18, 170, 0.42],
  ]) {
    const crest: Point[] = [];
    for (let x = -16; x <= width + 16; x += 8)
      crest.push({ x, y: horizonY + span * (base + swing * rolls(x / (scale * unit) + base * 90)) });
    const slope = mix(land.lit(land.paints.turf, air), palette.landFar, 0.35);
    landLayer(
      scene,
      crest,
      {
        crest: slope,
        body: mix(slope, haze, 0.3),
        light: mix(slope, palette.landLight, 0.4),
        shade: deepen(slope, 0.16),
        depth: 12 * unit,
        lightAlpha: 0.4 * lightStrength,
        marks: 26,
      },
      brush,
    );
  }

  // Downtown gathers around one landmark and thins toward the edges of the city.
  const heart = width * (0.26 + random() * 0.48);
  const downtown = (x: number) => Math.exp(-(((x - heart) / (width * 0.22)) ** 2));
  const landmark = Math.floor(random() * 3);
  const storey = Math.min(17 * unit, ground * 0.045);
  const wander = noise1(seed + 217);
  const ROWS = 7;
  for (let row = 0; row < ROWS; row++) {
    const d = row / (ROWS - 1);
    const size = lerp(0.34, 1, d ** 1.1);
    const air = airAt(d);
    const front = row === ROWS - 1;
    // The street this row stands on: it rises over the hill behind the river, level at the quay.
    const street: Point[] = [];
    for (let x = -24; x <= width + 24; x += 12)
      street.push({
        x,
        y:
          quay -
          span * (0.66 * (1 - d) ** 0.92) -
          span * 0.13 * Math.sin(Math.PI * d) * (wander(x / (230 * unit) + 7) - 0.35) * 2,
      });
    const streetAt = heightOf(street);

    // Towers stand behind the third and fifth rows, where the haze still holds them together.
    if (row === 1 || row === 3) {
      const towers: Facade[] = [];
      for (let x = random() * 40 * unit; x < width; x += (0.5 + random() * 1.5) * storey * 3) {
        const pull = downtown(x);
        if (random() > pull * 0.85) continue;
        const base = streetAt(x) + storey * size;
        const room = base - horizonY - 3 * unit;
        towers.push({
          x,
          w: storey * (1.5 + random() * 1.4) * (0.55 + 0.6 * d),
          h: Math.min(room, storey * (3 + pull * (4 + random() * 9)) * (0.6 + 0.5 * d)),
          base,
          air,
          seed: Math.floor(random() * 1e6),
        });
      }
      for (const tower of towers.sort((a, b) => b.h - a.h)) {
        const colour = paintTower(scene, land, tower, lit);
        reflections.push({ x: tower.x, w: tower.w, colour, alpha: 0.5 - air * 0.4 });
      }
    }
    if (row === 4) {
      const base = streetAt(heart) + storey * 1.2;
      const h = Math.min(base - horizonY - 3 * unit, storey * 11);
      paintLandmark(scene, land, { x: heart, w: h * 0.16, h, base, air, seed: seed + 5 }, landmark, lit);
    }

    // The mass of the row, so that no sky shows between its houses: shaded walls and courtyards.
    const mass = deepen(land.lit('#b79c86', air), 0.2 + 0.1 * (1 - day));
    ctx.fillStyle = css(mass);
    ctx.beginPath();
    ctx.moveTo(-24, quay + 2);
    for (const p of street) ctx.lineTo(p.x, p.y - storey * size * 0.5);
    ctx.lineTo(width + 24, quay + 2);
    ctx.fill();

    // Gardens and avenues between the houses.
    const grove = seededRandom(seed + 230 + row);
    const leaves: TreeColours = distantTrees(
      grove() < 0.3 ? land.accents : land.trees,
      land.lit('#b8c4c8', 0.5),
      air,
    );
    let x = -storey * 2 * random();
    while (x < width + storey) {
      const open = wander(x / (90 * unit) + row * 13.7);
      if (!front && open > 0.64) {
        const h = storey * size * (1.3 + grove() * 0.8);
        const y = streetAt(x) + 2 * unit;
        if (y - h > horizonY + 2 * unit)
          crown(ctx, x, y, h, grove() < 0.25 ? 'tall' : 'round', leaves, land.plants, grove);
        x += h * (0.5 + grove() * 0.4);
        continue;
      }
      const w = storey * size * (1.7 + random() * 1.9);
      const base = front ? quay : streetAt(x + w / 2) + 1 * unit;
      const floors = front
        ? 3 + Math.floor(random() * 3)
        : 2 + Math.floor(random() * 2.4 + downtown(x) * 1.4);
      const h = Math.min(storey * size * (floors * 0.86 + 0.5), base - horizonY - 4 * unit);
      if (h > storey * size * 0.8) {
        const colour = paintHouse(
          scene,
          land,
          { x, w, h, base, air, seed: Math.floor(random() * 1e6) },
          { floors, lit, street: front },
        );
        if (row > ROWS - 4) reflections.push({ x, w, colour, alpha: 0.72 - air * 0.6 });
      }
      x += w * (random() < 0.8 ? 0.98 : 1.12);
    }
    // Air settles between one row and the next.
    if (!front)
      mist(
        ctx,
        Math.min(...street.map((p) => p.y)) + storey * size,
        width,
        haze,
        0.2 * (1 - d) + 0.05,
        34 * unit,
      );
  }

  // The quay: an embankment wall in shade, its coping catching the light.
  const wallTop = quay - 1 * unit;
  ctx.fillStyle = css(mix(deepen(palette.landMid, 0.3), hex('#a89c88'), 0.15 + 0.6 * day));
  ctx.fillRect(0, wallTop, width, riverTop - wallTop + 1);
  ctx.fillStyle = css(mix(palette.landLight, palette.cloudLight, 0.4), 0.25 + 0.45 * lightStrength);
  ctx.fillRect(0, wallTop, width, 1.2 * unit);

  // The glow of the streets rises between the houses.
  if (lit > 0.05) mist(ctx, quay - storey * 1.6, width, LAMP, 0.16 * lit, storey * 3.4);
  // Trees along the quay in the season's colours, and lamps between them.
  const trees = land.trees;
  const size = Math.min(ground * 0.085, quay - horizonY - 4 * unit);
  const lamps: number[] = [];
  if (size > 4 * unit) {
    const grove = seededRandom(seed + 223);
    for (let x = grove() * size; x < width + size; x += size * (1.3 + grove() * 1.5)) {
      if (grove() < 0.3) {
        lamps.push(x);
        continue;
      }
      crown(ctx, x, wallTop, size * (0.8 + grove() * 0.35), 'round', trees, land.plants, grove);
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
  river.addColorStop(
    1,
    css(mix(deepen(palette.landNear, 0.1), mix(hex(tones.sea), palette.upper, 0.35), 0.72 * day)),
  );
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
  paintBoats();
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

  /** A few small boats, moored or under way, each with a lamp at night. */
  function paintBoats() {
    const fleet = seededRandom(seed + 241);
    const count = 2 + Math.floor(fleet() * 2);
    for (let i = 0; i < count; i++) {
      const t = 0.16 + 0.3 * fleet();
      const s = Math.min(depthOfRiver * 0.42, 30 * unit) * (0.6 + t);
      const x = width * ((i + 0.2 + fleet() * 0.6) / count);
      const y = riverTop + depthOfRiver * t + s * 0.2;
      const hull = land.lit(AWNINGS[Math.floor(fleet() * AWNINGS.length)], 0.06);
      const way = fleet() < 0.5 ? -1 : 1;
      ctx.fillStyle = css(deepen(hull, 0.5), 0.3);
      ctx.beginPath();
      mark(ctx, x, y + s * 0.16, s * 2.1, s * 0.12);
      ctx.fill();
      ctx.fillStyle = css(deepen(hull, 0.1));
      ctx.beginPath();
      ctx.moveTo(x - way * s * 0.86, y - s * 0.2);
      ctx.lineTo(x + way * s, y - s * 0.3);
      ctx.quadraticCurveTo(x + way * s * 0.82, y + s * 0.1, x + way * s * 0.55, y + s * 0.12);
      ctx.lineTo(x - way * s * 0.7, y + s * 0.12);
      ctx.fill();
      ctx.fillStyle = css(land.snow ?? land.lit('#f4ecdc', 0.04));
      ctx.fillRect(x - s * 0.42, y - s * 0.52, s * 0.72, s * 0.32);
      ctx.fillStyle = lit > 0.05 ? css(LAMP, 0.9 * lit) : css(deepen(land.lit('#5d7f94'), 0.1), 0.8);
      for (let k = 0; k < 3; k++) ctx.fillRect(x - s * 0.36 + k * s * 0.22, y - s * 0.45, s * 0.14, s * 0.15);
      if (lit > 0.05) glowAt(ctx, x, y - s * 0.3, s * 1.4, LAMP, 0.4 * lit);
    }
  }
}

/** What stands on a front once its wall is laid: rows of windows, some of them lit from dusk on. */
function windows(
  scene: LandScene,
  x: number,
  y: number,
  w: number,
  h: number,
  across: number,
  down: number,
  wall: Rgb,
  air: number,
  lit: number,
  random: () => number,
) {
  const { ctx, palette } = scene;
  const cw = w / across,
    ch = h / down;
  const glass = mix(deepen(wall, 0.42), palette.upper, 0.3);
  // Some houses are asleep, some have every room in use.
  const awake = 0.3 + random() * 0.5;
  for (let j = 0; j < down; j++)
    for (let i = 0; i < across; i++) {
      const glow = lit > 0.05 && random() < awake;
      ctx.fillStyle = glow
        ? css(LAMP, (0.62 + 0.38 * random()) * lit * (1 - air * 0.55))
        : css(glass, (0.62 + random() * 0.2) * (1 - air * 0.75));
      ctx.fillRect(x + cw * (i + 0.29), y + ch * (j + 0.24), cw * 0.42, ch * 0.54);
    }
}

/** A plastered town house: front, shaded side, roof, chimney, windows and, on the quay, a shop. */
function paintHouse(
  scene: LandScene,
  land: LandLight,
  b: Facade,
  { floors, lit, street }: { floors: number; lit: number; street: boolean },
): Rgb {
  const { ctx, unit, lightX, lightStrength, palette, day } = scene;
  const random = seededRandom(b.seed);
  const pick = (list: string[]) => list[Math.floor(random() * random() * list.length * 1.4) % list.length];
  const wall = land.lit(pick(WALLS), b.air);
  const roofColour = land.snow
    ? mix(land.snow, land.lit('#dfe7f0', b.air), 0.6)
    : land.lit(pick(ROOFS), b.air * 0.92);
  const style = random();
  const roofH = Math.min(b.h * 0.34, b.w * (style < 0.45 ? 0.3 : 0.42));
  const eave = b.base - b.h + roofH;
  const toLight = lightX >= 0 ? 1 : -1;
  // The front, a little lighter under the eaves where the sky reaches it.
  const front = ctx.createLinearGradient(0, eave, 0, b.base);
  front.addColorStop(0, css(mix(wall, palette.cloudLight, 0.14 * day)));
  front.addColorStop(1, css(deepen(wall, 0.12 + 0.1 * (1 - day))));
  ctx.fillStyle = front;
  ctx.fillRect(b.x, eave, b.w, b.base - eave + 1);
  // The edge that turns from the light, and the shade the eave throws.
  ctx.fillStyle = css(deepen(wall, 0.5), 0.34 * (1 - b.air));
  ctx.fillRect(toLight > 0 ? b.x : b.x + b.w * 0.88, eave, b.w * 0.12, b.base - eave);
  ctx.fillRect(b.x, eave, b.w, Math.max(0.8 * unit, b.h * 0.035));

  const cx = b.x + b.w / 2;
  if (random() < 0.7) {
    const stack = b.x + b.w * (0.2 + random() * 0.55);
    ctx.fillStyle = css(deepen(land.lit('#a8705a', b.air), 0.12));
    ctx.fillRect(stack, eave - roofH * 1.12, b.w * 0.08, roofH * 0.7);
  }
  ctx.fillStyle = css(roofColour);
  ctx.beginPath();
  if (style < 0.45) {
    // Side-on: a long roof with hipped ends.
    ctx.moveTo(b.x - b.w * 0.03, eave + 0.6 * unit);
    ctx.lineTo(b.x + b.w * 0.12, eave - roofH);
    ctx.lineTo(b.x + b.w * 0.88, eave - roofH);
    ctx.lineTo(b.x + b.w * 1.03, eave + 0.6 * unit);
  } else if (style < 0.8) {
    // End-on: a gable of wall under two slopes.
    ctx.moveTo(b.x - b.w * 0.03, eave + 0.6 * unit);
    ctx.lineTo(cx, eave - roofH);
    ctx.lineTo(b.x + b.w * 1.03, eave + 0.6 * unit);
  } else {
    // A mansard: steep below, almost flat above.
    ctx.moveTo(b.x - b.w * 0.02, eave + 0.6 * unit);
    ctx.quadraticCurveTo(b.x + b.w * 0.04, eave - roofH * 0.6, b.x + b.w * 0.12, eave - roofH * 0.82);
    ctx.lineTo(b.x + b.w * 0.88, eave - roofH * 0.82);
    ctx.quadraticCurveTo(b.x + b.w * 0.96, eave - roofH * 0.6, b.x + b.w * 1.02, eave + 0.6 * unit);
  }
  ctx.closePath();
  ctx.fill();
  // The slope away from the light, then light along the ridge.
  ctx.fillStyle = css(deepen(roofColour, land.snow ? 0.2 : 0.34), 0.5 * (1 - b.air * 0.6));
  ctx.beginPath();
  if (style >= 0.45 && style < 0.8) {
    ctx.moveTo(cx, eave - roofH);
    ctx.lineTo(cx - toLight * b.w * 0.53, eave + 0.6 * unit);
    ctx.lineTo(cx, eave + 0.6 * unit);
  } else {
    const end = cx - toLight * b.w * 0.5;
    ctx.moveTo(end, eave + 0.6 * unit);
    ctx.lineTo(cx - toLight * b.w * 0.37, eave - roofH * 0.9);
    ctx.lineTo(cx - toLight * b.w * 0.28, eave + 0.6 * unit);
  }
  ctx.fill();
  if (lightStrength > 0.1) {
    ctx.fillStyle = css(mix(palette.glow, palette.cloudLight, 0.5), 0.42 * lightStrength * (1 - b.air));
    ctx.fillRect(
      toLight > 0 ? b.x + b.w * 0.94 : b.x,
      eave + b.h * 0.05,
      b.w * 0.06,
      b.base - eave - b.h * 0.05,
    );
    if (style < 0.45)
      ctx.fillRect(b.x + b.w * 0.13, eave - roofH, b.w * 0.74, Math.max(0.6 * unit, roofH * 0.08));
  }

  const shop = street ? Math.min((b.base - eave) * 0.3, b.w * 0.34) : 0;
  const across = Math.max(2, Math.min(6, Math.round(b.w / ((b.h - roofH) / floors) / 0.62)));
  windows(
    scene,
    b.x + b.w * 0.05,
    eave + b.h * 0.04,
    b.w * 0.9,
    b.base - eave - shop - b.h * 0.05,
    across,
    street ? floors - 1 : floors,
    wall,
    b.air,
    lit,
    random,
  );
  if (shop) {
    // The shop at street level: glass under a coloured awning, its light spilling onto the quay.
    const top = b.base - shop;
    ctx.fillStyle = css(deepen(wall, 0.45), 0.8);
    ctx.fillRect(b.x + b.w * 0.08, top + shop * 0.26, b.w * 0.84, shop * 0.74);
    const open = random() < 0.8;
    if (lit > 0.05 && open) {
      ctx.fillStyle = css(LAMP, 0.85 * lit);
      ctx.fillRect(b.x + b.w * 0.14, top + shop * 0.34, b.w * 0.5, shop * 0.5);
      glowAt(ctx, b.x + b.w * 0.4, b.base, b.w * 0.8, LAMP, 0.4 * lit);
    }
    if (random() < 0.62) {
      const awning = land.lit(AWNINGS[Math.floor(random() * AWNINGS.length)], b.air);
      ctx.fillStyle = css(awning);
      ctx.beginPath();
      ctx.moveTo(b.x + b.w * 0.1, top + shop * 0.1);
      ctx.lineTo(b.x + b.w * 0.9, top + shop * 0.1);
      ctx.lineTo(b.x + b.w * 0.95, top + shop * 0.42);
      ctx.lineTo(b.x + b.w * 0.05, top + shop * 0.42);
      ctx.fill();
    }
  }
  return wall;
}

/** A tower of downtown: a lit front, a shaded side, bands of windows and one of a few crowns. */
function paintTower(scene: LandScene, land: LandLight, b: Facade, lit: number): Rgb {
  const { ctx, unit, lightX, lightStrength, palette, day } = scene;
  const random = seededRandom(b.seed);
  const wall = land.lit(TOWERS[Math.floor(random() * TOWERS.length)], b.air);
  const toLight = lightX >= 0 ? 1 : -1;
  const crownStyle = random();
  const cap = crownStyle < 0.4 ? 0 : b.h * (0.06 + random() * 0.08);
  const top = b.base - b.h + cap;
  const paint = ctx.createLinearGradient(0, top, 0, b.base);
  paint.addColorStop(0, css(mix(wall, palette.cloudLight, 0.16 * day)));
  paint.addColorStop(1, css(mix(wall, palette.landFar, 0.25)));
  ctx.fillStyle = paint;
  ctx.beginPath();
  ctx.rect(b.x, top, b.w, b.h - cap);
  if (cap && crownStyle < 0.75) ctx.rect(b.x + b.w * 0.18, top - cap * 0.75, b.w * 0.64, cap * 0.8);
  else if (cap) {
    ctx.moveTo(b.x + b.w * 0.1, top + 1);
    ctx.lineTo(b.x + b.w / 2, top - cap);
    ctx.lineTo(b.x + b.w * 0.9, top + 1);
  }
  ctx.fill();
  ctx.fillStyle = css(deepen(wall, 0.36), 0.62 * (1 - b.air * 0.5));
  ctx.fillRect(toLight > 0 ? b.x : b.x + b.w * 0.7, top, b.w * 0.3, b.h - cap);
  if (lightStrength > 0.1) {
    ctx.fillStyle = css(mix(palette.glow, palette.cloudLight, 0.5), 0.4 * lightStrength * (1 - b.air));
    ctx.fillRect(toLight > 0 ? b.x + b.w * 0.92 : b.x, top, b.w * 0.08, b.h - cap);
  }
  const across = Math.max(2, Math.round(b.w / (6.5 * unit)));
  const down = Math.max(3, Math.round((b.h - cap) / (8.5 * unit)));
  windows(
    scene,
    b.x + b.w * 0.04,
    top + b.h * 0.03,
    b.w * 0.92,
    (b.h - cap) * 0.95,
    across,
    down,
    wall,
    b.air,
    lit,
    random,
  );
  return wall;
}

/** The one building everybody knows: a church with a steeple, a great dome, or a clock tower. */
function paintLandmark(scene: LandScene, land: LandLight, b: Facade, kind: number, lit: number) {
  const { ctx, unit, lightX, lightStrength, palette } = scene;
  if (b.h < 24 * unit) return;
  const stone = land.lit('#efe2c6', b.air);
  const copper = land.snow ?? land.lit(kind === 1 ? '#7fb0a4' : '#6f8096', b.air);
  const toLight = lightX >= 0 ? 1 : -1;
  const { x, base, h, w } = b;
  const block = (left: number, top: number, wide: number, tall: number, colour: Rgb) => {
    ctx.fillStyle = css(colour);
    ctx.fillRect(left, top, wide, tall);
    ctx.fillStyle = css(deepen(colour, 0.4), 0.42);
    ctx.fillRect(toLight > 0 ? left : left + wide * 0.72, top, wide * 0.28, tall);
    ctx.fillStyle = css(mix(palette.glow, palette.cloudLight, 0.5), 0.4 * lightStrength);
    ctx.fillRect(toLight > 0 ? left + wide * 0.93 : left, top, wide * 0.07, tall);
  };
  const point = (cx: number, foot: number, wide: number, tall: number) => {
    for (const shade of [false, true]) {
      ctx.fillStyle = css(shade ? deepen(copper, 0.36) : copper, shade ? 0.6 : 1);
      ctx.beginPath();
      ctx.moveTo(cx - (shade && toLight < 0 ? 0 : wide / 2), foot);
      ctx.lineTo(cx, foot - tall);
      ctx.lineTo(cx + (shade && toLight > 0 ? 0 : wide / 2), foot);
      ctx.fill();
    }
  };
  if (kind === 1) {
    // A dome on its drum over a long pillared front.
    const wide = h * 0.62;
    const top = base - h * 0.42;
    block(x - wide / 2, top, wide, h * 0.42, stone);
    block(x - wide * 0.24, top - h * 0.12, wide * 0.48, h * 0.13, stone);
    const domeFoot = top - h * 0.12;
    ctx.fillStyle = css(copper);
    ctx.beginPath();
    ctx.moveTo(x - wide * 0.24, domeFoot);
    ctx.bezierCurveTo(
      x - wide * 0.24,
      domeFoot - h * 0.3,
      x + wide * 0.24,
      domeFoot - h * 0.3,
      x + wide * 0.24,
      domeFoot,
    );
    ctx.fill();
    ctx.fillStyle = css(mix(copper, palette.cloudLight, 0.5), 0.45 * lightStrength);
    ctx.beginPath();
    mark(ctx, x + toLight * wide * 0.11, domeFoot - h * 0.12, h * 0.16, h * 0.02, toLight * 1.15, 0);
    ctx.fill();
    point(x, domeFoot - h * 0.2, h * 0.05, h * 0.16);
    windows(
      scene,
      x - wide * 0.46,
      top + h * 0.05,
      wide * 0.92,
      h * 0.34,
      9,
      2,
      stone,
      b.air,
      lit,
      seededRandom(b.seed),
    );
    return;
  }
  const steeple = kind === 0 ? 0.42 : 0.24;
  const top = base - h * (1 - steeple);
  if (kind === 0) {
    // The nave beside the steeple.
    const nave = h * 0.42;
    const left = toLight > 0 ? x - w * 0.4 - nave : x + w * 0.4;
    block(left, base - h * 0.26, nave, h * 0.26, stone);
    ctx.fillStyle = css(copper);
    ctx.beginPath();
    ctx.moveTo(left - w * 0.1, base - h * 0.255);
    ctx.lineTo(left + nave * 0.08, base - h * 0.4);
    ctx.lineTo(left + nave * 0.92, base - h * 0.4);
    ctx.lineTo(left + nave + w * 0.1, base - h * 0.255);
    ctx.fill();
  }
  block(x - w / 2, top, w, base - top, stone);
  block(x - w * 0.58, top - h * 0.012, w * 1.16, h * 0.022, stone);
  point(x, top - h * 0.01, w * 1.02, h * steeple - h * 0.01);
  // The clock, lit at night.
  const cy = top + w * 0.72;
  if (lit > 0.05) glowAt(ctx, x, cy, w * 1.5, LAMP, 0.5 * lit);
  ctx.fillStyle = css(mix(mix(stone, palette.cloudLight, 0.6), LAMP, lit * 0.8));
  ctx.beginPath();
  ctx.ellipse(x, cy, w * 0.3, w * 0.3, 0, 0, Math.PI * 2);
  ctx.fill();
  windows(
    scene,
    x - w * 0.36,
    cy + w * 0.6,
    w * 0.72,
    Math.max(4 * unit, base - cy - w * 0.8),
    2,
    4,
    stone,
    b.air,
    lit,
    seededRandom(b.seed),
  );
}
