import type { I18n, MomentMessages } from '../i18n';
import type { MomentSnapshot } from '../lib/moment';
import type { SkyCapture } from '../renderer/createSkyRenderer';
import { angularDiameter, findSkyObject } from '../lib/exploration';
import { objectName, keepsakePlaceLabel } from '../i18n/names';
import { weatherDescription } from '../lib/weatherText';
import { createCoverProjection } from '@orangely/sky-engine/internal/moment/projection';
import { lettering, type ToCanvas } from '@orangely/sky-engine/internal/moment/illustration';
import { paintIllustrationPanel } from '@orangely/sky-engine/internal/moment/panel';
import { paintFinish, PAPER } from '@orangely/sky-engine/internal/moment/paintFinish';
import {
  HORIZON_STEP,
  horizonAltitude,
  type HorizonVariant,
  type IllustrationStyle,
} from '@orangely/sky-engine/internal/moment/scenery';

/**
 * The keepsake image of a sky moment (ROADMAP phase 3 prototype), composed on a 2D canvas: the sky
 * (captured from the renderer, or illustrated from the same snapshot), the target ring and compass
 * the screen shows as HTML, then a light panel with the place, local time, Moon phase, conditions,
 * where the conditions come from and the data attributions (principle 3). Only the place name is
 * printed, never coordinates (principle 4). Worded in the language shown when it is drawn.
 */

export type MomentStyle = 'realistic' | 'illustrated';
export const MOMENT_STYLES: MomentStyle[] = ['realistic', 'illustrated'];

/**
 * The nocturne, a painting of the illustrated style for twilight and night, is offered once the
 * Sun is this far below the horizon.
 */
export const NOCTURNE_SUN_LIMIT = -4;
export const nocturneAvailable = (sunAltitude: number) => sunAltitude <= NOCTURNE_SUN_LIMIT;

export interface PostcardInput {
  snapshot: MomentSnapshot;
  style: MomentStyle;
  /** How an illustrated image is painted: watercolour (default) or the nocturne. */
  painting?: IllustrationStyle;
  horizon: HorizonVariant;
  /** The renderer's frame, captured with the ridge drawn only for the ridge variant. Realistic only. */
  capture: SkyCapture | null;
  i18n: I18n;
  /** On-demand moment copy for `i18n.locale`; load it with `loadNamespace('moment')` first. */
  moment: MomentMessages;
  /** The site's address, printed small in the corner. */
  site: string;
}

export const POSTCARD_WIDTH = 1200;
export const FONT =
  '"Segoe UI", ui-sans-serif, system-ui, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans CJK SC", "Noto Sans SC", sans-serif';
const PAD = 56;

/** Height of the sky area for a view `aspect` wide over high: as tall as the view, within limits. */
export function skyHeight(aspect: number): number {
  return Math.round(Math.min(1500, Math.max(800, POSTCARD_WIDTH / aspect)));
}

/** CJK/fullwidth tokenization, compiled once rather than per line. U+3000–303F lies within U+2E80–9FFF. */
const CLOSING = '\u3001\u3002\u300b\u300d\u300f\u3011\uff01\uff09\uff0c\uff1a\uff1b\uff1f\u201d\u2019';
const WRAP_TOKENS = new RegExp(
  // A closing mark stays with the character before it: no line may begin with one.
  `[\\u2e80-\\u9fff\\uff00-\\uffef][${CLOSING}]*|[^\\s\\u2e80-\\u9fff\\uff00-\\uffef]+[${CLOSING}]*|\\s+`,
  'g',
);

/** Splits text into lines no wider than `width`, between words or, in Chinese, between characters. */
export function wrap(ctx: CanvasRenderingContext2D, text: string, width: number): string[] {
  const tokens = text.match(WRAP_TOKENS) ?? [];
  const lines: string[] = [];
  let line = '';
  for (const token of tokens) {
    const next = line + token;
    if (line.trim() && ctx.measureText(next.trimEnd()).width > width && !/^\s+$/.test(token)) {
      lines.push(line.trimEnd());
      line = token.trimStart();
    } else line = next;
  }
  if (line.trim()) lines.push(line.trimEnd());
  return lines;
}

/** The face of the place name, as in the dialogs that lead to the image. */
export const DISPLAY_FONT = 'Georgia, "Songti SC", "Noto Serif CJK SC", serif';

