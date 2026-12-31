import { useMemo, useRef, useState, type CSSProperties } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight, Pause, Play, Sunrise, Sunset, X } from 'lucide-react';
import {
  formatOffset,
  getZonedParts,
  MAX_INSTANT,
  MIN_INSTANT,
  shiftLocalDate,
  wallTimeCandidates,
} from '@orangely/sky-engine/internal/domain/time';
import type { SkyEvents } from '../types';
import { alongTimeline, daylightGradient } from '../lib/daylight';
import { useI18n } from '../i18n';

/** What the editor's fields say while it is not (yet) the moment on screen. */
interface Entry {
  date: string;
  time: string;
  // A code, worded at render, so a language change rewords an error already showing.
  error: 'gap' | 'fold' | 'invalidDate' | 'outOfRange' | null;
  choices: Date[];
  /** The moment on screen when this was typed; any other moment supersedes it. */
  instant: number;
}

/**
 * A field still being typed. Browsers report an empty value for a field with blank segments, and a
 * year as it is typed digit by digit: 0001, 0019, 0198, 1987.
 */
const unfinished = ({ date, time }: Pick<Entry, 'date' | 'time'>) =>
  !date || !time || Number(date.slice(0, date.indexOf('-'))) < 1000;

export default function TimeConsole({
  instant,
  timeZone,
  bounds,
  events,
  sunAltitude,
  tonight,
  playing,
  following,
  speed,
  onTime,
  onPlaying,
  onSpeed,
  onNow,
}: {
  instant: Date;
  timeZone: string;
  bounds: { start: Date; end: Date; minutes: number };
  events: SkyEvents;
  /** The Sun's altitude at `instant`, in degrees. */
  sunAltitude: number;
  /** Civil dusk of the evening that follows this date's noon; null when the Sun stays up or down. */
  tonight: Date | null;
  playing: boolean;
  following: boolean;
  speed: number;
  onTime: (time: Date) => void;
  onPlaying: (playing: boolean) => void;
  onSpeed: (speed: number) => void;
  onNow: () => void;
}) {
  const { m } = useI18n();
  const t = m.time;
  const local = getZonedParts(instant, timeZone);
  const editor = useRef<HTMLDialogElement>(null);
  const editorTrigger = useRef<HTMLButtonElement>(null);
  const [editing, setEditing] = useState(false);
  // Kept apart from the moment on screen: writing that back into a field mid-entry would undo what
  // has been typed so far.
  const [typed, setTyped] = useState<Entry | null>(null);
  const entry: Entry =
    typed?.instant === instant.getTime()
      ? typed
      : { date: local.date, time: local.time, error: null, choices: [], instant: instant.getTime() };
  const status = following ? t.following : playing ? t.playing({ speed }) : t.paused;
  const shortDate = m.f.shortDate(instant, timeZone);
  const daylight = useMemo(
    () => ({ '--daylight': daylightGradient(bounds, events, sunAltitude) }) as CSSProperties,
    [bounds, events, sunAltitude],
  );
  const minute = Math.floor((instant.getTime() - bounds.start.getTime()) / 60000);
  const jump = (time: Date) => {
    onPlaying(false);
    setTyped(null);
    onTime(new Date(Math.max(MIN_INSTANT, Math.min(MAX_INSTANT, time.getTime()))));
  };
  const edit = (change: { date: string } | { time: string }) => {
    const next: Entry = { ...entry, ...change, error: null, choices: [] };
    onPlaying(false);
    if (unfinished(next)) {
      setTyped(next);
      return;
    }
    try {
      const candidates = wallTimeCandidates(next.date, next.time, timeZone);
      if (!candidates.length) setTyped({ ...next, error: 'gap' });
      else if (candidates.length === 2) setTyped({ ...next, error: 'fold', choices: candidates });
      else jump(candidates[0]);
    } catch {
      setTyped({ ...next, error: 'invalidDate' });
    }
  };
  // Leaving a field unfinished is when to say so, not every keystroke on the way.
  const finishEditing = () => {
    if (unfinished(entry)) setTyped({ ...entry, error: 'invalidDate' });
  };
  const shift = (days: number) => {
    try {
      jump(shiftLocalDate(instant, timeZone, days));
    } catch {
      setTyped({ ...entry, date: local.date, time: local.time, error: 'outOfRange', choices: [] });
    }
  };
  return (
    <section className="time-console" aria-label={t.region}>
      <div className="time-topline">
        <button
          className="time-readout"
          ref={editorTrigger}
          aria-label={t.change}
          aria-describedby="selected-time"
          aria-expanded={editing}
          aria-haspopup="dialog"
          onClick={() => {
            onPlaying(false);
            setEditing(true);
            editor.current?.showModal();
          }}
        >
          <CalendarDays size={17} />
          <span>
            <strong id="selected-time">
              {shortDate} · {local.time}
            </strong>
            <small>
              {status} · {formatOffset(instant, timeZone)}
            </small>
          </span>
        </button>
        <button
          className="now-button"
          data-tooltip={t.nowTooltip}
          aria-pressed={following}
          onClick={() => {
            setTyped(null);
            onNow();
          }}
        >
          {t.now}
        </button>
        <button
          className="tonight-button"
          disabled={!tonight}
          data-tooltip={tonight ? t.tonightTitle : undefined}
          title={tonight ? undefined : t.noDusk}
          onClick={() => tonight && jump(new Date(tonight.getTime() + 3600000))}
        >
          {t.tonight}
        </button>
      </div>
      <dialog
        ref={editor}
        className="time-editor"
        aria-labelledby="time-editor-title"
        onClose={() => {
          setEditing(false);
          editorTrigger.current?.focus();
        }}
      >
        <div className="dialog-heading">
          <h2 id="time-editor-title">{t.editor}</h2>
          <button className="icon-button" aria-label={t.closeEditor} onClick={() => editor.current?.close()}>
            <X size={20} />
          </button>
        </div>
        <p className="time-zone-note">
          {m.f.zone(timeZone, instant)} · {formatOffset(instant, timeZone)}
        </p>
        <div className="day-navigation">
          <button className="icon-button" aria-label={t.previousDay} onClick={() => shift(-1)}>
            <ChevronLeft size={18} />
          </button>
          <span>{m.f.date(instant, timeZone)}</span>
          <button className="icon-button" aria-label={t.nextDay} onClick={() => shift(1)}>
            <ChevronRight size={18} />
          </button>
        </div>
        <div className="time-inputs">
          <label>
            <span>{t.date}</span>
            <input
              type="date"
              min="1900-01-01"
              max="2100-12-31"
              value={entry.date}
              onChange={(e) => edit({ date: e.target.value })}
              onBlur={finishEditing}
            />
          </label>
          <label>
            <span>{t.localTime}</span>
            <input
              type="time"
              value={entry.time}
              onChange={(e) => edit({ time: e.target.value })}
              onBlur={finishEditing}
            />
          </label>
        </div>
        {entry.error && (
          <div className="time-error" role="alert">
            {t[entry.error]}
            {entry.choices.map((candidate) => (
              <button key={candidate.getTime()} onClick={() => jump(candidate)}>
                {m.f.time(candidate, timeZone)} {formatOffset(candidate, timeZone)}
              </button>
            ))}
          </div>
        )}
        <div className="event-jumps">
          <button disabled={!events.sunrise} onClick={() => events.sunrise && jump(events.sunrise)}>
            {t.sunrise}
          </button>
          <button disabled={!events.sunset} onClick={() => events.sunset && jump(events.sunset)}>
            {t.sunset}
          </button>
        </div>
        <button className="primary-button full" onClick={() => editor.current?.close()}>
          {t.done}
        </button>
      </dialog>
      <div className="timeline-row">
        <button
          className="play-button"
          onClick={() => onPlaying(!(playing || following))}
          aria-label={playing || following ? t.pause : t.play}
        >
          {playing || following ? (
            <Pause size={17} fill="currentColor" />
          ) : (
            <Play size={17} fill="currentColor" />
          )}
        </button>
        <div className="timeline-track">
          <div className="event-markers" aria-hidden="true">
            {[events.sunrise, events.sunset].map(
              (event, i) =>
                event && (
                  <span
                    key={i}
                    style={{
                      left: alongTimeline(
                        (event.getTime() - bounds.start.getTime()) /
                          (bounds.end.getTime() - bounds.start.getTime()),
                      ),
                    }}
                  >
                    {i === 0 ? <Sunrise size={14} /> : <Sunset size={14} />}
                  </span>
                ),
            )}
          </div>
          <input
            className="daylight-range"
            style={daylight}
            aria-label={t.slider}
            type="range"
            min={0}
            max={bounds.minutes - 1}
            step={1}
            value={minute}
            aria-valuetext={`${local.time} ${formatOffset(instant, timeZone)}`}
            onChange={(e) => jump(new Date(bounds.start.getTime() + Number(e.target.value) * 60000))}
          />
          <div className="timeline-ticks">
            {[0, 0.25, 0.5, 0.75, 1].map((part) => (
              <span key={part} style={{ left: alongTimeline(part) }}>
                {m.f.time(
                  new Date(
                    bounds.start.getTime() +
                      Math.min(bounds.minutes - 1, Math.round(bounds.minutes * part)) * 60000,
                  ),
                  timeZone,
                  { hour12: false },
                )}
              </span>
            ))}
          </div>
        </div>
        <select aria-label={t.speed} value={speed} onChange={(e) => onSpeed(Number(e.target.value))}>
          {[1, 10, 60, 600].map((value) => (
            <option key={value} value={value}>
              {t.speedOption({ speed: value })}
            </option>
          ))}
        </select>
      </div>
    </section>
  );
}
