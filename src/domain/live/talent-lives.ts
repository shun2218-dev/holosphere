import { type Live, type LocalizedText, livePhase } from './live';
import { type LiveDays, onTheirDays } from './live-calendar';

/** A live as one talent's page lists it (#505). */
export interface TalentLive {
  live: Live;
  isGuest: boolean;
  /** The days they were there: the whole live, or each stop they joined. In order. */
  days: LiveDays[];
  /** The cities they joined, when it wasn't all of them. */
  cities: LocalizedText[] | null;
}

/**
 * One talent's lives: every one to come, soonest first, and the past ones, newest first.
 * Someone who joined only some stops of a tour gets those days, also to decide whether
 * it is over for them. `today` is the date in Japan, as on `/lives`.
 */
export function buildTalentLives(
  lives: readonly Live[],
  talentId: string,
  today: string,
): { upcoming: TalentLive[]; past: TalentLive[] } {
  const theirs = lives.flatMap((live) => toTalentLive(live, talentId) ?? []);
  const isPast = ({ days }: TalentLive) =>
    livePhase({ startDate: days[0].startDate, endDate: days[days.length - 1].endDate }, today) ===
    'past';
  const bySlug = (a: TalentLive, b: TalentLive) => a.live.slug.localeCompare(b.live.slug);
  const byFirstDay = (a: TalentLive, b: TalentLive) =>
    a.days[0].startDate.localeCompare(b.days[0].startDate);
  return {
    upcoming: theirs
      .filter((one) => !isPast(one))
      .toSorted((a, b) => byFirstDay(a, b) || bySlug(a, b)),
    past: theirs.filter(isPast).toSorted((a, b) => byFirstDay(b, a) || bySlug(a, b)),
  };
}

function toTalentLive(live: Live, talentId: string): TalentLive | null {
  const isGuest = live.guests.includes(talentId);
  if (!isGuest && !live.performers.includes(talentId)) return null;
  const stops = onTheirDays(live, talentId).stops ?? [];
  const isPart = stops.length > 0 && stops.length < (live.stops?.length ?? 0);
  return {
    live,
    isGuest,
    days: (isPart ? stops : [live]).map(({ startDate, endDate }) => ({ startDate, endDate })),
    cities: isPart ? stops.map(({ city }) => city) : null,
  };
}
