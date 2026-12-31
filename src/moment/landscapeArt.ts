import { landscapeLight, type LandscapeSeason } from '@orangely/sky-engine/internal/moment/seasons';

const assets = import.meta.glob<string>('../assets/{valley,coast}/*.webp', {
  eager: true,
  import: 'default',
});

export { landscapeLight } from '@orangely/sky-engine/internal/moment/seasons';

export async function loadLandscapeArt(
  scene: 'mountains' | 'sea',
  season: LandscapeSeason,
  altitude: number,
  azimuth: number,
) {
  const image = new Image();
  const folder = { mountains: 'valley', sea: 'coast' }[scene];
  const light = landscapeLight(altitude, azimuth);
  image.src = assets[`../assets/${folder}/${season}-${light}.webp`];
  await image.decode();
  return image;
}
