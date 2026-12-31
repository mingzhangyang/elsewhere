import { seededRandom } from '../lib/random';
import { broadleaf, crown, flowers, grass } from './foliage';
import { type LandLight, at, heightOf } from './landLight';
import { type LandScene, landLayer, mist } from './landscape';
import { type Point, type Rgb, TAU, css, mark, mix } from './paint';

/**
 * The nearest ground of the illustrated land, below `meadow`: longer grass in drifts, one broad tree
 * (or a few old firs, in the mountains) at the side, flowers of the season and a few seed heads at the very front.
 */
export function paintMeadow(
  scene: LandScene,
  haze: Rgb,
  land: LandLight,
  meadow: Point[],
  side: number,
  stand: 'broadleaf' | 'firs' = 'broadleaf',
) {
  const { ctx, width, height, unit, horizonY, palette, day, seed, season, lightX, lightStrength } = scene;
  const { paints, winter, lit, shadeOf, trees, accents, firs, plants } = land;
  const brush = seededRandom(seed + 73);
  const near = lit(paints.near);
  mist(ctx, Math.min(...meadow.map((p) => p.y)) + 10 * unit, width, haze, 0.16 + 0.1 * (1 - day), 60 * unit);
  landLayer(
    scene,
    meadow,
    {
      crest: mix(near, palette.landLight, winter ? 0.06 : 0.12 + 0.2 * lightStrength * day),
      body: shadeOf(near, winter ? 0.16 : 0.3),
      light: mix(lit(paints.turf), palette.landLight, winter ? 0.1 : 0.45),
      shade: shadeOf(near, 0.46),
      depth: 38 * unit,
      lightAlpha: 0.7 * lightStrength,
      marks: 150,
    },
    brush,
  );
  const visible = meadow.filter((p) => p.y < height + 10 * unit && p.x > -30 && p.x < width + 30);
  if (visible.length < 3) return;
  const random = seededRandom(seed + 31);
  const topAt = heightOf(meadow);
  /** Places over the meadow, sorted from its crest to the viewer, larger as they come nearer. */
  const scatter = (count: number, from: number, to: number, size: number) => {
    const spots: (Point & { size: number })[] = [];
    for (let i = 0; i < count; i++) {
      const x = random() * width;
      const top = topAt(x);
      const t = from + (to - from) * random();
      const y = top + (height + 6 * unit - top) * t;
      if (y > height + 20 * unit) continue;
      spots.push({ x, y, size: size * (0.5 + 0.9 * t) * (0.7 + random() * 0.6) * unit });
    }
    return spots.sort((a, b) => a.y - b.y);
  };
  // Drifts of longer grass and shade across the slope.
  const patches = scatter(26, 0.05, 0.95, 44);
  for (const p of patches) {
    ctx.fillStyle = css(random() < 0.5 ? shadeOf(near, 0.36) : mix(near, palette.landLight, 0.4), 0.13);
    ctx.beginPath();
    mark(ctx, p.x, p.y, p.size * 4.2, p.size * 0.32, (random() - 0.5) * 0.1, 0);
    ctx.fill();
  }
  const blades = winter ? lit('#a08f72') : mix(near, lit(paints.leaf[1]), 0.4);
  const bladesLit = winter ? lit('#d9c9a4') : mix(lit(paints.turf), palette.leafLight, 0.45);
  const tuft = (spots: (Point & { size: number })[]) =>
    grass(ctx, spots, shadeOf(blades, 0.26), bladesLit, lightX, lightStrength, random);
  // A fringe along the crest, then looser tufts down the slope.
  tuft(
    visible
      .filter(() => random() < (winter ? 0.22 : 0.62))
      .map((p) => ({ x: p.x, y: p.y + 3 * unit, size: (7 + random() * random() * 18) * unit })),
  );
  tuft(scatter(winter ? 16 : 60, 0.06, 0.6, 15));

  if (stand === 'firs') paintFirs();
  else paintTree();
  // Flowers in drifts of one kind each, then the tallest grass at the very front.
  for (const colour of paints.flowers) {
    const heads: (Point & { size: number })[] = [];
    for (let drift = 0; drift < 3; drift++) {
      const cx = random() * width;
      for (let i = 0; i < 13; i++) {
        const x = cx + (random() + random() - 1) * 130 * unit;
        const top = topAt(x);
        const t = 0.12 + random() * 0.8;
        const y = top + (height - top) * t;
        if (y > horizonY + 12 * unit) heads.push({ x, y, size: (1.7 + 2.6 * t) * unit });
      }
    }
    flowers(
      ctx,
      heads.sort((a, b) => a.y - b.y),
      lit(colour),
      shadeOf(blades, 0.2),
      random,
    );
  }
  tuft(scatter(winter ? 14 : 44, 0.55, 1.02, 27));
  // Seed heads nodding over the front.
  const reeds = seededRandom(seed + 35);
  const reed = shadeOf(winter ? lit('#8d7a5c') : mix(near, lit('#c9b06c'), 0.4), 0.2);
  ctx.strokeStyle = css(reed);
  ctx.fillStyle = css(mix(reed, lit(winter ? '#cdbb96' : '#e6d596'), 0.4 + 0.3 * lightStrength));
  ctx.lineCap = 'round';
  for (let i = 0; i < 12; i++) {
    const x = reeds() * width;
    const y = Math.min(height + 4 * unit, topAt(x) + (0.3 + reeds() * 0.7) * (height - topAt(x)));
    const h = (26 + reeds() * 40) * unit;
    if (y - h < horizonY + 4 * unit) continue;
    const lean = (reeds() - 0.4) * h * 0.4;
    ctx.lineWidth = 1.2 * unit;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + lean * 0.2, y - h * 0.6, x + lean, y - h);
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(x + lean, y - h, 1.9 * unit, 6 * unit, lean / h, 0, TAU);
    ctx.fill();
  }

  /** A few old firs of different heights, the tallest standing furthest out. */
  function paintFirs() {
    const wild = seededRandom(seed + 46);
    const middle = side < 0 ? 0.1 : 0.9;
    const group = [
      [0.012, 0.62],
      [-0.075, 0.84],
      [0.07, 1],
      [-0.012, 1.12],
      [-0.12, 0.46],
    ].map(([dx, size]) => {
      const x = width * (middle - side * (dx + (wild() - 0.5) * 0.02));
      const y = topAt(x) + (6 + wild() * 16) * unit;
      return { x, y, h: Math.min(y - horizonY - 8 * unit, 262 * unit * size * (0.9 + wild() * 0.2)) };
    });
    for (const { x, y, h } of group.sort((a, b) => a.y - b.y)) {
      if (h < 30 * unit) continue;
      ctx.fillStyle = css(shadeOf(near, 0.62), 0.3);
      ctx.beginPath();
      ctx.ellipse(x - lightX * h * 0.16, y + 2 * unit, h * 0.26, h * 0.028, 0, 0, TAU);
      ctx.fill();
      crown(ctx, x, y, h, 'fir', firs, plants, wild);
    }
  }

  function paintTree() {
    const spot = at(visible, width * (side < 0 ? 0.15 : 0.85));
    const base = spot.y + Math.min(18 * unit, (height - spot.y) * 0.2);
    const treeHeight = Math.min(base - horizonY - 8 * unit, 330 * unit);
    if (treeHeight > 60 * unit) {
      ctx.fillStyle = css(shadeOf(near, 0.62), 0.34);
      ctx.beginPath();
      for (const [dx, w, h] of [
        [0.2, 0.44, 0.05],
        [0.42, 0.3, 0.032],
        [0, 0.24, 0.035],
      ])
        ctx.ellipse(
          spot.x - lightX * treeHeight * dx,
          base + 3 * unit,
          treeHeight * w,
          treeHeight * h,
          0,
          0,
          TAU,
        );
      ctx.fill();
      broadleaf(ctx, spot.x, base, treeHeight, trees, plants, seededRandom(seed + 43));
      if (season === 'autumn' || season === 'spring') {
        // Fallen leaves, or petals, under it.
        const fallen = seededRandom(seed + 44);
        for (const tone of season === 'autumn' ? [trees.light, trees.mid] : [accents.light]) {
          ctx.fillStyle = css(tone, 0.8);
          ctx.beginPath();
          for (let i = 0; i < 46; i++) {
            const x = spot.x + (fallen() + fallen() - 1) * treeHeight * 0.62;
            const y = Math.max(topAt(x) + 3 * unit, base + (fallen() - 0.3) * treeHeight * 0.16);
            ctx.moveTo(x + 2 * unit, y);
            ctx.ellipse(x, y, 2 * unit, 1.1 * unit, fallen() * 3, 0, TAU);
          }
          ctx.fill();
        }
      }
    }
  }
}