interface TextStyle {
  size: number;
  weight: number;
  colour: string;
  /** Baseline to baseline, in font sizes. */
  leading?: number;
  font?: string;
}

const INK = '#1d2433',
  SOFT = '#4a5468',
  FAINT = '#6b7385',
  CLEAR = '#335b73';
const NAME: TextStyle = { size: 62, weight: 600, colour: INK, leading: 1.18, font: DISPLAY_FONT };
const COUNTRY: TextStyle = { size: 25, weight: 500, colour: SOFT };
const WHEN: TextStyle = { size: 28, weight: 600, colour: INK };
const BADGE: TextStyle = { size: 22, weight: 600, colour: CLEAR };
const FACT: TextStyle = { size: 25, weight: 500, colour: INK, leading: 1.42 };
const NOTE: TextStyle = { size: 18, weight: 400, colour: SOFT, leading: 1.5 };
const CREDIT: TextStyle = { size: 18, weight: 400, colour: FAINT, leading: 1.5 };
/** Between two facts: half of it on each side of the rule that parts them. */
const FACT_GAP = 56;

export function drawPostcard({
  snapshot,
  style,
  painting = 'watercolor',
  horizon,
  capture,
  i18n,
  moment,
  site,
}: PostcardInput): HTMLCanvasElement {
  const { m } = i18n;
  const copy = moment.postcard;
  const { sky, view, location, instant } = snapshot;
  const width = POSTCARD_WIDTH;
  const skyH = skyHeight(snapshot.aspect);
  // The view as it was on screen, scaled to cover the sky area and centered.
  const { coverW, coverH, left, top, toCanvas } = createCoverProjection(view, snapshot.aspect, width, skyH);

  // Text first, to size the panel.
  const place = keepsakePlaceLabel(location, i18n, copy.devicePlace);
  const zone = location.timezone;
  const heading = Math.round(view.heading) % 360;
  const direction = m.directions[Math.round(heading / 45) % 8];
  const subject = snapshot.subject;
  const subjectName =
    subject?.kind === 'object'
      ? objectName(subject.object, i18n)
      : subject
        ? m.patterns[subject.id]
        : undefined;
  const when =
    copy.when({
      date: m.f.date(instant, zone),
      time: m.f.time(instant, zone),
      zone: m.f.zone(zone, instant),
    }) + (style !== 'realistic' ? ` · ${copy.illustration}` : '');
  // Where to look, the Moon and the weather, side by side under the place and time.
  const facts = [
    subjectName
      ? copy.subject({ name: subjectName, direction, degrees: heading })
      : copy.facing({ direction, degrees: heading }),
    copy.moon({
      phase: m.phases[sky.moon.phase],
      illumination: sky.moon.illumination * 100,
      up: sky.moon.visible,
    }),
    snapshot.provenance.kind === 'none'
      ? copy.noWeather
      : copy.conditions({
          condition: weatherDescription(snapshot.weather.weatherCode, m),
          cloud: snapshot.weather.cloudCover,
        }),
  ];
  const note = copy.sentences([
    copy.provenance(snapshot.provenance),
    copy.method({ illustrated: style !== 'realistic' }),
    ...(style === 'illustrated' && painting === 'nocturne' ? [copy.nocturneMethod] : []),
  ]);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  let ctx = canvas.getContext('2d')!;
  const inner = width - PAD * 2;
  // The panel is laid out once to size it, then painted from the same list.
  const marks: ((c: CanvasRenderingContext2D, top: number) => void)[] = [];
  let panelY = PAD;
  const fontOf = ({ weight, size, font = FONT }: TextStyle) => `${weight} ${size}px ${font}`;
  const write = (text: string, type: TextStyle, x: number, from: number, wide: number) => {
    ctx.font = fontOf(type);
    const rows = wrap(ctx, text, wide);
    const pitch = type.size * (type.leading ?? 1.35);
    marks.push((c, top) => {
      c.font = fontOf(type);
      c.fillStyle = type.colour;
      rows.forEach((row, i) => c.fillText(row, x, top + from + i * pitch));
    });
    return rows.length * pitch;
  };
  const rule = (x0: number, y0: number, x1: number, y1: number) =>
    marks.push((c, top) => {
      c.strokeStyle = 'rgba(39,48,92,.24)';
      c.lineWidth = 1.5;
      c.beginPath();
      c.moveTo(x0, top + y0);
      c.lineTo(x1, top + y1);
      c.stroke();
    });
  // The clear-sky badge stands at the right of the name, or under the time beside a long name.
  const badge = snapshot.provenance.kind === 'clear' ? copy.clearSkyBadge : '';
  ctx.font = fontOf(BADGE);
  const badgeW = badge ? ctx.measureText(badge).width + 40 : 0;
  const badgeH = 44;
  ctx.font = fontOf(NAME);
  const beside = !!badge && ctx.measureText(place.name).width + badgeW + 32 <= inner;
  const drawBadge = (x: number, from: number) =>
    marks.push((c, top) => {
      c.strokeStyle = 'rgba(51,91,115,.55)';
      c.lineWidth = 1.5;
      c.beginPath();
      c.roundRect(x, top + from, badgeW, badgeH, badgeH / 2);
      c.stroke();
      c.font = fontOf(BADGE);
      c.fillStyle = BADGE.colour;
      c.fillText(badge, x + 20, top + from + (badgeH - BADGE.size) / 2);
    });
  if (beside) drawBadge(width - PAD - badgeW, panelY + 10);
  panelY += write(place.name, NAME, PAD, panelY, inner) + 2;
  if (place.country) panelY += write(place.country, COUNTRY, PAD, panelY, inner) + 14;
  panelY += write(when, WHEN, PAD, panelY, inner);
  if (badge && !beside) {
    drawBadge(PAD, panelY + 12);
    panelY += badgeH + 12;
  }
  panelY += 26;
  rule(PAD, panelY, width - PAD, panelY);
  panelY += 26;
  // On one line where they fit, sharing the space left over; otherwise wrapped in equal columns.
  ctx.font = fontOf(FACT);
  const natural = facts.map((fact) => Math.ceil(ctx.measureText(fact).width) + 1);
  const room = inner - FACT_GAP * (facts.length - 1);
  const spare = room - natural.reduce((sum, wide) => sum + wide, 0);
  const factW = natural.map((wide) => (spare >= 0 ? wide + spare / facts.length : room / facts.length));
  const factX = (i: number) => PAD + factW.slice(0, i).reduce((x, wide) => x + wide + FACT_GAP, 0);
  const factH = Math.max(...facts.map((fact, i) => write(fact, FACT, factX(i), panelY, factW[i])));
  for (let i = 1; i < facts.length; i++)
    rule(factX(i) - FACT_GAP / 2, panelY, factX(i) - FACT_GAP / 2, panelY + factH - 6);
  panelY += factH + 22;
  rule(PAD, panelY, width - PAD, panelY);
  panelY += 26;
  panelY += write(note, NOTE, PAD, panelY, inner) + 8;
  ctx.font = `600 18px ${FONT}`;
  const siteW = ctx.measureText(site).width;
  // The credit leaves room for the site's address at the end of its last line.
  panelY += write(copy.attribution, CREDIT, PAD, panelY, inner - siteW - 32);
  canvas.height = Math.ceil(skyH + panelY + PAD - 8);
  ctx = canvas.getContext('2d')!;

  // The sky.
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, width, skyH);
  ctx.clip();
  const unit = skyH / 1000;
  if (style === 'realistic' && capture) {
    ctx.drawImage(capture.image, left, top, coverW, coverH);
    if (horizon !== 'ridge') drawSilhouette(ctx, toCanvas, view.heading, horizon, sky.sunAltitude, skyH);
  } else {
    paintIllustrationPanel(ctx, width, skyH, snapshot, {
      style: painting,
      landscape: horizon,
      text: { object: (object) => objectName(object, i18n), pattern: (id) => m.patterns[id] },
      font: FONT,
    });
  }
  const painted = style !== 'realistic' || !capture;

  // The target ring, as the screen draws it over the subject.
  if (subject?.kind === 'object') {
    const object = findSkyObject(sky, subject.object.id);
    let ring: { x: number; y: number; r: number } | null = null;
    if (style === 'realistic' && capture?.target)
      ring = {
        x: left + capture.target.x * coverW,
        y: top + capture.target.y * coverH,
        r: capture.target.radius * coverH,
      };
    else if (object) {
      const p = toCanvas(object.altitude, object.azimuth);
      const disc = ((angularDiameter(object) / view.fov) * coverH) / 2;
      const drawn =
        style !== 'realistic' ? (object.kind === 'moon' ? 42 : object.kind === 'sun' ? 34 : 12) * unit : 0;
      if (p.front) ring = { x: p.x, y: p.y, r: Math.max(26 * unit, disc + 10 * unit, drawn + 12 * unit) };
    }
    if (ring && painted) {
      // Drawn by hand: two loose, slightly offset loops of soft chalk.
      ctx.strokeStyle = 'rgba(255,236,190,.85)';
      ctx.lineCap = 'round';
      for (const [dx, dy, grow, w] of [
        [0, 0, 1, 3.2],
        [1.5, -1, 1.08, 1.6],
      ]) {
        ctx.lineWidth = w * unit;
        ctx.beginPath();
        ctx.ellipse(
          ring.x + dx * unit,
          ring.y + dy * unit,
          ring.r * grow,
          ring.r * grow * 0.94,
          0.3,
          0.15,
          Math.PI * 2 + 0.45,
        );
        ctx.stroke();
      }
    } else if (ring) {
      ctx.strokeStyle = 'rgba(255,214,140,.95)';
      ctx.lineWidth = 3 * unit;
      ctx.beginPath();
      ctx.arc(ring.x, ring.y, ring.r, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  // The compass, as on screen; on a painting, a small paper disc ruled and lettered in ink.
  const inset = painted ? 82 : 74;
  const cx = width - inset,
    cy = inset;
  ctx.fillStyle = painted ? 'rgba(250,244,230,.9)' : 'rgba(8,15,28,.72)';
  ctx.beginPath();
  ctx.arc(cx, cy, 46, 0, Math.PI * 2);
  ctx.fill();
  if (painted) {
    ctx.strokeStyle = 'rgba(39,48,92,.55)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(cx, cy, 40.5, 0.1, Math.PI * 2 + 0.25);
    ctx.stroke();
  }
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate((-heading * Math.PI) / 180);
  ctx.fillStyle = painted ? '#d85a40' : '#ff9f7a';
  ctx.beginPath();
  ctx.moveTo(0, -45);
  ctx.lineTo(7, -35);
  ctx.lineTo(-7, -35);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  ctx.fillStyle = painted ? '#27305c' : '#eef5fc';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = painted ? lettering(direction, 23, FONT, 700) : `700 22px ${FONT}`;
  ctx.fillText(direction, cx, cy - 5);
  ctx.font = painted ? lettering(`${heading}°`, 15, FONT, 600) : `500 15px ${FONT}`;
  ctx.fillText(`${heading}°`, cx, cy + 17);
  ctx.restore();

  // The panel; under a painted sky, the same sheet of paper the sky is painted on.
  ctx.fillStyle = PAPER;
  ctx.fillRect(0, skyH, width, canvas.height - skyH);
  if (painted) paintFinish(ctx, 0, skyH, width, canvas.height - skyH, 7, false);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  for (const mark of marks) mark(ctx, skyH);
  ctx.font = `600 18px ${FONT}`;
  ctx.fillStyle = FAINT;
  ctx.textAlign = 'right';
  ctx.fillText(site, width - PAD, skyH + panelY - CREDIT.size * (CREDIT.leading ?? 1));
  return canvas;
}

/** A scenery silhouette over the realistic sky: near black at night, a dark grey-green by day. */
function drawSilhouette(
  ctx: CanvasRenderingContext2D,
  toCanvas: ToCanvas,
  heading: number,
  horizon: HorizonVariant,
  sunAltitude: number,
  height: number,
) {
  const day = Math.min(1, Math.max(0, (sunAltitude + 8) / 14));
  const shade = (night: number[], noon: number[]) =>
    `rgb(${night.map((v, i) => Math.round(v + (noon[i] - v) * day)).join(',')})`;
  const edge: { x: number; y: number }[] = [];
  for (let az = heading - 100; az <= heading + 100; az += HORIZON_STEP[horizon] / 5) {
    const p = toCanvas(horizonAltitude(horizon, az), az);
    if (p.front) edge.push(p);
  }
  if (edge.length < 2) return;
  ctx.fillStyle = horizon === 'sea' ? shade([6, 14, 28], [46, 92, 128]) : shade([5, 8, 13], [40, 52, 50]);
  ctx.beginPath();
  ctx.moveTo(edge[0].x, height + 10);
  for (const p of edge) ctx.lineTo(p.x, p.y);
  ctx.lineTo(edge[edge.length - 1].x, height + 10);
  ctx.closePath();
  ctx.fill();
}
