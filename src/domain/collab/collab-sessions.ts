/**
 * How many times people collabed (#426): **one count per event, not per video**.
 *
 * When several people stream one event, each from their own channel, every channel
 * has its own video of it (a 視点). Counting videos counted that event once per
 * channel: 2026-10-01's 【#マイクラ肝試し2026】 has three videos (Fubuki's, Miko's and
 * Suisei's) and used to add 3 to Suisei and Miko's count. This module is the one rule
 * that groups those videos into **sessions** (回), and keeps Shorts out of the count
 * (they are counted on their own, as videos, 本).
 *
 * Every collab count on the site comes from here: the talent page's collaborators,
 * the collab view's map (`ego-map.ts`), the whole-roster graph (`graph.ts`), the
 * pair page (`talent-pair.ts`), and the branch matrix (`branch-matrix.ts`, and the
 * nightly fold that stores it).
 *
 * **Same session.** Two videos are views of one session when all of these hold:
 *   - they are on different channels (one channel's two videos are two sessions,
 *     even on the same evening);
 *   - both are at least {@link SESSION_MIN_MINUTES} long (a premiere of a 3-minute MV
 *     or manga episode during a stream is not a view of it), and neither is a Short;
 *   - the later one starts while the earlier one is still on (they overlap);
 *   - at least two people are in both (always true for a pair's own videos);
 *   - the later one starts within {@link SESSION_NEAR_MINUTES} of the earlier, or
 *     within {@link SESSION_TAG_WINDOW_MINUTES} when their titles share an event
 *     hashtag (#マイクラ肝試し2026: Fubuki started an hour before the other two). A
 *     hashtag only widens the window; it never joins videos on its own.
 *
 * Videos joined this way, directly or through another view, are one session. A video
 * with an unreadable start can't be matched, so it is a session of its own.
 *
 * **Shorts.** A video tagged `shorts`, or one minute long or shorter, or titled
 * `#shorts` and at most three minutes long (YouTube's limit for a Short). A length of
 * 0 is "not known" (a live or a premiere not yet over), not a Short.
 *
 * The thresholds were set against the public pair pages (`docs/UI_SPEC.md`, "Collab
 * counts"). Pure and deterministic.
 */

/** Two views that start at most this many minutes apart are one session. */
export const SESSION_NEAR_MINUTES = 15;
/** With a shared event hashtag in their titles, at most this many minutes apart. */
export const SESSION_TAG_WINDOW_MINUTES = 120;
/** A video shorter than this is never a view of someone else's session. */
export const SESSION_MIN_MINUTES = 10;
/** Shorts are at most a minute long; YouTube allows up to three. */
export const SHORT_MAX_MINUTES = 1;
/** A `#shorts` title on a video this long or shorter is a Short. */
export const HASHTAG_SHORT_MAX_MINUTES = 3;

/** Only what grouping reads. A whole `Stream` fits; so do the leaner reads' rows. */
export interface SessionVideo {
  id: string;
  hostId: string;
  /** ISO-8601. Unreadable: the video is a session on its own. */
  startedAt: string;
  /** Minutes; 0 is not known. */
  durationMin: number;
  participantIds: readonly string[];
  tags: readonly string[];
  /** Its hashtags widen the window. Without it only {@link SESSION_NEAR_MINUTES} applies. */
  title?: string;
}

/** A collab count: sessions (回), and the videos (本) behind them. */
export interface CollabCount {
  /** Sessions, Shorts left out. */
  sessions: number;
  /** Every video counted, Shorts included. */
  videos: number;
  /** Of `videos`, the Shorts. They are in no session. */
  shorts: number;
}

export const ZERO_COLLAB_COUNT: CollabCount = { sessions: 0, videos: 0, shorts: 0 };

const SHORTS_HASHTAG = /#shorts/i;

/** A Short: tagged, a minute or less, or `#shorts` within YouTube's three minutes. */
export function isCollabShort(video: Pick<SessionVideo, 'tags' | 'durationMin' | 'title'>) {
  if (video.tags.includes('shorts')) return true;
  if (video.durationMin <= 0) return false; // not known
  if (video.durationMin <= SHORT_MAX_MINUTES) return true;
  return video.durationMin <= HASHTAG_SHORT_MAX_MINUTES && SHORTS_HASHTAG.test(video.title ?? '');
}

/** Hashtags every video carries, which say nothing about the event. */
const GENERIC_HASHTAGS: ReadonlySet<string> = new Set([
  'hololive',
  'hololiveen',
  'hololiveenglish',
  'hololiveid',
  'hololiveindonesia',
  'hololivejp',
  'ホロライブ',
  'ホロライブen',
  'ホロライブid',
  'vtuber',
  'shorts',
  'short',
  'animation',
]);

/** A hashtag runs to a space, another `#`, a bracket, a slash or punctuation. */
const HASHTAG = /#([^\s#【】[\]()「」『』/|!?、。,.:・~]+)/g;

