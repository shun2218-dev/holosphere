/**
 * Pure milestone / personal-best detection (YOUTUBE_ANALYTICS_SPEC §3.5 / §4.4).
 *
 * Extracted as pure functions — no database, no I/O — so the threshold selection,
 * deterministic tie-breaks, and null-safe view handling are unit-tested in isolation
 * (see `_milestones.test.ts`), exactly like `_terms.ts` / `_metrics-delta.ts`. The
 * nightly analytics job (`refresh-analytics.ts`) feeds each talent's hosted streams
 * through {@link accumulateMilestoneStream} during its single keyset scan, then calls
 * {@link finalizeMilestones} once per talent to produce the rows it UPSERTs.
 *
 * Two kinds ship in Phase 2 (spec Q1, "the safe first two"):
 *
 *   - {@link MOST_VIEWED_STREAM} — the talent's hosted stream with the absolute
 *     highest view count. Hidden/absent view counts are **excluded** (never coerced
 *     to 0, which would lie); a talent with no counted stream gets no row.
 *   - {@link NTH_GAME_STREAM} — the highest "Nth stream of a game" threshold the
 *     talent has crossed for any {@link MAJOR_GAME_TAGS curated major game}, e.g.
 *     "100th Minecraft stream". One headline row per talent (the most impressive).
 *
 * Everything is **celebratory, never comparative** (spec principle 3 / R4): a talent
 * is measured only against their own history.
 */

/** `talent_milestones.kind` for the most-viewed-stream personal best. */
export const MOST_VIEWED_STREAM = 'most_viewed_stream';
/** `talent_milestones.kind` for the "Nth stream of a game" achievement. */
export const NTH_GAME_STREAM = 'nth_game_stream';

/**
 * Stream-count milestones worth celebrating, ascending. The job reports the
 * **highest** threshold a talent has crossed for a game; counts below the smallest
 * (10) produce no milestone. Calibrated against real data — per-talent top games
 * reach 100–332 streams — so these yield meaningful, broad coverage. All values end
 * in a "-th" ordinal (see {@link ordinal}); extend as the roster's history grows.
 */
export const GAME_STREAM_THRESHOLDS: readonly number[] = [10, 25, 50, 100, 200, 300, 500, 1000];

/**
 * Curated allowlist of **major game tags** counted for the Nth-game milestone, in
 * their canonical (post-`normalize-tags`) spelling. Deliberately a *closed* allowlist
 * (spec §3.6's "small curated, defensible set"): it excludes the generic `game`
 * category tag and every non-game tag (talent names, events, songs, stream types),
 * so a milestone can never read "100th <talent-name> stream". Membership is tested
 * after NFKC normalization (see {@link normalizeTag}).
 *
 * Scope note: Japanese-script variants that slipped tag normalization (e.g.
 * "スプラトゥーン3" vs the canonical "Splatoon 3") are intentionally *not* listed —
 * folding spelling variants is `normalize-tags.ts`'s job, not this feature's. Labels
 * therefore follow the canonical English tag.
 */
export const MAJOR_GAME_TAGS: ReadonlySet<string> = new Set(
  [
    'Minecraft',
    'Apex Legends',
    'Mario Kart 8 Deluxe',
    'Mario Kart',
    'ARK: Survival Evolved',
    'ARK',
    'RUST',
    'ELDEN RING',
    'Street Fighter 6',
    'Among Us',
    'Splatoon 3',
    'Splatoon 2',
    'Monster Hunter Rise',
    'Monster Hunter Wilds',
    'Monster Hunter: World',
    'Monster Hunter Rise: Sunbreak',
    'HoloCure',
    'Grand Theft Auto',
    'Grand Theft Auto V',
    'VALORANT',
    'R.E.P.O.',
    'Phasmophobia',
    '7 Days to Die',
    'Animal Crossing: New Horizons',
    'Fall Guys',
    'Getting Over It',
    'Palworld',
    'Dead by Daylight',
    'Lethal Company',
    'GeoGuessr',
    'Overwatch 2',
    'Stardew Valley',
    'Terraria',
    'Final Fantasy XIV',
    'Super Smash Bros. Ultimate',
  ].map((tag) => tag.normalize('NFKC')),
);

/** One of the talent's hosted streams, as fed in by the analytics scan. */
export interface MilestoneStream {
  id: string;
  /** Stream start time — used to order a game's streams and to date the milestone. */
  startedAt: Date;
  /** Canonical tags (`streams.tags`). */
  tags: readonly string[];
  /** Latest view count from `video_stats`; `null` when hidden/absent. */
  viewCount: number | null;
}

/** A computed milestone row (sans `talentId`, which the caller supplies). */
export interface Milestone {
  kind: string;
  label: string;
  streamId: string | null;
  value: number | null;
  achievedAt: Date | null;
}

/** A stream that contributed to a count, kept minimal to bound scan memory. */
interface StreamRef {
  id: string;
  startedAt: Date;
}

/**
 * Per-talent running state, populated stream-by-stream during the scan so the job
 * never holds a talent's full stream list in memory at once — only the single
 * best-viewed stream and, per major game, the (id, startedAt) refs it needs to find
 * the achieving stream.
 */
export interface MilestoneAccumulator {
  /** The highest-viewed stream seen so far; absent until a counted stream appears. */
  topView?: StreamRef & { viewCount: number };
  /** Major-game tag → that talent's streams of it, in scan order. */
  gameStreams: Map<string, StreamRef[]>;
}

/** A fresh, empty accumulator for one talent. */
export function createAccumulator(): MilestoneAccumulator {
  return { gameStreams: new Map() };
}

