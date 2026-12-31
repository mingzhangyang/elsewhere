import type { MemorialTimeFields } from '../components/MemorialTimeForm';
import { formatOffset, getZonedParts, wallTimeCandidates } from '@orangely/sky-engine/internal/domain/time';
import type { LocationInfo } from '../types';
import { isDeviceLocation } from './locations';
import { DEFAULT_REFERENCE_TIME } from './memorialTime';
import type { SkyArtworkTheme } from './skyArtwork';

/** Private to this tab's live route shell; never serialized into a link or preferences. */
export interface SkyCreatorDraft {
  readonly time?: MemorialTimeFields;
  readonly title: string;
  readonly phrase: string;
  readonly theme: SkyArtworkTheme;
}

/** An in-memory explorer moment handed off into #create. Never written to URLs or storage. */
export interface ExplorerMomentHandoff {
  readonly location: LocationInfo;
  readonly instant: Date;
}

/**
 * Converts an explorer location and UTC instant into editable #create form fields.
 * Preserves the exact DST fold candidate when the wall clock repeats, and leaves the city empty
 * for device coordinates so private GPS positions never enter commemorative star maps.
 */
export function memorialFieldsFromExplorerMoment(handoff: ExplorerMomentHandoff): MemorialTimeFields {
  const { location, instant } = handoff;
  const parts = getZonedParts(instant, location.timezone);
  const reference = { localTime: DEFAULT_REFERENCE_TIME, source: 'default' as const };
  if (isDeviceLocation(location)) {
    return {
      location: null,
      localDate: parts.date,
      kind: 'exact',
      exactTime: parts.time,
      reference,
    };
  }
  let choiceUtc: string | undefined;
  try {
    const candidates = wallTimeCandidates(parts.date, parts.time, location.timezone, false);
    if (candidates.length === 2) {
      const targetOffset = formatOffset(instant, location.timezone);
      const match =
        candidates.find((candidate) => formatOffset(candidate, location.timezone) === targetOffset) ??
        candidates.reduce((best, candidate) =>
          Math.abs(candidate.getTime() - instant.getTime()) < Math.abs(best.getTime() - instant.getTime())
            ? candidate
            : best,
        );
      choiceUtc = match.toISOString();
    }
  } catch {
    // Out-of-range instants leave choiceUtc unset so the form can explain the range limit.
  }
  return {
    location: { ...location },
    localDate: parts.date,
    kind: 'exact',
    exactTime: parts.time,
    reference,
    ...(choiceUtc ? { choiceUtc } : {}),
  };
}

/** Builds a creator draft seeded from an explorer moment while preserving any existing wording/theme. */
export function createDraftFromExplorerMoment(
  handoff: ExplorerMomentHandoff,
  existing?: SkyCreatorDraft | null,
): SkyCreatorDraft {
  return {
    time: memorialFieldsFromExplorerMoment(handoff),
    title: existing?.title ?? '',
    phrase: existing?.phrase ?? '',
    theme: existing?.theme ?? 'midnight',
  };
}

/** Display-length contract counts user-visible characters, not UTF-16 code units. */
export function limitArtworkText(value: string, max: number): string {
  return [...new Intl.Segmenter('en', { granularity: 'grapheme' }).segment(value)]
    .slice(0, max)
    .map((part) => part.segment)
    .join('');
}
