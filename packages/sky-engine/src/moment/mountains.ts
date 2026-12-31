import { seededRandom } from '../lib/random';
import { crown, distantTrees } from './foliage';
import { landLight } from './landLight';
import { type LandScene, mist } from './landscape';
import { paintMeadow } from './meadow';
import { type Point, type Rgb, clamp01, css, lerp, mix, noise1 } from './paint';
import { context2d, createScratchCanvas } from './scratchCanvas';
import { gather, soften } from './strokes';

/**
 * High mountains around a lake, different in every place. The land is worked out from the seed of
 * the place as eroded ground: a great peak at the head of a valley, lesser ones beside and behind it
 * and steep sides that come down to the water. It is seen from a meadow above the near shore, lit
 * from where the light of the scene really comes, and laid in like gouache: rock, snow, turf and
 * woods in a few values with uneven borders, then gathered into brush strokes. Trees, the farms on
 * the shore and the meadow in front are touched in on top. All of it lies below the horizon line.
 */

/** The eye of the painter, in units of about a kilometre, and the level of the lake. */
const EYE = 1.5;
const WATER = 0.3;
const NEAR = 2.1;
const FAR = 15;

const step = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

interface Terrain {
  /** Height of the ground at a point; `x` across the view, `z` away from the viewer. */
  heightAt: (x: number, z: number) => number;
  /** Smooth noise for the borders between paints. */
  mottle: (x: number, y: number) => number;
}