/**
 * The event hashtags in a title: NFKC (so ＃ is #, and Ａ is a), lower case, without
 * the generic ones. `#マイクラ肝試し2026` and `＃マイクラ肝試し2026` are the same.
 */
export function titleHashtags(title: string | undefined): Set<string> {
  const found = new Set<string>();
  if (!title) return found;
  for (const match of title.normalize('NFKC').toLowerCase().matchAll(HASHTAG)) {
    if (!GENERIC_HASHTAGS.has(match[1])) found.add(match[1]);
  }
  return found;
}

/** A video prepared for grouping: its start in ms and its hashtags, read once. */
interface Prepared<T> {
  video: T;
  start: number;
  tags: Set<string>;
}

const MINUTE = 60_000;

function sharesTwoPeople(a: readonly string[], b: readonly string[]): boolean {
  const other = new Set(b);
  let shared = 0;
  for (const id of new Set(a)) {
    if (other.has(id)) shared += 1;
    if (shared >= 2) return true;
  }
  return false;
}

function sharesHashtag(a: Set<string>, b: Set<string>): boolean {
  for (const tag of a) if (b.has(tag)) return true;
  return false;
}

/** `earlier` starts no later than `later`. Neither is a Short; both are dated. */
function linked<T extends SessionVideo>(earlier: Prepared<T>, later: Prepared<T>): boolean {
  const a = earlier.video;
  const b = later.video;
  if (a.hostId === b.hostId) return false;
  if (a.durationMin < SESSION_MIN_MINUTES || b.durationMin < SESSION_MIN_MINUTES) return false;
  const gap = (later.start - earlier.start) / MINUTE;
  if (gap >= a.durationMin) return false; // the earlier one was over
  if (gap > SESSION_TAG_WINDOW_MINUTES) return false;
  if (!sharesTwoPeople(a.participantIds, b.participantIds)) return false;
  return gap <= SESSION_NEAR_MINUTES || sharesHashtag(earlier.tags, later.tags);
}

/**
 * Whether two videos are views of one session, by the rule above (directly, not
 * through a third view). For tests and for reading the rule; grouping uses
 * {@link groupSessions}.
 */
export function sameSession(one: SessionVideo, other: SessionVideo): boolean {
  if (isCollabShort(one) || isCollabShort(other)) return false;
  const a = prepare(one);
  const b = prepare(other);
  if (Number.isNaN(a.start) || Number.isNaN(b.start)) return false;
  return a.start <= b.start ? linked(a, b) : linked(b, a);
}

function prepare<T extends SessionVideo>(video: T): Prepared<T> {
  return { video, start: Date.parse(video.startedAt), tags: titleHashtags(video.title) };
}

/**
 * The sessions these videos make, Shorts left out: each session's videos oldest
 * first, the sessions by their first video (undated ones last, by id). Pass the
 * videos that count for what is being counted (a pair's, a branch cell's): a session
 * is only ever made of them.
 */
export function groupSessions<T extends SessionVideo>(videos: readonly T[]): T[][] {
  const dated: Prepared<T>[] = [];
  const undated: T[] = [];
  for (const video of videos) {
    if (isCollabShort(video)) continue;
    const prepared = prepare(video);
    if (Number.isNaN(prepared.start)) undated.push(video);
    else dated.push(prepared);
  }
  dated.sort((a, b) => a.start - b.start || a.video.id.localeCompare(b.video.id));

  const parent = dated.map((_, index) => index);
  const find = (index: number): number => {
    let root = index;
    while (parent[root] !== root) root = parent[root];
    while (parent[index] !== root) {
      const next = parent[index];
      parent[index] = root;
      index = next;
    }
    return root;
  };

  const windowMs = SESSION_TAG_WINDOW_MINUTES * MINUTE;
  for (let i = 0; i < dated.length; i += 1) {
    for (let j = i + 1; j < dated.length && dated[j].start - dated[i].start <= windowMs; j += 1) {
      if (linked(dated[i], dated[j])) {
        const a = find(i);
        const b = find(j);
        // The older root stays the root, so a session is keyed by its first video.
        if (a !== b) parent[Math.max(a, b)] = Math.min(a, b);
      }
    }
  }

  const sessions = new Map<number, T[]>();
  for (let i = 0; i < dated.length; i += 1) {
    const root = find(i);
    const session = sessions.get(root);
    if (session) session.push(dated[i].video);
    else sessions.set(root, [dated[i].video]);
  }
  const byId = [...undated].sort((a, b) => a.id.localeCompare(b.id));
  return [...sessions.values(), ...byId.map((video) => [video])];
}

/** Sessions, videos and Shorts for one set of videos. */
export function countCollab(videos: readonly SessionVideo[]): CollabCount {
  let shorts = 0;
  for (const video of videos) if (isCollabShort(video)) shorts += 1;
  return { sessions: groupSessions(videos).length, videos: videos.length, shorts };
}