/** NFKC-normalize a tag for allowlist comparison (matches how the set is stored). */
export function normalizeTag(tag: string): string {
  return tag.normalize('NFKC');
}

/** The largest threshold ≤ `count`, or `null` if `count` is below the smallest. */
function highestThresholdReached(count: number): number | null {
  let reached: number | null = null;
  for (const t of GAME_STREAM_THRESHOLDS) {
    if (count >= t) reached = t;
    else break;
  }
  return reached;
}

/** English ordinal: 1→"1st", 2→"2nd", 3→"3rd", 11→"11th", 100→"100th". */
export function ordinal(n: number): string {
  const mod100 = n % 100;
  const mod10 = n % 10;
  const suffix =
    mod100 >= 11 && mod100 <= 13
      ? 'th'
      : mod10 === 1
        ? 'st'
        : mod10 === 2
          ? 'nd'
          : mod10 === 3
            ? 'rd'
            : 'th';
  return `${n}${suffix}`;
}

/** Stable chronological order for a game's streams: oldest first, id as tiebreak. */
function byStartedThenId(a: StreamRef, b: StreamRef): number {
  const diff = a.startedAt.getTime() - b.startedAt.getTime();
  if (diff !== 0) return diff;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/**
 * Fold one of the talent's hosted streams into `acc`. Idempotent per stream isn't
 * required (each stream is scanned once), but a stream tagged with the same game
 * twice is de-duplicated so it counts once toward that game.
 */
export function accumulateMilestoneStream(
  acc: MilestoneAccumulator,
  stream: MilestoneStream,
): void {
  // Most-viewed: track the running best. A null/hidden count can never win, so it is
  // simply skipped — never read as 0. Deterministic, scan-order-independent tiebreak:
  // higher views, then earlier start, then smaller id.
  if (stream.viewCount !== null) {
    const cur = acc.topView;
    const isBetter =
      cur === undefined ||
      stream.viewCount > cur.viewCount ||
      (stream.viewCount === cur.viewCount && byStartedThenId(stream, cur) < 0);
    if (isBetter) {
      acc.topView = { id: stream.id, startedAt: stream.startedAt, viewCount: stream.viewCount };
    }
  }

  // Nth-game: bucket the stream under each curated major game it carries (once each).
  const seen = new Set<string>();
  for (const raw of stream.tags) {
    const tag = normalizeTag(raw);
    if (!MAJOR_GAME_TAGS.has(tag) || seen.has(tag)) continue;
    seen.add(tag);
    let list = acc.gameStreams.get(tag);
    if (!list) {
      list = [];
      acc.gameStreams.set(tag, list);
    }
    list.push({ id: stream.id, startedAt: stream.startedAt });
  }
}

/** The most-viewed-stream milestone, or `null` if the talent has no counted stream. */
function mostViewedMilestone(acc: MilestoneAccumulator): Milestone | null {
  const top = acc.topView;
  if (top === undefined) return null;
  return {
    kind: MOST_VIEWED_STREAM,
    label: 'Most-viewed stream',
    streamId: top.id,
    value: top.viewCount,
    achievedAt: top.startedAt,
  };
}

/**
 * The single most impressive Nth-game milestone, or `null` if no game crossed the
 * smallest threshold. Across games, the winner is the highest threshold; ties break
 * toward the more-played game, then the more recent achievement, then game name —
 * all deterministic so re-runs are stable and the UPSERT is idempotent.
 */
function nthGameMilestone(acc: MilestoneAccumulator): Milestone | null {
  let best: { value: number; game: string; count: number; ref: StreamRef } | null = null;

  for (const [game, list] of acc.gameStreams) {
    const threshold = highestThresholdReached(list.length);
    if (threshold === null) continue;
    // The achieving stream is the Nth chronologically (N = threshold).
    const sorted = [...list].sort(byStartedThenId);
    const ref = sorted[threshold - 1];
    const cand = { value: threshold, game, count: list.length, ref };
    if (best === null || isBetterGame(cand, best)) best = cand;
  }

  if (best === null) return null;
  return {
    kind: NTH_GAME_STREAM,
    label: `${ordinal(best.value)} ${best.game} stream`,
    streamId: best.ref.id,
    value: best.value,
    achievedAt: best.ref.startedAt,
  };
}

type GameCandidate = { value: number; game: string; count: number; ref: StreamRef };

/** True when `a` is the better headline game milestone than `b` (see tiebreaks). */
function isBetterGame(a: GameCandidate, b: GameCandidate): boolean {
  if (a.value !== b.value) return a.value > b.value;
  if (a.count !== b.count) return a.count > b.count;
  const recency = a.ref.startedAt.getTime() - b.ref.startedAt.getTime();
  if (recency !== 0) return recency > 0; // more recent wins
  return a.game < b.game; // stable final tiebreak
}

/** All milestones for one talent (0–2 rows), from its accumulated scan state. */
export function finalizeMilestones(acc: MilestoneAccumulator): Milestone[] {
  const out: Milestone[] = [];
  const mostViewed = mostViewedMilestone(acc);
  if (mostViewed) out.push(mostViewed);
  const nthGame = nthGameMilestone(acc);
  if (nthGame) out.push(nthGame);
  return out;
}

/**
 * Convenience for tests and ad-hoc use: accumulate a whole stream list, then
 * finalize. The job itself accumulates incrementally during its scan to bound memory.
 */
export function computeMilestones(streams: Iterable<MilestoneStream>): Milestone[] {
  const acc = createAccumulator();
  for (const stream of streams) accumulateMilestoneStream(acc, stream);
  return finalizeMilestones(acc);
}
