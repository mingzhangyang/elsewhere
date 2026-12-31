import type { PlantLight, TreeColours } from './foliage';
import type { LandScene } from './landscape';
import { type Point, type Rgb, clamp01, deepen, hex, lerp, mix } from './paint';
import type { LandscapeSeason } from './seasons';

/**
 * What the season gives the land to wear, and the light all of it is seen in: white by day, gold
 * under a low Sun, the palette's own light through twilight and at night. Hills, fields, forests and
 * snow take their colours from here, so one painting has one light.
 */

export interface SeasonPaints {
  turf: string;
  near: string;
  crops: string[];
  leaf: [dark: string, mid: string, light: string];
  /** A second foliage colour that some of the smaller trees take. */
  accent: [dark: string, mid: string, light: string];
  flowers: string[];
  /** Bare rock, the rubble below it, and the woods seen from afar. */
  rock: string;
  scree: string;
  forest: string;
}

const PAINTS: Record<LandscapeSeason, SeasonPaints> = {
  spring: {
    turf: '#9cc266',
    near: '#7fae52',
    crops: ['#a9cc72', '#ecd75c', '#8dba62', '#c6d98c', '#c9a883', '#b7d480'],
    leaf: ['#4d7a42', '#86b254', '#d3e58a'],
    accent: ['#b07f8c', '#e8b6c0', '#fbe6e6'],
    flowers: ['#ffffff', '#f6c5d2', '#f7dc62'],
    rock: '#a3968f',
    scree: '#bfae98',
    forest: '#4c8058',
  },
  summer: {
    turf: '#84b152',
    near: '#5f9441',
    crops: ['#8fb95a', '#e6cc74', '#77a84c', '#b5c866', '#dcb95e', '#9cc065'],
    leaf: ['#2f5f38', '#5b9244', '#bcd768'],
    accent: ['#3c6a4e', '#6f9f5c', '#c9dc84'],
    flowers: ['#e2523c', '#ffffff', '#6f8fd8'],
    rock: '#a69788',
    scree: '#c4ad8a',
    forest: '#3f7550',
  },
  autumn: {
    turf: '#c0a75a',
    near: '#a08842',
    crops: ['#cbb062', '#d99c48', '#a9a052', '#e0c680', '#b8784a', '#bfae66'],
    leaf: ['#7c3f22', '#c9702c', '#f2b24c'],
    accent: ['#8a6a24', '#d3a236', '#f6dc78'],
    flowers: ['#c78a4c', '#efe0b8'],
    rock: '#a89284',
    scree: '#bf9f7c',
    forest: '#5c7048',
  },
  winter: {
    turf: '#e9eff5',
    near: '#eef3f8',
    crops: ['#f1f5f9', '#dde7f0', '#e6edf4', '#d3dfea', '#e9e6e0', '#f4f7fa'],
    leaf: ['#4d5a5c', '#75857c', '#aab8ac'],
    accent: ['#4d5a5c', '#75857c', '#aab8ac'],
    flowers: [],
    rock: '#83858f',
    scree: '#e4eaf1',
    forest: '#5a7672',
  },
};

/** The point of a crest nearest to x. */
export const at = (points: Point[], x: number) =>
  points.reduce((best, p) => (Math.abs(p.x - x) < Math.abs(best.x - x) ? p : best));

/** Height of a crest at any x, between its points. */
export function heightOf(points: Point[]) {
  const step = points.length > 1 ? points[1].x - points[0].x : 1;
  return (x: number) => {
    const f = Math.max(0, Math.min(points.length - 1.001, (x - points[0].x) / step));
    const i = Math.floor(f);
    return lerp(points[i].y, points[Math.min(points.length - 1, i + 1)].y, f - i);
  };
}

export interface LandLight {
  paints: SeasonPaints;
  winter: boolean;
  /** A local colour as it is seen: in the scene's light, with `air` (0 to 1) in front of it. */
  lit: (colour: string | Rgb, air?: number) => Rgb;
  /** The same colour in shade. Snow is shaded blue, everything else toward the painting's dark. */
  shadeOf: (colour: Rgb, amount: number) => Rgb;
  /** Snow in this light, or null outside winter. */
  snow: Rgb | null;
  trees: TreeColours;
  accents: TreeColours;
  firs: TreeColours;
  plants: PlantLight;
}

/** The light on the land of this scene; `far` is the colour distance goes to. */
export function landLight(scene: LandScene, far: Rgb): LandLight {
  const { palette, day, season, lightX, lightStrength } = scene;
  const paints = PAINTS[season];
  const winter = season === 'winter';
  const warm = clamp01(1 - Math.abs(scene.sky.sunAltitude - 3) / 11);
  const ambient = winter ? mix(palette.landLight, hex('#eef4ff'), 0.3) : palette.landLight;
  const lamp = mix(ambient, mix(hex('#fffdf6'), hex('#ffdca0'), warm), day * 0.96);
  // What the shade takes its colour from: the land by default, the sky on snow.
  const cast = winter ? mix(palette.cloudShadow, palette.landMid, 0.3 * (1 - day)) : palette.landMid;
  const snowAir = mix(far, palette.cloudShadow, 0.35);
  const lit = (colour: string | Rgb, air = 0): Rgb => {
    const c = typeof colour === 'string' ? hex(colour) : colour;
    const seen = c.map((v, i) => (v * lamp[i]) / 255) as Rgb;
    return mix(mix(seen, cast, 0.08 + (winter ? 0.16 : 0.42) * (1 - day)), winter ? snowAir : far, air);
  };
  const shadeOf = (c: Rgb, amount: number) =>
    winter ? mix(c, deepen(cast, 0.12), amount * 0.95) : deepen(c, amount);

  const treeTones = (leaf: SeasonPaints['leaf']): TreeColours => ({
    dark: deepen(lit(leaf[0]), 0.1 + 0.12 * (1 - day)),
    mid: lit(leaf[1]),
    light: mix(lit(leaf[2]), palette.leafLight, 0.18),
    bark: deepen(lit(winter ? '#6d5a50' : '#6a4a36'), 0.2),
  });
  const trees = treeTones(paints.leaf);
  const accents = treeTones(paints.accent);
  const firs: TreeColours = {
    dark: deepen(lit('#2f5146'), 0.12),
    mid: lit('#4f7a5c'),
    light: lit('#8fae7c'),
    bark: trees.bark,
  };
  const snow = winter ? lit('#f7fafd') : null;
  const plants: PlantLight = { lightX, lightStrength, bare: winter, snow };

  return { paints, winter, lit, shadeOf, snow, trees, accents, firs, plants };
}
