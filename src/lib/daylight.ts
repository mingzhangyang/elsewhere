import type { SkyEvents } from '../types';

/** Half the width of a range input's thumb: the track's ends are this far from the day's ends. */
const THUMB = 8;
/** How long the sky takes to change colour either side of a sunrise, sunset, dawn or dusk. */
const FADE = 45 * 60000;
/** Civil twilight: the Sun this far below the horizon, in degrees. */
const TWILIGHT = -6;

type Light = 'night' | 'twilight' | 'day';
const COLOUR: Record<Light, string> = { night: '#17233f', twilight: '#50619a', day: '#8db6dd' };
const SUN_ON_HORIZON = '#e2a57e';

/** Where a share of the day falls along the slider, as its thumb travels. */
export const alongTimeline = (share: number) =>
  `calc(${THUMB}px + (100% - ${2 * THUMB}px) * ${Number(share.toFixed(4))})`;

/**
 * The day's light along the time slider, as a CSS gradient: night, twilight and day, turning at the
 * calculated sunrise, sunset and civil dawn and dusk of the date and place. `sunAltitude`, at any
 * moment of the day, settles the light of a day on which the Sun crosses neither line.
 */
export function daylightGradient(
  bounds: { start: Date; end: Date },
  events: Pick<SkyEvents, 'sunrise' | 'sunset' | 'twilightDawn' | 'twilightDusk'>,
  sunAltitude: number,
): string {
  const start = bounds.start.getTime();
  const span = bounds.end.getTime() - start;
  const turns = (
    [
      [events.twilightDawn, 'night', 'twilight'],
      [events.sunrise, 'twilight', 'day'],
      [events.sunset, 'day', 'twilight'],
      [events.twilightDusk, 'twilight', 'night'],
    ] as [Date | null, Light, Light][]
  )
    .flatMap(([time, before, after]) => (time ? [{ at: time.getTime() - start, before, after }] : []))
    .sort((a, b) => a.at - b.at);
  if (!turns.length) {
    const light: Light = sunAltitude > 0 ? 'day' : sunAltitude > TWILIGHT ? 'twilight' : 'night';
    return `linear-gradient(${COLOUR[light]}, ${COLOUR[light]})`;
  }
  const stops: string[] = [];
  const stop = (colour: string, at: number) =>
    stops.push(`${colour} ${alongTimeline(Math.min(1, Math.max(0, at / span)))}`);
  turns.forEach(({ at, before, after }, i) => {
    // Two turns close together share the time between them.
    const last = i ? (turns[i - 1].at + at) / 2 : 0;
    const next = i < turns.length - 1 ? (at + turns[i + 1].at) / 2 : span;
    stop(COLOUR[before], Math.max(last, at - FADE));
    if (before === 'day' || after === 'day') stop(SUN_ON_HORIZON, at);
    stop(COLOUR[after], Math.min(next, at + FADE));
  });
  return `linear-gradient(to right, ${stops.join(', ')})`;
}