function createTerrain(seed: number): Terrain {
  const random = seededRandom(seed + 301);
  const SIZE = 128,
    MASK = SIZE - 1;
  const lattice = Float32Array.from({ length: SIZE * SIZE }, random);
  // Value noise and its slopes; the slopes are left in these two to spare an object per call.
  let slopeX = 0,
    slopeY = 0;
  const noise = (x: number, y: number) => {
    const i = Math.floor(x),
      j = Math.floor(y);
    const u = x - i,
      v = y - j;
    const row = (j & MASK) * SIZE,
      next = ((j + 1) & MASK) * SIZE;
    const a = lattice[row + (i & MASK)],
      b = lattice[row + ((i + 1) & MASK)],
      c = lattice[next + (i & MASK)],
      d = lattice[next + ((i + 1) & MASK)];
    const su = u * u * (3 - 2 * u),
      sv = v * v * (3 - 2 * v);
    const k3 = a - b - c + d;
    slopeX = 6 * u * (1 - u) * (b - a + k3 * sv);
    slopeY = 6 * v * (1 - v) * (c - a + k3 * su);
    return a + (b - a) * su + (c - a) * sv + k3 * su * sv;
  };
  const mottle = (x: number, y: number) =>
    noise(x, y) * 0.55 + noise(x * 2.1 + 17, y * 2.1 + 9) * 0.29 + noise(x * 4.3 + 5, y * 4.3 + 31) * 0.16;
  // Ridged noise whose detail fades on steep ground, which leaves sharp spurs and clean gullies.
  const eroded = (x: number, y: number, octaves: number) => {
    let total = 0,
      amp = 1,
      norm = 0,
      dx = 0,
      dy = 0;
    for (let o = 0; o < octaves; o++) {
      const n = 2 * noise(x, y) - 1;
      const sign = n < 0 ? 2 : -2;
      dx += slopeX * sign * amp;
      dy += slopeY * sign * amp;
      total += (amp * (1 - Math.abs(n))) / (1 + 0.34 * (dx * dx + dy * dy));
      norm += amp;
      amp *= 0.48;
      const turned = (0.796 * x - 0.605 * y) * 2.03 + 23.1;
      y = (0.605 * x + 0.796 * y) * 2.03 + 11.7;
      x = turned;
    }
    return total / norm;
  };

  // The peaks: a great one off to one side, a second across the valley, others behind and outside.
  const hand = random() < 0.5 ? -1 : 1;
  const vary = (a: number, b: number) => a + (b - a) * random();
  const peaks: { x: number; z: number; h: number; w: number; arms: number; turn: number; keen: number }[] =
    [];
  const raise = (x: number, z: number, h: number, w: number) =>
    peaks.push({ x, z, h, w, arms: random() < 0.6 ? 3 : 4, turn: vary(0, 6.3), keen: vary(0.2, 0.34) });
  raise(hand * vary(0.9, 2.6), vary(9.4, 10.8), vary(4.5, 5.1), vary(1.9, 2.3));
  raise(-hand * vary(2, 3.6), vary(10.6, 12), vary(3.8, 4.5), vary(1.7, 2.2));
  raise(hand * vary(-0.8, 0.4), vary(12.8, 13.6), vary(3.7, 4.4), vary(1.7, 2.1));
  for (const [x, spread] of [
    [4.8, 0.8],
    [7.4, 1],
    [10.4, 1.2],
  ])
    for (const wing of [-1, 1])
      raise(wing * (x + vary(-spread, spread)), vary(10, 13.4), vary(3.2, 4.6), vary(1.6, 2.4));
  const bend = vary(0.35, 0.6),
    swing = vary(0.45, 0.9) * hand,
    phase = vary(0, 3);
  const width = vary(0.95, 1.4),
    head = vary(6.6, 7.8);
  const heightAt = (x: number, z: number) => {
    const warp = mottle(x * 0.6 + 40, z * 0.6 + 11) - 0.5;
    const ridge = eroded(x * 0.5 + 20 + warp * 0.9, z * 0.5 + 7 + warp * 0.7, 6);
    const centre = swing * (Math.sin(z * bend + phase) - Math.sin(2.4 * bend + phase));
    const away = Math.abs(x - centre);
    const wall = step(0.42 + 0.05 * z, 3.6, away) * (0.16 + 0.84 * step(1.2, 6.4, z));
    const crag = z > 3.2 ? eroded(x * 1.5 + 4, z * 1.5 + 31, 5) : 0.45;
    let height = 0.24 + 0.012 * z + 0.12 * step(0.2, 1.3, away);
    height += wall * (0.3 + 2.1 * ridge ** 1.35 + 0.42 * (crag - 0.45));
    // Nothing beside the valley stands taller in the view than its peaks.
    const cap = EYE + z * (0.035 + 0.06 * warp);
    if (height > cap) height = cap + (height - cap) * 0.3;
    // Lower crests join the peaks into one range.
    height = Math.max(height, step(9.5, 12.6, z) * (1.75 + 2.7 * ridge ** 1.15 + 0.5 * (crag - 0.45)));
    for (const { x: px, z: pz, h, w, arms, turn, keen } of peaks) {
      const ox = x - px + warp * 0.5,
        oz = (z - pz) * 0.9,
        limit = 2.3 * w;
      if (ox > limit || ox < -limit || oz > limit || oz < -limit) continue;
      const away = Math.sqrt(ox * ox + oz * oz) / w;
      // Arêtes run out from the summit, with hollow faces between them.
      const edge = Math.abs(Math.cos(((Math.atan2(oz, ox) + turn) * arms) / 2 + away * (ridge - 0.5) * 1.6));
      const d = away * (1 + keen * (1 - 2 * edge));
      const broken = 0.5 + 0.44 * ridge + 0.42 * crag;
      // Broad shoulders under the summit, then a long foot.
      const flank = 0.68 * Math.max(0, 1 - 0.6 * Math.max(0, d)) + 0.32 * Math.exp(-1.18 * Math.max(0, d));
      height = Math.max(height, 0.26 + h * 1.04 * (flank - 0.03) * lerp(1, broken, step(0, 0.4, d)));
    }
    const shore = width * (0.8 + 0.7 * (mottle(x * 0.9 + 9, z * 0.9 + 3) - 0.3));
    const basin = step(shore + 0.4, shore - 0.16, away / (0.55 + 0.13 * z)) * step(1.2, 2.2, z);
    return height - basin * step(head, head - 1.6, z + warp * 1.6) * 0.24;
  };
  return { heightAt, mottle };
}

