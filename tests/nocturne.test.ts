import { describe, expect, it } from 'vitest';
import { renderIllustration } from '@orangely/sky-engine/internal/render';
import { createProjection } from '@orangely/sky-engine/internal/moment/projection';
import { calculateSky } from '@orangely/sky-engine/internal/domain/astronomy';
import { defaultWeatherValues } from '../src/domain/weather';
import { starVisibilityFactors } from '@orangely/sky-engine/internal/domain/starVisibility';
import type { MomentSnapshot } from '../src/lib/moment';
import {
  drawNocturne,
  NOCTURNE_ROOF_TOP,
  nocturnePalette,
} from '@orangely/sky-engine/internal/moment/nocturne';
import { paintIllustrationPanel } from '@orangely/sky-engine/internal/moment/panel';
import { ILLUSTRATION_STYLES } from '@orangely/sky-engine/internal/moment/scenery';
import { NEW_YORK } from './fixtures/locations';

/** A 2D context that records the drawing calls the nocturne makes, in order. */
function recorder() {
  const events: { op: string; x?: number; y?: number; w?: number; h?: number; text?: string }[] = [];
  const offsets = [{ x: 0, y: 0 }];
  const offset = () => offsets[offsets.length - 1];
  const ctx = new Proxy(
    {},
    {
      get: (_target, key) => {
        if (key === 'rect' || key === 'fillRect')
          return (x: number, y: number, w: number, h: number) =>
            events.push({ op: key, x: x + offset().x, y: y + offset().y, w, h });
        if (key === 'ellipse')
          return (x: number, y: number) =>
            events.push({ op: 'ellipse', x: x + offset().x, y: y + offset().y });
        if (key === 'arc')
          return (x: number, y: number) => events.push({ op: 'arc', x: x + offset().x, y: y + offset().y });
        if (key === 'quadraticCurveTo') return () => events.push({ op: 'branch' });
        if (key === 'fillText') return (text: string) => events.push({ op: 'text', text });
        if (key === 'getImageData') return undefined;
        if (key === 'createLinearGradient' || key === 'createRadialGradient')
          return () => ({ addColorStop: () => {} });
        if (key === 'translate')
          return (x: number, y: number) =>
            (offsets[offsets.length - 1] = { x: offset().x + x, y: offset().y + y });
        if (key === 'save') return () => offsets.push({ ...offset() });
        if (key === 'restore') return () => offsets.pop();
        return () => {};
      },
      set: () => true,
    },
  ) as CanvasRenderingContext2D;
  return { ctx, events };
}

const WIDTH = 1200,
  HEIGHT = 1500;

function scene(instant: string, view = { heading: 140, altitude: 22, fov: 66 }, weather = {}) {
  const sky = calculateSky(NEW_YORK, new Date(instant));
  const aspect = WIDTH / HEIGHT;
  const snapshot = {
    sky,
    weather: { ...defaultWeatherValues(), cloudCover: 0, cloudLow: 0, cloudMid: 0, cloudHigh: 0, ...weather },
    view,
    aspect,
    layers: { stars: true, lines: false, labels: false },
    location: NEW_YORK,
    instant: new Date(instant),
    skyBrightness: 'suburban',
    provenance: { kind: 'none' },
  } as unknown as MomentSnapshot;
  const project = createProjection(view, aspect);
  const toCanvas = (alt: number, az: number) => {
    const p = project(alt, az);
    return { x: ((p.x + 1) / 2) * WIDTH, y: ((1 - p.y) / 2) * HEIGHT, front: p.front };
  };
  return { snapshot, toCanvas };
}
const text = { object: (o: { name: string }) => o.name, pattern: (id: string) => id };

