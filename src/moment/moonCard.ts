import { requireNamespace, type I18n, type MomentMessages } from '../i18n';
import { placeLabel } from '../i18n/names';
import { isDeviceLocation } from '../lib/locations';
import type { MomentSnapshot } from '../lib/moment';
import { labelFontReady } from '../renderer/labelFont';
import { PAPER } from '../../packages/sky-engine/src/moment/paintFinish';
import { moonCardWidth } from './moonCardLayout';
import { drawMoonPortrait, type MoonPortraitSettings } from './moonPortrait';
import { FONT, wrap } from './postcard';

/** Text describes the frozen observer/time, never the live clock or exact device coordinates. */
export function moonCardText(
  snapshot: MomentSnapshot,
  settings: MoonPortraitSettings,
  i18n: I18n,
  site: string,
  moment: MomentMessages = requireNamespace('moment', i18n.locale),
) {
  const { m } = i18n;
  const { moon: copy, postcard } = moment;
  const { location, instant, sky } = snapshot;
  const { moon } = sky;
  const place = isDeviceLocation(location)
    ? { name: postcard.devicePlace, country: '' }
    : placeLabel(location, i18n);
  const zone = location.timezone;
  const when = postcard.when({
    date: m.f.date(instant, zone),
    time: m.f.time(instant, zone),
    zone: m.f.zone(zone, instant),
  });
  return {
    title: place.name,
    when: [place.country, when].filter(Boolean).join(' · '),
    phase: postcard.moon({
      phase: m.phases[moon.phase],
      illumination: moon.illumination * 100,
      up: moon.visible,
    }),
    facts:
      `${copy.distance} ≈ ${m.f.number(Math.round(moon.distanceKm / 100) * 100)} ${copy.km}` +
      ` · ${m.objects.altitude} ${m.f.number(moon.altitude, 1)}°`,
    credit: `${settings.orientation === 'observer' ? copy.observer : copy.northUp} · ${copy.credit}`,
    site,
  };
}

interface MoonCardInput {
  snapshot: MomentSnapshot;
  size: number;
  settings: MoonPortraitSettings;
  i18n: I18n;
  /** On-demand moment copy for `i18n.locale`; load it with `loadNamespace('moment')` first. */
  moment: MomentMessages;
  site: string;
  signal?: AbortSignal;
}

const WIDTH = 1200;
const PAD = 48;

/**
 * The share-only 4:5 Moon card. The selected size is the long edge, keeping the
 * 4096px canvas limit while fitting the paper information panel into the card.
 * The inspector thumbnail and SDK still render a bare Moon.
 */
export async function drawMoonCard({
  snapshot,
  size,
  settings,
  i18n,
  moment,
  site,
  signal,
}: MoonCardInput): Promise<HTMLCanvasElement> {
  const text = moonCardText(snapshot, settings, i18n, site, moment);
  await labelFontReady(Object.values(text).join(' '));
  if (signal?.aborted) throw new Error('Moon card cancelled.');
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D is unavailable.');

  const ink = '#1d2433',
    soft = '#4a5468',
    faint = '#6b7385';
  const lines = [
    { text: text.title, size: 48, weight: 700, colour: ink, gap: 8 },
    { text: text.when, size: 26, weight: 500, colour: soft, gap: 18 },
    { text: text.phase, size: 32, weight: 700, colour: ink, gap: 8 },
    { text: text.facts, size: 26, weight: 500, colour: ink, gap: 16 },
    { text: text.credit, size: 20, weight: 400, colour: faint, gap: 8 },
    { text: text.site, size: 18, weight: 600, colour: faint, gap: 0 },
  ].map((line) => {
    ctx.font = `${line.weight} ${line.size}px ${FONT}`;
    return { ...line, rows: wrap(ctx, line.text, WIDTH - PAD * 2) };
  });
  const panelHeight =
    PAD * 2 + lines.reduce((sum, line) => sum + line.rows.length * line.size * 1.3 + line.gap, 0);
  const height = size;
  const width = moonCardWidth(height);
  const scale = width / WIDTH;
  // Long localized place/time labels can wrap. Preserve at least 58% for the Moon
  // and fit the complete measured panel into the remaining space.
  const moonHeight = Math.max(Math.round(height * 0.58), height - Math.ceil(panelHeight * scale));
  const panelScale = Math.min(scale, (height - moonHeight) / panelHeight);
  // Keep the Moon centered with breathing room above and below, without changing
  // the SDK's bare portrait or resampling the lunar texture.
  const portraitSize = Math.round(Math.min(width, moonHeight) * 0.88);
  const top = Math.round((moonHeight - portraitSize) / 2);
  const portrait = await drawMoonPortrait(snapshot, portraitSize, settings, signal);
  try {
    if (signal?.aborted) throw new Error('Moon card cancelled.');
    canvas.width = width;
    canvas.height = height;
    if (settings.background !== 'transparent') {
      // The SDK's corner is the selected solid background; extend it over the
      // entire lunar panel so the inset never introduces transparent seams.
      ctx.drawImage(portrait, 0, 0, 1, 1, 0, 0, width, moonHeight);
    }
    ctx.drawImage(portrait, Math.round((width - portraitSize) / 2), top);
  } finally {
    // Release the temporary high-resolution lunar raster before PNG encoding.
    portrait.width = portrait.height = 1;
  }
  ctx.fillStyle = PAPER;
  ctx.fillRect(0, moonHeight, width, height - moonHeight);
  ctx.translate((width - WIDTH * panelScale) / 2, moonHeight);
  ctx.scale(panelScale, panelScale);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  let y = PAD;
  for (const line of lines) {
    ctx.font = `${line.weight} ${line.size}px ${FONT}`;
    ctx.fillStyle = line.colour;
    for (const row of line.rows) {
      ctx.fillText(row, PAD, y, WIDTH - PAD * 2);
      y += line.size * 1.3;
    }
    y += line.gap;
  }
  return canvas;
}