export function paintMountains(scene: LandScene, haze: Rgb, far: Rgb) {
  const { ctx, width, height, unit, horizonY, palette, day, night, seed, season, lightX, lightStrength } =
    scene;
  const ground = height - horizonY;
  if (ground < 8 * unit) return;
  const land = landLight(scene, far);
  const { paints, winter, lit, shadeOf, trees, accents, firs, plants } = land;
  const { heightAt, mottle } = createTerrain(seed);
  const side = seededRandom(seed + 41)() < 0.5 ? -1 : 1;

  // The picture of the valley, on its own grid. Shallow ground shows less of the near shore.
  const cols = Math.max(240, Math.min(660, Math.round(width * 0.55)));
  const px = width / cols;
  const rows = Math.ceil(Math.min(ground + 6 * unit, 1.05 * width) / px);
  // A shallow strip of ground takes in more of the range and stops at the lake; a deep one looks
  // further down, to the near shore.
  const spread = Math.max(0.62, Math.min(0.84, (0.3 * cols) / rows));
  const focal = cols / 2 / spread;
  const lift = Math.max(0.7, Math.min(1.15, (0.78 * rows) / (0.7 * focal)));

  // March every column outward. `lines` holds the distances, closer together near the viewer.
  const lines: number[] = [];
  for (let z = NEAR; z < FAR; z += 0.014 + 0.0062 * z) lines.push(z);
  const count = lines.length;
  const heights = new Float32Array(cols * count);
  for (let k = 0; k < count; k++)
    for (let c = 0; c < cols; c++)
      heights[k * cols + c] = heightAt(((c - cols / 2) / focal) * lines[k], lines[k]);
  const up = (y: number, z: number) => ((y - EYE) / z) * focal * lift;
  let peak = -Infinity;
  for (let i = 0; i < heights.length; i++) peak = Math.max(peak, up(heights[i], lines[(i / cols) | 0]));
  const eyeRow = peak + Math.max(3, rows * 0.03);

  // The light: from the side and height of the Sun or Moon, a little from behind the viewer.
  const steep = 0.36 + 0.16 * clamp01(scene.sky.sunAltitude / 40);
  const length = Math.hypot(lightX, steep, 0.42);
  const sun = [lightX / length, steep / length, -0.42 / length];
  // The line nearest to any distance, looked up rather than searched for.
  const nearest = new Uint16Array(1024);
  for (let i = 0, k = 0; i < nearest.length; i++) {
    while (k < count - 1 && lines[k] < NEAR + ((FAR - NEAR) * i) / nearest.length) k++;
    nearest[i] = k;
  }
  const groundAt = (x: number, z: number) => {
    const c = Math.round((x / z) * focal + cols / 2);
    if (c < 0 || c >= cols || z < NEAR || z >= FAR) return 0;
    return heights[nearest[(((z - NEAR) / (FAR - NEAR)) * nearest.length) | 0] * cols + c];
  };

  // Each paint in light and in shade. Shade on rock and snow takes the colour of the sky.
  const airy = mix(palette.cloudShadow, palette.upper, 0.25);
  const paint = (colour: string | Rgb, depth: number, blue: number) => {
    const bright = lit(colour);
    return {
      light: mix(bright, palette.cloudLight, 0.08 * day),
      shade: mix(shadeOf(bright, depth), airy, blue),
    };
  };
  const rock = paint(paints.rock, 0.5, 0.36);
  const scree = paint(paints.scree, 0.42, 0.34);
  const turf = paint(paints.turf, 0.36, 0.1);
  const meadowPaint = paint(paints.near, 0.42, 0.1);
  const wood = paint(paints.forest, 0.4, 0.14);
  const white = paint('#fbfcff', 0.24, 0.62);
  const snowline = { spring: 1.5, summer: 2.3, autumn: 1.9, winter: 0.2 }[season];
  const air = mix(far, haze, 0.42);
  const sheen = mix(palette.glow, palette.cloudLight, 0.4);

  const colour = new Float32Array(3);
  const lay = (p: { light: Rgb; shade: Rgb }, value: number, amount: number) => {
    if (amount <= 0) return;
    for (let i = 0; i < 3; i++)
      colour[i] += (p.shade[i] + (p.light[i] - p.shade[i]) * value - colour[i]) * amount;
  };
  /** The colour of the ground at grid point (k, c), left in `colour`. Returns how wooded it is. */
  const shadeAt = (k: number, c: number) => {
    const z = lines[k],
      x = ((c - cols / 2) / focal) * z,
      i = k * cols + c,
      y = heights[i];
    const c0 = Math.max(0, c - 1),
      c1 = Math.min(cols - 1, c + 1),
      k0 = Math.max(0, k - 1),
      k1 = Math.min(count - 1, k + 1);
    const across = (heights[k * cols + c1] - heights[k * cols + c0]) / (((c1 - c0) / focal) * z);
    // Along the ray, less what the ray's own slant adds.
    const along =
      (heights[k1 * cols + c] - heights[k0 * cols + c]) / (lines[k1] - lines[k0]) - (across * x) / z;
    const n = 1 / Math.sqrt(across * across + 1 + along * along);
    const flat = n;
    // The lie of the whole slope, which decides on which side of the mountain the shade falls.
    const wide0 = Math.max(0, c - 7),
      wide1 = Math.min(cols - 1, c + 7),
      deep0 = Math.max(0, k - 5),
      deep1 = Math.min(count - 1, k + 5);
    const broadX = (heights[k * cols + wide1] - heights[k * cols + wide0]) / (((wide1 - wide0) / focal) * z);
    const broadZ =
      (heights[deep1 * cols + c] - heights[deep0 * cols + c]) / (lines[deep1] - lines[deep0]) -
      (broadX * x) / z;
    const lean =
      (-broadX * sun[0] + sun[1] - broadZ * sun[2]) / Math.sqrt(broadX * broadX + 1 + broadZ * broadZ);
    const m = mottle(x * 6, z * 6) - 0.5,
      grain = mottle(x * 21 + y * 9, z * 21 - y * 13) - 0.5,
      // Runs of snow and rubble follow the fall of the slope.
      runs = mottle(x * 7.5 + z * 3, y * 1.9 + 50) - 0.5;
    let facing = 0.5 * (-across * sun[0] + sun[1] - along * sun[2]) * n + 0.5 * lean + 0.09 * grain;
    // What stands between this ground and the light.
    let hidden = 0;
    for (let s = 1; s < 9 && hidden < 1; s++) {
      const d = 0.04 * s * s;
      hidden = Math.max(hidden, (groundAt(x + sun[0] * d, z + sun[2] * d) - y - sun[1] * d) * 16);
    }
    facing = clamp01(facing) * (1 - 0.8 * clamp01(hidden));
    const value =
      (0.4 * step(0.14, 0.26, facing) + 0.36 * step(0.38, 0.5, facing) + 0.24 * step(0.64, 0.76, facing)) *
      (0.35 + 0.65 * lightStrength);

    colour.fill(0);
    lay(rock, clamp01(value + 0.3 * grain + 0.3 * runs), 1);
    lay(scree, value, step(0.62, 0.76, flat + 0.2 * m) * 0.9);
    const green = step(0.58, 0.72, flat + 0.24 * m) * step(1.24, 0.82, y + 0.7 * m);
    lay(turf, clamp01(value + 0.2 * grain), green);
    lay(meadowPaint, value, green * step(-0.02, 0.12, m) * 0.6);
    const wooded =
      step(0.5, 0.6, flat + 0.2 * m) *
      step(0.98, 0.7, y + 0.8 * m) *
      step(0.325, 0.36, y) *
      step(-0.07, 0.03, mottle(x * 1.7 + 60, z * 1.7 + 8) - 0.5 + 0.35 * m);
    lay(wood, clamp01(value * 0.9 + 0.5 * grain), wooded * 0.86);
    // Snow lies above its line where the slope will hold it, and reaches down along the gullies.
    let lies =
      step(-0.04, 0.08, (y - snowline) * 0.34 + (flat - 0.52) * 0.9 + 0.8 * runs + 0.16 * grain) *
      step(snowline - 0.5, snowline - 0.2, y);
    if (winter) lies = Math.max(lies, step(0.52, 0.64, flat + 0.3 * grain) * (1 - 0.8 * wooded));
    lay(white, Math.min(1, value * 1.12), lies);
    // The brightest slopes take a touch of the colour of the light itself.
    const kiss = 0.16 * step(0.7, 1, value);
    const distance =
      1 - Math.exp(-Math.max(0, z - 2.2) * (0.016 + 0.05 * Math.exp(-1.6 * Math.max(0, y - 0.3))));
    for (let i = 0; i < 3; i++) {
      colour[i] += (sheen[i] - colour[i]) * kiss;
      colour[i] += (air[i] - colour[i]) * 0.86 * distance;
    }
    return wooded;
  };

  const pixels = new Float32Array(cols * rows * 3);
  const alpha = new Float32Array(cols * rows);
  /** Distance of what each pixel shows: 0 for sky, negative on the water. */
  const depth = new Float32Array(cols * rows);
  const woods = new Float32Array(cols * rows);
  for (let c = 0; c < cols; c++) {
    let floor = rows;
    let previous = [0, 0, 0],
      previousRow = rows;
    for (let k = 0; k < count && floor > 0; k++) {
      const z = lines[k];
      const water = heights[k * cols + c] < WATER;
      const row = eyeRow - up(Math.max(WATER, heights[k * cols + c]), z);
      const top = Math.max(0, Math.ceil(row));
      if (row >= floor) {
        // Hidden: whatever shows next starts a new slope.
        previousRow = floor;
        previous = [];
        continue;
      }
      const wooded = water ? 0 : shadeAt(k, c);
      const now = [colour[0], colour[1], colour[2]];
      const from = previous.length ? previous : now;
      for (let r = top; r < floor; r++) {
        const t = previousRow > row ? clamp01((previousRow - r) / (previousRow - row)) : 1;
        const i = r * cols + c;
        for (let j = 0; j < 3; j++) pixels[i * 3 + j] = from[j] + (now[j] - from[j]) * t;
        alpha[i] = 1;
        depth[i] = water ? -z : z;
        woods[i] = wooded;
      }
      if (top > 0) alpha[(top - 1) * cols + c] = top - row;
      floor = Math.min(floor, top);
      previous = water ? [] : now;
      previousRow = row;
    }
    // Colour above the skyline too, so strokes and smoothing do not pull in black.
    for (let r = floor - 1; r >= 0; r--)
      for (let j = 0; j < 3; j++) pixels[(r * cols + c) * 3 + j] = pixels[(floor * cols + c) * 3 + j];
  }

  // The lake mirrors what stands behind it, smoothed downward and broken by a breath of wind, and
  // shows more of its own colour toward the viewer.
  const deep = mix(lit(winter ? '#86aecb' : '#2f86ad'), palette.upper, 0.3 + 0.3 * night);
  const overhead = mix(palette.lower, palette.horizon, 0.25 + 0.4 * (1 - day));
  for (let c = 0; c < cols; c++) {
    let shore = -1;
    for (let r = 1; r < rows; r++) {
      const i = r * cols + c;
      if (depth[i] >= 0) {
        shore = -1;
        continue;
      }
      if (shore < 0) shore = r;
      const below = r - shore;
      const nearness = clamp01(below / (rows * 0.26));
      const wave = (mottle(c / 30 + 7, r / 2.6) - 0.5) * (2 + 9 * nearness);
      const seen = [0, 0, 0];
      // Long, soft reflections: several points up the far slope for each one on the water.
      for (let s = 0; s < 6; s++) {
        const mirror = Math.round(shore - 1 - below * (0.95 + 0.09 * s) + wave * 0.5);
        const across = Math.max(0, Math.min(cols - 1, Math.round(c + wave * (0.6 + 0.3 * s))));
        const source = mirror * cols + across;
        const there = mirror > 0 && depth[source] > 0;
        for (let j = 0; j < 3; j++) seen[j] += (there ? pixels[source * 3 + j] : overhead[j]) / 6;
      }
      // Light level strokes where the wind touches the water.
      const breeze = step(0.6, 0.72, mottle(c / 44 + 3, r / 1.7 + 40)) * (0.1 + 0.22 * nearness);
      const edge = 0.42 * Math.exp(-below * 0.7);
      for (let j = 0; j < 3; j++) {
        let v = seen[j] + (overhead[j] - seen[j]) * 0.4;
        v += (deep[j] - v) * (0.16 + 0.42 * nearness);
        v += (sheen[j] - v) * Math.max(breeze, edge) * (0.45 + 0.55 * day);
        pixels[i * 3 + j] = v;
      }
    }
  }

  const strokes = soften(gather(pixels, cols, rows, 2), cols, rows);
  const sheet = createScratchCanvas(cols, rows);
  const brush2d = sheet && context2d(sheet);
  if (sheet && brush2d) {
    const image = brush2d.createImageData(cols, rows);
    for (let i = 0; i < cols * rows; i++) {
      for (let j = 0; j < 3; j++) image.data[i * 4 + j] = strokes[i * 3 + j];
      image.data[i * 4 + 3] = alpha[i] * 255;
    }
    brush2d.putImageData(image, 0, 0);
    // Behind the range the air deepens a little, so that lit snow stands out from a pale horizon.
    const behind = ctx.createLinearGradient(0, horizonY, 0, horizonY + ground * 0.24);
    const blue = mix(palette.lower, palette.upper, 0.3);
    behind.addColorStop(0, css(blue, 0));
    behind.addColorStop(1, css(blue, 0.46 * day));
    ctx.fillStyle = behind;
    ctx.fillRect(0, horizonY + 1, width, ground);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(sheet, 0, horizonY + 1, cols * px, rows * px);
  }

  // Trees, from the far woods to the near shore, each as tall as its distance makes it.
  const random = seededRandom(seed + 311);
  const taken = new Float32Array(cols);
  const TALL = 0.085;
  for (let r = 1; r < rows; r++)
    for (let c = 0; c < cols; c++) {
      const i = r * cols + c;
      if (woods[i] < 0.35 || depth[i] <= 0 || taken[c] > r) continue;
      if (random() > 0.34 * woods[i]) continue;
      const z = depth[i];
      const tall = (TALL / z) * focal * lift * (0.65 + random() * 0.75);
      const reach = Math.max(1, Math.round(tall * 0.2));
      for (let k = Math.max(0, c - reach); k <= Math.min(cols - 1, c + reach); k++)
        taken[k] = r + tall * 0.34;
      const x = c * px,
        y = horizonY + 1 + r * px;
      const h = Math.min(tall * px, y - horizonY - 2);
      if (h < 2) continue;
      const mist = 0.8 * (1 - Math.exp(-Math.max(0, z - 2) * 0.1));
      const pick = random();
      const leafy = h > 12 * unit && pick < (season === 'autumn' ? 0.3 : 0.14);
      const tones = distantTrees(leafy ? (pick < 0.05 ? accents : trees) : firs, air, mist);
      if (leafy) crown(ctx, x, y, h * 0.8, 'round', tones, plants, random);
      else crown(ctx, x, y, h, 'fir', tones, plants, random);
    }

  mist(ctx, horizonY + rows * px * 0.4, width, haze, 0.1 + 0.14 * (1 - day), 60 * unit);

  // Where the picture ends before the lake, wooded foothills stand in front of the range instead,
  // the nearer ones lower and darker, with the damp air of the valley lying between them.
  const shallow = step(0.34, 0.27, rows / cols);
  if (shallow > 0) {
    const wild = seededRandom(seed + 331);
    const rise = noise1(seed + 47);
    [
      { at: 0.62, swell: 0.34, tall: 15, veil: 0.44 },
      { at: 0.78, swell: 0.26, tall: 24, veil: 0.14 },
    ].forEach(({ at, swell, tall, veil }, layer) => {
      const crestAt = (x: number) =>
        horizonY +
        ground *
          (at +
            swell *
              ((rise((x / width) * 2.3 + layer * 19 + 3) - 0.5) * 1.5 +
                (rise((x / width) * 7 + layer * 31) - 0.5) * 0.5));
      const cover = mix(shadeOf(lit(paints.forest), 0.34), air, veil);
      const slope = ctx.createLinearGradient(
        0,
        horizonY + ground * (at - swell),
        0,
        horizonY + ground * (at + 0.22),
      );
      slope.addColorStop(0, css(cover, shallow));
      slope.addColorStop(1, css(mix(cover, mix(haze, air, 0.5), 0.26), shallow));
      ctx.beginPath();
      ctx.moveTo(-10, height + 10);
      for (let x = -10; x <= width + 10; x += 8) ctx.lineTo(x, crestAt(x));
      ctx.lineTo(width + 10, height + 10);
      ctx.closePath();
      ctx.fillStyle = slope;
      ctx.fill();
      ctx.save();
      ctx.globalAlpha *= shallow;
      // Firs in loose ranks down the slope, the farthest first.
      const tones = distantTrees(firs, air, veil),
        warm = distantTrees(trees, air, veil);
      for (let rank = 0; rank < 5; rank++)
        for (let x = -20 + wild() * 14; x < width + 20; x += tall * unit * (0.22 + wild() * 0.4)) {
          const h = tall * unit * (0.62 + wild() * 0.62) * (1 + rank * 0.12);
          const y = crestAt(x) + (rank * 0.62 + wild() * 0.4) * tall * unit;
          // Clearings: stands of trees with turf between them.
          const stand = rise((x / width) * 5 + rank * 1.7 + layer * 11);
          const leafy = wild() < (season === 'autumn' ? 0.16 : 0.08);
          if (rank > 0 && stand < 0.36) continue;
          if (leafy) crown(ctx, x, y, h * 0.75, 'round', warm, plants, wild);
          else crown(ctx, x, y, h, 'fir', tones, plants, wild);
        }
      ctx.restore();
      mist(ctx, horizonY + ground * (at + 0.1), width, haze, 0.16 * shallow, 30 * unit);
    });
  }

  if (ground < 150 * unit) return;
  const roll = noise1(seed + 37);
  const crest: Point[] = [];
  for (let x = -24; x <= width + 24; x += 8) {
    const t = x / width;
    const bank = side < 0 ? 1 - t : t;
    crest.push({
      x,
      y:
        horizonY +
        ground *
          (0.9 - 0.13 * step(0.55, 1, bank) - 0.035 * step(0.4, 0, bank) + lerp(-0.02, 0.02, roll(t * 5))),
    });
  }
  paintMeadow(scene, haze, land, crest, side, 'firs');
}
