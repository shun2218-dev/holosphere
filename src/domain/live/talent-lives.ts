import { everyoneIn, type Live, type LocalizedText, livePhase } from './live';
import { type LiveDays, onTheirDays } from './live-calendar';

/** A live as a list shows it: all of it, or only one talent's part of a tour. */
export interface ListedLive {
  live: Live;
  /** The whole live, or each stop they joined. In order. */
  days: LiveDays[];
  /** The cities they joined, when it wasn't all of them. */
  cities: LocalizedText[] | null;
}

/** A live as one talent's page lists it (#505). */
export interface TalentLive extends ListedLive {
  isGuest: boolean;
}

/** A live as a branch's page lists it (#651). */
export interface BranchLive extends ListedLive {
  /** The branch's own performers and guests, in the live's order. */
  talentIds: string[];
}

export interface LiveYear {
  year: string;
  lives: ListedLive[];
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
  return splitByPhase(
    lives.flatMap((live) => toTalentLive(live, talentId) ?? []),
    today,
  );
}

/**
 * The lives to come with someone from a branch in them, soonest first. As on a talent's
 * page, a tour that they only joined for some stops is over after the last of those.
 */
export function buildBranchLives(
  lives: readonly Live[],
  isInBranch: (talentId: string) => boolean,
  today: string,
): BranchLive[] {
  const theirs = lives.flatMap((live) => {
    const talentIds = everyoneIn(live).filter(
      (one): one is string => typeof one === 'string' && isInBranch(one),
    );
    return talentIds.length === 0 ? [] : [{ ...onDaysOf(live, talentIds), talentIds }];
  });
  return splitByPhase(theirs, today).upcoming;
}

/**
 * The list on `/lives`: the ones to come, soonest first, then the past, newest first under
 * the year each started. With a talent, on their days, as on their own page (#606).
 */
export function listLives(
  lives: readonly Live[],
  talentId: string | null,
  today: string,
): { upcoming: ListedLive[]; years: LiveYear[] } {
  const { upcoming, past } =
    talentId === null
      ? splitByPhase(lives.map(wholeLive), today)
      : buildTalentLives(lives, talentId, today);
  const years: LiveYear[] = [];
  for (const one of past) {
    const year = one.days[0].startDate.slice(0, 4);
    const last = years.at(-1);
    if (last?.year === year) last.lives.push(one);
    else years.push({ year, lives: [one] });
  }
  return { upcoming, years };
}

export function wholeLive(live: Live): ListedLive {
  return { live, days: [daysOnly(live)], cities: null };
}

function splitByPhase<T extends ListedLive>(
  listed: readonly T[],
  today: string,
): { upcoming: T[]; past: T[] } {
  const isPast = ({ days }: T) =>
    livePhase({ startDate: days[0].startDate, endDate: days[days.length - 1].endDate }, today) ===
    'past';
  const bySlug = (a: T, b: T) => a.live.slug.localeCompare(b.live.slug);
  const byFirstDay = (a: T, b: T) => a.days[0].startDate.localeCompare(b.days[0].startDate);
  return {
    upcoming: listed
      .filter((one) => !isPast(one))
      .toSorted((a, b) => byFirstDay(a, b) || bySlug(a, b)),
    past: listed.filter(isPast).toSorted((a, b) => byFirstDay(b, a) || bySlug(a, b)),
  };
}

function toTalentLive(live: Live, talentId: string): TalentLive | null {
  const isGuest = live.guests.includes(talentId);
  if (!isGuest && !live.performers.includes(talentId)) return null;
  return { ...onDaysOf(live, [talentId]), isGuest };
}

/** The whole live, or the stops that any of them joined, when those aren't all of it. */
function onDaysOf(live: Live, talentIds: readonly string[]): ListedLive {
  const all = live.stops ?? [];
  const joined = new Set(talentIds.flatMap((id) => onTheirDays(live, id).stops ?? []));
  const stops = all.filter((stop) => joined.has(stop));
  if (stops.length === 0 || stops.length === all.length) return wholeLive(live);
  return { live, days: stops.map(daysOnly), cities: stops.map(({ city }) => city) };
}

const daysOnly = ({ startDate, endDate }: LiveDays): LiveDays => ({ startDate, endDate });