describe('the nocturne', () => {
  // 02:00 UTC on January 16 is a winter evening in New York, with Orion up in the south-east.
  const night = '2026-01-16T02:00:00Z';

  it('stamps every visible star above the rooftops after the trees and the spire', () => {
    const { snapshot, toCanvas } = scene(night);
    const { ctx, events } = recorder();
    drawNocturne(ctx, WIDTH, HEIGHT, snapshot, toCanvas, text, 'serif');
    const lastBranch = events.map((e) => e.op).lastIndexOf('branch');
    expect(lastBranch).toBeGreaterThan(0);
    const after = events.slice(lastBranch).filter((e) => e.op === 'ellipse');
    const visible = snapshot.sky.stars.filter((star) => {
      if (star.altitude <= NOCTURNE_ROOF_TOP || star.magnitude >= 5.2) return false;
      const p = toCanvas(star.altitude, star.azimuth);
      const share = starVisibilityFactors(
        star,
        snapshot.sky,
        snapshot.weather,
        snapshot.skyBrightness,
      ).combined;
      return share >= 0.06 && p.front && p.x > 0 && p.x < WIDTH && p.y > 0 && p.y < HEIGHT;
    });
    expect(visible.length).toBeGreaterThan(20);
    for (const star of visible) {
      const p = toCanvas(star.altitude, star.azimuth);
      expect(after.some((e) => Math.abs(e.x! - p.x) < 0.01 && Math.abs(e.y! - p.y) < 0.01)).toBe(true);
    }
  });

  it('shows fewer stars under cloud, as the visibility model says', () => {
    const count = (cloud: number) => {
      const { snapshot, toCanvas } = scene(night, undefined, {
        cloudCover: cloud,
        cloudLow: cloud,
        cloudMid: cloud,
        cloudHigh: cloud,
      });
      const { ctx, events } = recorder();
      drawNocturne(ctx, WIDTH, HEIGHT, snapshot, toCanvas, text, 'serif');
      return events.filter((e) => e.op === 'ellipse').length;
    };
    expect(count(90)).toBeLessThan(count(0));
  });

  it('letters names only when labels are on', () => {
    const { snapshot, toCanvas } = scene(night);
    const plain = recorder();
    drawNocturne(plain.ctx, WIDTH, HEIGHT, snapshot, toCanvas, text, 'serif');
    expect(plain.events.some((e) => e.op === 'text')).toBe(false);
    const named = recorder();
    drawNocturne(
      named.ctx,
      WIDTH,
      HEIGHT,
      { ...snapshot, layers: { ...snapshot.layers, labels: true } },
      toCanvas,
      text,
      'serif',
    );
    expect(named.events.some((e) => e.op === 'text')).toBe(true);
  });

  it('paints a town that keeps its place as the sky moves', () => {
    const towers = ['2026-01-16T02:00:00Z', '2026-01-16T05:00:00Z'].map((instant) => {
      const { snapshot, toCanvas } = scene(instant);
      const { ctx, events } = recorder();
      drawNocturne(ctx, WIDTH, HEIGHT, snapshot, toCanvas, text, 'serif');
      // The clock face is the only arc of its radius; find it by being the arc just after the tower glow.
      return events.filter((e) => e.op === 'arc').map((e) => Math.round(e.x!));
    });
    // The same place keeps the same building, lamp and tower positions.
    const shared = towers[0].filter((x) => towers[1].includes(x));
    expect(shared.length).toBeGreaterThan(5);
  });

  it('keeps house geometry and lit windows stable as twilight becomes night', () => {
    const { snapshot, toCanvas } = scene(night);
    const unit = HEIGHT / 1000;
    const townAt = (sunAltitude: number) => {
      const { ctx, events } = recorder();
      const sky = {
        ...snapshot.sky,
        sunAltitude,
        sun: { ...snapshot.sky.sun, altitude: sunAltitude, visible: false },
      };
      drawNocturne(ctx, WIDTH, HEIGHT, { ...snapshot, sky }, toCanvas, text, 'serif');
      return {
        // Each house clips its plaster to this exact wall rectangle.
        houses: events.filter((e) => e.op === 'rect'),
        litPanes: events.filter((e) => e.op === 'fillRect' && e.w === 4 * unit && e.h === 6.5 * unit),
      };
    };
    const twilight = townAt(-5);
    const midnight = townAt(-18);
    expect(twilight.houses.length).toBeGreaterThan(5);
    expect(midnight.houses).toEqual(twilight.houses);
    expect(midnight.litPanes.length).toBeGreaterThan(twilight.litPanes.length);
    for (const pane of twilight.litPanes) expect(midnight.litPanes).toContainEqual(pane);
  });

  it.each([90, 89.99, -90, -89.99, 22])('town requires a visible horizon (%s°)', async (altitude) => {
    const { snapshot } = scene(night, { heading: 140, altitude, fov: 66 });
    const { ctx, events } = recorder();
    const canvas = { width: WIDTH, height: HEIGHT, getContext: () => ctx } as unknown as HTMLCanvasElement;
    const framed = await renderIllustration(canvas, snapshot, { style: 'nocturne', composition: 'current' });
    expect(framed.view).toEqual(snapshot.view);
    expect(events.some((e) => e.op === 'branch')).toBe(altitude === 22);
  });

  it('has a palette that brightens toward the blue hour', () => {
    const sum = (c: number[]) => c[0] + c[1] + c[2];
    expect(sum(nocturnePalette(-5).zenith)).toBeGreaterThan(sum(nocturnePalette(-18).zenith));
    expect(NOCTURNE_ROOF_TOP).toBeLessThan(2);
  });

  it('is chosen through paintIllustrationPanel and rejects unknown styles', () => {
    expect(ILLUSTRATION_STYLES).toEqual(['watercolor', 'nocturne']);
    const { snapshot } = scene(night);
    const { ctx, events } = recorder();
    paintIllustrationPanel(ctx, WIDTH, HEIGHT, snapshot, { style: 'nocturne' });
    expect(events.some((e) => e.op === 'branch')).toBe(true);
    expect(() =>
      paintIllustrationPanel(ctx, WIDTH, HEIGHT, snapshot, { style: 'oil' as unknown as 'nocturne' }),
    ).toThrow(/Invalid illustration style/);
  });
});
