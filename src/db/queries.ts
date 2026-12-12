import 'server-only';

import {
  and,
  arrayContains,
  arrayOverlaps,
  asc,
  desc,
  eq,
  inArray,
  isNotNull,
  max,
  not,
  notInArray,
  or,
} from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { cacheLife, cacheTag } from 'next/cache';

import { ROSTER_ORDER } from '@/data/roster-order';
import { buildCollabShare, type CollabShare } from '@/domain/collab/collab-share';
import {
  COLLAB_EGOS_KEY,
  COLLAB_SHARE_KEY,
  COLLAB_SNAPSHOT_KEYS,
  COLLAB_SUGGESTIONS_KEY,
  type CollabEgoData,
  egoFromProfile,
  egoFromSnapshot,
  parseCollabEgosPayload,
  parseCollabSharePayload,
  parseCollabSuggestionsPayload,
  suggestionsFromSnapshot,
} from '@/domain/collab/collab-snapshot';
import {
  buildCollabActivity,
  type CollabSuggestion,
  latestStreamStart,
  rankCollabSuggestions,
  suggestionWindowEnd,
} from '@/domain/collab/collab-suggestions';
import type { SongGains } from '@/domain/song/song-growth';
import { buildCategoryTrends } from '@/domain/tag/category-trends';
import { buildDirection, type TalentDirection } from '@/domain/talent/direction';
import type { GrowthSeries } from '@/domain/talent/growth';
import type { MomentVideo } from '@/domain/talent/moments';
import { buildMusicHighlights, type TalentMusicHighlights } from '@/domain/talent/music-highlights';
import { buildPairData } from '@/domain/talent/pair-summary';
import { compareByDebut } from '@/domain/talent/talent-directory';
import {
  canonicalPair,
  mirrorPairSummary,
  type PairData,
  type TalentPair,
} from '@/domain/talent/talent-pair';
import { buildTalentProfile, type TalentProfile } from '@/domain/talent/talent-profile';
import type { FandomDataset, Stream, Talent } from '@/domain/types';
import { MUSIC_SLICE_CATEGORIES, type MusicVideo } from '@/domain/video/music';
import type { Locale } from '@/i18n/config';
import { localizeTalentNames } from '@/i18n/talent-name';

import { db } from './client';
import {
  type AirtimeTotalsView,
  type AnalyticsSnapshotsView,
  type BranchMatrixView,
  type CategoryTrendsView,
  type ComebackView,
  type DevotionIndexView,
  type FandomPulseView,
  type MusicRankingsView,
  type MusicSongView,
  type NowRisingView,
  type PredictionsView,
  type TalentMilestone,
  type TalentReplayView,
  toAirtimeTotals,
  toAnalyticsSnapshots,
  toBranchMatrix,
  toCategoryTrends,
  toComebacks,
  toDevotionIndex,
  toFandomPulse,
  toMusicRankings,
  toMusicSong,
  toMusicVideo,
  toNowRising,
  toPredictions,
  toStream,
  toTalent,
  toTalentGrowth,
  toTalentMilestone,
  toTalentReplay,
} from './mappers';
import {
  analyticsSnapshots,
  METRICS_SWEEPS_KEY,
  musicSongs,
  musicVideoGains,
  streamParticipants,
  streams,
  talentDevotion,
  talentGrowth,
  talentMilestones,
  talentReplay,
  talents,
  videoStats,
} from './schema';
import { ANALYTICS_TAG, MUSIC_TAG, STREAMS_TAG, TALENTS_TAG, talentTag } from './tags';

/**
 * Cached read layer for the dashboard.
 *
 * Each function is a Cache Components (`use cache`) entry point:
 *   - `cacheLife('hours')` gives ISR-style time-based revalidation — the data
 *     changes a few times a day at most, so an hourly window is appropriate.
 *   - `cacheTag(...)` lets the mutation layer invalidate precisely (per entity)
 *     via `updateTag`/`revalidateTag` instead of blowing away the whole route.
 *
 * The Drizzle query builder fully parameterizes every value, so these reads are
 * not susceptible to SQL injection. Results are mapped into the exact domain
 * models so the pure `src/domain` layer and the visual components are untouched.
 */

/**
 * Everyone, by debut date, then position in the roster file. Sorted here, not in the
 * database, so it's the same rule as `compareTalents` and the collation doesn't matter.
 */
export async function getTalents(): Promise<Talent[]> {
  'use cache';
  cacheLife('hours');
  cacheTag(TALENTS_TAG);

  const rows = await db.query.talents.findMany();

  return rows.map(toTalent).sort((a, b) => compareByDebut(a, b, ROSTER_ORDER));
}

export async function getStreams(): Promise<Stream[]> {
  'use cache';
  cacheLife('hours');
  cacheTag(STREAMS_TAG);

  const rows = await db.query.streams.findMany({
    // `raw_tags` and `description` are offline/audit-only columns — never read by
    // the dashboard. Excluding them keeps them out of the hot read path and,
    // crucially, off this query's build-time prerender, so adding offline-only
    // columns never couples a deploy to its migration landing in the DB first.
    // (`description`, added for the collab-decision audit, is exactly this case —
    // its prerender broke until it was excluded here.) The dashboard reads `tags`.
    columns: { rawTags: false, description: false },
    with: { participants: { columns: { talentId: true } } },
    orderBy: [asc(streams.startedAt), asc(streams.id)],
  });

  return rows.map((row) =>
    toStream(
      row,
      row.participants.map((participant) => participant.talentId),
    ),
  );
}

/**
 * Compose the full dataset. The two cached reads are independent, so they run in
 * parallel; each still has its own cache entry and tag.
 */
export async function getDataset(): Promise<FandomDataset> {
  const [talentList, streamList] = await Promise.all([getTalents(), getStreams()]);
  return { talents: talentList, streams: streamList };
}

/*
 * The collab view's numbers (#490). The page used to build them from the whole dataset
 * (~97k streams) on every request, and on Vercel the cached dataset read is effectively
 * never reused, so each visit read the whole `streams` table again (5-7 seconds). The
 * nightly analytics job now prebuilds them into three small `analytics_snapshots` rows
 * (`domain/collab/collab-snapshot.ts`); these read those rows and the roster only.
 *
 * Until a row of the current version exists for today's roster (right after a deploy,
 * before the next nightly run, or after a talent joins), each falls back to building from
 * the whole dataset as before, so the page never breaks; the numbers are the same either
 * way (`collab-snapshot.test.ts`). Tagged with `ANALYTICS_TAG` for the nightly refresh and
 * with the dataset's tags for the fallback. Names are localized inside, so the locale is
 * part of the key where a name is in the result.
 */

/** One collab snapshot row's payload, or undefined when the job hasn't written it. */
async function readCollabSnapshot(key: string): Promise<unknown> {
  const row = await db.query.analyticsSnapshots.findFirst({
    where: eq(analyticsSnapshots.key, key),
  });
  return row?.payload;
}

/**
 * Who the collab view suggests before anyone is chosen (#491): up to eight ids with the
 * most collabs in the last 30 days (`collab-suggestions.ts`). Ids and counts only, so one
 * entry for every locale. The window ends at the data's frontier (the newest stream, the
 * date of the page's 「取り込み済み」 note), as of the job's run or, built here, this
 * entry. No age cut-off: like the other snapshots it is as of the last run, and its
 * window never runs past the data it was built from, so nothing here depends on how long
 * this cached entry lives. The view shows them in roster order (§6.1).
 */
export async function getCollabSuggestions(): Promise<CollabSuggestion[]> {
  'use cache';
  cacheLife('hours');
  cacheTag(ANALYTICS_TAG, TALENTS_TAG, STREAMS_TAG);

  const [roster, payload] = await Promise.all([
    getTalents(),
    readCollabSnapshot(COLLAB_SUGGESTIONS_KEY),
  ]);
  const snapshot = parseCollabSuggestionsPayload(payload);
  const fromSnapshot = snapshot ? suggestionsFromSnapshot(snapshot, roster) : null;
  if (fromSnapshot) return fromSnapshot;

  const { streams: streamList } = await getDataset();
  // A row for another roster (someone joined since the job) still says where the job's
  // window ended: keep that end, the same night as the share's 「取り込み済み」 date, so a
  // collab after it can't put someone on the page.
  const end = snapshot
    ? new Date(snapshot.windowEnd)
    : suggestionWindowEnd(latestStreamStart(streamList), new Date());
  return rankCollabSuggestions(buildCollabActivity(roster, streamList, end));
}

/** Each year's share of collabs (no names, so one entry for every locale). */
export async function getCollabShare(): Promise<CollabShare> {
  'use cache';
  cacheLife('hours');
  cacheTag(ANALYTICS_TAG, STREAMS_TAG);

  const snapshot = parseCollabSharePayload(await readCollabSnapshot(COLLAB_SHARE_KEY));
  if (snapshot) return snapshot.share;
  return buildCollabShare(await getStreams());
}

/**
 * One talent's partners for the collab view's map, with names for `locale`, as
 * `buildTalentProfile` gives them for the whole roster. Null when the id isn't on it.
 */
export async function getCollabEgo(
  talentId: string,
  locale: Locale,
): Promise<CollabEgoData | null> {
  'use cache';
  cacheLife('hours');
  cacheTag(ANALYTICS_TAG, TALENTS_TAG, STREAMS_TAG, talentTag(talentId));

  const [roster, payload] = await Promise.all([getTalents(), readCollabSnapshot(COLLAB_EGOS_KEY)]);
  const localized = localizeTalentNames(roster, locale);
  const snapshot = parseCollabEgosPayload(payload);
  const fromSnapshot = snapshot ? egoFromSnapshot(snapshot, talentId, localized) : null;
  if (fromSnapshot) return fromSnapshot;

  const talent = localized.find((candidate) => candidate.id === talentId);
  if (!talent) return null;
  const { streams: streamList } = await getDataset();
  const profile = buildTalentProfile(talent, localized, streamList, {
    collaboratorsLimit: Number.POSITIVE_INFINITY,
  });
  return egoFromProfile(profile);
}

/** Everything the `/talents/[talentId]` page needs, already derived and small. */
export interface TalentPageData {
  profile: TalentProfile;
  /** Built from hosted videos only. Null when no year has enough of them. */
  direction: TalentDirection | null;
}

/** Only what the derivations on a talent's page use: a {@link StreamFacts} without its participants. */
const STREAM_FACT_COLUMNS = {
  id: true,
  // Its hashtags join one event's views from several channels into one collab (#426).
  title: true,
  hostId: true,
  startedAt: true,
  durationMin: true,
  kind: true,
  tags: true,
} as const;

/**
 * Scoped, cached read for one talent's detail page.
 *
 * Unlike `getDataset()` — which loads *every* talent and stream and is shared by
 * the dashboards — this reads only the rows one talent's page needs and returns
 * the *derived* (small) profile, so a cold serverless request transfers a tiny
 * result set instead of the whole `streams` table (see ARCHITECTURE §4, Levers
 * 1–3). Cache keys include the serialized arguments, so each `(talentId, locale)`
 * is its own compact entry.
 *
 * Equivalence to the old whole-dataset path is exact: `buildTalentProfile` only
 * inspects streams where the talent is host or participant and only resolves
 * collaborator rows, and `buildCategoryTrends` only sees hosted streams — all of
 * which are fetched here. Hosted streams are read by host, so they're present even if
 * a row ever omits its host from the participant edges. The second read covers only
 * the other streams they took part in, so no stream is read twice (#289). Neither
 * reads the description, which no derivation uses; the title is read for its hashtags,
 * which join one event's views into one collab (#426).
 *
 * Returns `null` when the talent does not exist, so the caller renders `notFound()`.
 */
export async function getTalentPageData(
  talentId: string,
  locale: Locale,
): Promise<TalentPageData | null> {
  'use cache';
  cacheLife('hours');
  // Coarse tags keep existing ingestion/admin invalidation (`revalidateTag`/
  // `updateTag` on STREAMS_TAG/TALENTS_TAG) busting this entry; the precise
  // per-talent tag is additive for future fine-grained invalidation.
  cacheTag(TALENTS_TAG, STREAMS_TAG, talentTag(talentId));

  // 1. The subject talent. Absent → signal not-found to the caller.
  const talentRow = await db.query.talents.findFirst({
    where: eq(talents.id, talentId),
  });
  if (!talentRow) return null;

  // 2a. Streams this talent hosted (uses `streams_host_id_idx`).
  // 2b. Stream ids this talent participated in (uses `stream_participants_talent_id_idx`).
  const [hostedRows, participationRows] = await Promise.all([
    db.query.streams.findMany({
      where: eq(streams.hostId, talentId),
      columns: STREAM_FACT_COLUMNS,
      with: { participants: { columns: { talentId: true } } },
      orderBy: [asc(streams.startedAt), asc(streams.id)],
    }),
    db.query.streamParticipants.findMany({
      where: eq(streamParticipants.talentId, talentId),
      columns: { streamId: true },
    }),
  ]);

  // 2c. Hydrate the streams they took part in but didn't host (with their participants).
  const hostedIds = new Set(hostedRows.map((row) => row.id));
  const guestIds = participationRows
    .map((row) => row.streamId)
    .filter((streamId) => !hostedIds.has(streamId));
  const guestRows = guestIds.length
    ? await db.query.streams.findMany({
        where: inArray(streams.id, guestIds),
        columns: STREAM_FACT_COLUMNS,
        with: { participants: { columns: { talentId: true } } },
        orderBy: [asc(streams.startedAt), asc(streams.id)],
      })
    : [];

  // The two reads share no ids, so each stream is here once. Order matches the
  // shared `getStreams()` read (started_at, id) so derivations stay deterministic.
  const relevantStreams = [...hostedRows, ...guestRows]
    .map((row) =>
      toStream(
        row,
        row.participants.map((participant) => participant.talentId),
      ),
    )
    .sort((a, b) => a.startedAt.localeCompare(b.startedAt) || a.id.localeCompare(b.id));

  // Collaborator ids — exactly the set `buildTalentProfile` will look up: other
  // participants of streams this talent took part in.
  const collaboratorIds = new Set<string>();
  for (const stream of relevantStreams) {
    if (!stream.participantIds.includes(talentId)) continue;
    for (const id of stream.participantIds) {
      if (id !== talentId) collaboratorIds.add(id);
    }
  }

  const collaboratorRows = collaboratorIds.size
    ? await db.query.talents.findMany({
        where: inArray(talents.id, Array.from(collaboratorIds)),
      })
    : [];

  // Localize self + collaborators inside the cache scope (locale is in the key),
  // so collaborator/heading names resolve to the active locale on a cache hit
  // with no re-derivation. Then derive exactly as the page used to.
  const roster = localizeTalentNames([talentRow, ...collaboratorRows].map(toTalent), locale);
  const self = roster.find((talent) => talent.id === talentId) ?? toTalent(talentRow);

  const profile = buildTalentProfile(self, roster, relevantStreams);
  const hostedStreams = relevantStreams.filter((stream) => stream.hostId === talentId);
  // Only the years: the direction is all the page shows of the trends (#388).
  const direction = buildDirection(
    buildCategoryTrends(hostedStreams, 'year').buckets,
    hostedStreams.map((stream) => stream.startedAt),
  );

  return { profile, direction };
}

/**
 * One talent's milestone records, for the 盛り上がった動画 list (#387) and the share card.
 *
 * A tiny, per-talent scoped read (the `(talent_id, kind)` PK keeps at most one row
 * per kind), tagged with the precise `talentTag(id)` so the nightly analytics job's
 * UPSERTs invalidate exactly this entry — and the coarse `TALENTS_TAG` so existing
 * roster invalidation still busts it. Ordered by `kind` (`most_viewed_stream`
 * before `nth_game_stream`) for a stable card order; returns `[]` when the talent
 * has no milestone yet (the component renders an encouraging empty state, never a
 * deficit).
 */
export async function getTalentMilestones(talentId: string): Promise<TalentMilestone[]> {
  'use cache';
  cacheLife('hours');
  // `ANALYTICS_TAG` too: the nightly job rewrites milestones, and the page sets them
  // beside `getTalentTopVideos`, which refreshes on that tag.
  cacheTag(ANALYTICS_TAG, TALENTS_TAG, talentTag(talentId));

  const rows = await db.query.talentMilestones.findMany({
    where: eq(talentMilestones.talentId, talentId),
    orderBy: [asc(talentMilestones.kind)],
  });

  return rows.map(toTalentMilestone);
}

/**
 * One talent's growth-trend series — the daily view totals the talent page turns into
 * weekly gains (#386) — read from the single `talent_growth` row the nightly job UPSERTs.
 *
 * This used to derive the series per request from `video_stats_history`, which could not stay
 * bounded (#190): `video_id IN (…every hosted video…) ORDER BY captured_at DESC LIMIT 5000`
 * cannot be answered from the `(video_id, captured_at)` PK in index order, so Postgres fetched
 * every matching row and sorted it — growing forever with the history — while the 5,000-row cap
 * that bounded the result would, once history deepened, have truncated a 3,000-video talent's
 * 90-day window to under two sweeps. The nightly rollup reads history under a per-video cap (a
 * job-side concern) and stores the finished series, so the request path is one small row.
 *
 * Tagged with the precise `talentTag(id)` + coarse `ANALYTICS_TAG`/`STREAMS_TAG`, so both the
 * nightly cache-bust and ingestion/admin invalidation refresh it. Returns the empty series —
 * `hasData: false` — when no rollup exists yet (a talent who hosts nothing, a metrics sweep
 * that has not populated history, or a fresh database), so the component renders its
 * encouraging empty state.
 */
export async function getTalentGrowth(talentId: string): Promise<GrowthSeries> {
  'use cache';
  cacheLife('hours');
  cacheTag(ANALYTICS_TAG, STREAMS_TAG, talentTag(talentId));

  const row = await db.query.talentGrowth.findFirst({
    where: eq(talentGrowth.talentId, talentId),
  });
  return toTalentGrowth(row);
}

/**
 * Whole-dataset macro snapshots for the Persona B dashboard (UI_SPEC §3.4–§3.5).
 *
 * `analytics_snapshots` holds a handful of keyed JSONB rows (the nightly job's
 * curated aggregates), so this reads the table whole — cheap, and crucially **not**
 * a per-render derivation over `streams` (ARCHITECTURE §3). Tagged with
 * `ANALYTICS_TAG` so the nightly job's UPSERTs invalidate the dashboard on the next
 * revalidation. Returns nulls when a snapshot is absent so each component falls
 * back to its empty state; `computedAt` carries the "data as of" provenance.
 */
export async function getAnalyticsSnapshots(): Promise<AnalyticsSnapshotsView> {
  'use cache';
  cacheLife('hours');
  cacheTag(ANALYTICS_TAG);

  // Not the metrics sweep's run log (#412): no board reads it, and it grows with every run.
  // Nor the collab view's snapshots (#490): only that view reads them, and they are the
  // biggest rows (every talent's partners).
  const rows = await db.query.analyticsSnapshots.findMany({
    where: notInArray(analyticsSnapshots.key, [METRICS_SWEEPS_KEY, ...COLLAB_SNAPSHOT_KEYS]),
  });
  return toAnalyticsSnapshots(rows);
}

/**
 * The category trends (#190) — the stream mix over time at all three granularities, read
 * from the single `category_trends` snapshot row the nightly job UPSERTs.
 *
 * Before this read, `/tags` called `getStreams()` and ran three O(streams) aggregations
 * **per request**; `use cache` does not survive between Vercel serverless invocations
 * (ARCHITECTURE §3.2), so every cold instance paid the whole-table scan again. A dedicated
 * read (not folded into {@link getAnalyticsSnapshots}) keeps the three-granularity payload
 * off the pages that don't render trends. Returns `null` trends when the snapshot is
 * absent — the reality until the nightly job has run once — so the board shows its empty
 * state rather than silently re-deriving from the whole table.
 */
export async function getCategoryTrends(): Promise<CategoryTrendsView> {
  'use cache';
  cacheLife('hours');
  cacheTag(ANALYTICS_TAG);

  const row = await db.query.analyticsSnapshots.findFirst({
    where: eq(analyticsSnapshots.key, 'category_trends'),
  });
  return toCategoryTrends(row);
}

/**
 * The cross-branch collaboration matrix (#190) — all-time plus one matrix per observed
 * year, read from the single `branch_matrix` snapshot row the nightly job UPSERTs. Same
 * rationale as {@link getCategoryTrends}: this replaced a per-request
 * `buildBranchMatrixByYear` over every stream. Cell counts only — the payload names no
 * talent.
 */
export async function getBranchMatrix(): Promise<BranchMatrixView> {
  'use cache';
  cacheLife('hours');
  cacheTag(ANALYTICS_TAG);

  const row = await db.query.analyticsSnapshots.findFirst({
    where: eq(analyticsSnapshots.key, 'branch_matrix'),
  });
  return toBranchMatrix(row);
}

/**
 * Per-talent hosted airtime totals (#190), read from the single `airtime_leaderboard`
 * snapshot row the nightly job UPSERTs — replacing a per-request `buildAirtimeLeaderboard`
 * over every stream.
 *
 * The snapshot stores **ids and totals only**. The caller ranks them against the live,
 * locale-resolved roster (`airtimeLeaderboardFromTotals`), so a renamed talent, a
 * re-colored brand, or a different locale never renders from a nightly-frozen copy — and
 * the name-based tiebreak stays locale-correct.
 */
export async function getAirtimeTotals(): Promise<AirtimeTotalsView> {
  'use cache';
  cacheLife('hours');
  cacheTag(ANALYTICS_TAG);

  const row = await db.query.analyticsSnapshots.findFirst({
    where: eq(analyticsSnapshots.key, 'airtime_leaderboard'),
  });
  return toAirtimeTotals(row);
}

/**
 * The "Now Rising" board (#111) — the curated top-N streams ranked by per-talent
 * baseline-relative view velocity, read from the single `now_rising` snapshot row the
 * nightly job UPSERTs. A dedicated read (not folded into {@link getAnalyticsSnapshots})
 * so the momentum board can be cached and revalidated independently.
 *
 * Reads only the precomputed JSONB — never a per-request derivation over
 * `video_stats_history` (ARCHITECTURE §3); only the curated top-N (id, talent, rate,
 * z-score, bounded sparkline) is returned, never raw history. Tagged with `ANALYTICS_TAG`
 * so the nightly UPSERT invalidates it on the next revalidation. Returns an empty board
 * when the snapshot is absent (the reality until the metrics sweep populates history), so
 * the component renders its encouraging empty state.
 */
export async function getNowRising(): Promise<NowRisingView> {
  'use cache';
  cacheLife('hours');
  cacheTag(ANALYTICS_TAG);

  const row = await db.query.analyticsSnapshots.findFirst({
    where: eq(analyticsSnapshots.key, 'now_rising'),
  });
  return toNowRising(row);
}

/**
 * The "Fandom Pulse" heartbeat (#113) — a short, windowed series of the whole roster's
 * summed per-day view velocity (one point per metrics sweep), read from the single
 * `fandom_pulse` snapshot row the nightly job UPSERTs. A dedicated read (not folded into
 * {@link getAnalyticsSnapshots}) so the ambient homepage line can be cached and revalidated
 * independently.
 *
 * Reads only the precomputed JSONB — never a per-request derivation over
 * `video_stats_history` (ARCHITECTURE §3); only the bounded heartbeat is returned, never raw
 * history. Tagged with `ANALYTICS_TAG` so the nightly UPSERT (and the post-job
 * `revalidate-analytics` bust, #114) invalidates it. Returns an empty heartbeat when the
 * snapshot is absent (the reality until the metrics sweep populates history), so the
 * component renders its encouraging empty state.
 */
export async function getFandomPulse(): Promise<FandomPulseView> {
  'use cache';
  cacheLife('hours');
  cacheTag(ANALYTICS_TAG);

  const row = await db.query.analyticsSnapshots.findFirst({
    where: eq(analyticsSnapshots.key, 'fandom_pulse'),
  });
  return toFandomPulse(row);
}

/**
 * "The Comeback" board (#123) — the curated top-N *older, dormant* streams that are surging again,
 * read from the single `comebacks` snapshot row the nightly job UPSERTs. A dedicated read (not
 * folded into {@link getAnalyticsSnapshots}) so the resurgence board can be cached and revalidated
 * independently.
 *
 * Reads only the precomputed JSONB — never a per-request derivation over `video_stats_history`
 * (ARCHITECTURE §3); only the curated top-N (id, talent, current + baseline rate, surge ratio, age,
 * bounded sparkline) is returned, never raw history. Tagged with `ANALYTICS_TAG` so the nightly
 * UPSERT (and the post-job `revalidate-analytics` bust, #114) invalidates it. Returns an empty board
 * when the snapshot is absent (the reality until the metrics sweep populates history), so the
 * component renders its encouraging empty state.
 */
export async function getComebacks(): Promise<ComebackView> {
  'use cache';
  cacheLife('hours');
  cacheTag(ANALYTICS_TAG);

  const row = await db.query.analyticsSnapshots.findFirst({
    where: eq(analyticsSnapshots.key, 'comebacks'),
  });
  return toComebacks(row);
}

/**
 * "Crystal Ball" board (#124) — the curated top-N per-video ETA countdowns to the next round-number
 * view milestone ("Road to 1M"), read from the single `predictions` snapshot row the nightly job
 * UPSERTs. A dedicated read (not folded into {@link getAnalyticsSnapshots}) so the countdown board
 * can be cached and revalidated independently.
 *
 * Reads only the precomputed JSONB — never a per-request linear fit over `video_stats_history`
 * (ARCHITECTURE §3); only the curated, bounded board (id, talent, current/target, the ETA *range*,
 * progress fraction) is returned, never raw history. Tagged with `ANALYTICS_TAG` so the nightly
 * UPSERT (and the post-job `revalidate-analytics` bust, #114) invalidates it. Returns an empty board
 * when the snapshot is absent (the reality until the metrics sweep populates history), so the
 * component renders its encouraging empty state.
 */
export async function getPredictions(): Promise<PredictionsView> {
  'use cache';
  cacheLife('hours');
  cacheTag(ANALYTICS_TAG);

  const row = await db.query.analyticsSnapshots.findFirst({
    where: eq(analyticsSnapshots.key, 'predictions'),
  });
  return toPredictions(row);
}

/**
 * One talent's "Devotion Index" (愛され度, #112) — the view-weighted warmth (`likes/views`)
 * and conversation (`comments/views`) ratios plus the most-loved upload, read from the single
 * `talent_devotion` row the nightly job UPSERTs.
 *
 * A tiny, per-talent scoped read of the precomputed rollup — never a per-request derivation
 * over `video_stats` (ARCHITECTURE §3). Tagged with the precise `talentTag(id)` so the nightly
 * UPSERT invalidates exactly this entry, and the coarse `STREAMS_TAG` so ingestion/admin
 * invalidation still busts it (mirrors `getTalentMilestones` / `getTalentGrowth`). The ratios
 * stay nullable so a hidden count renders as an omitted texture, never a fabricated `0%`. The
 * like-rate record (`topVideo`) feeds the 盛り上がった動画 list (#387); this read is a
 * pure table lookup. Returns the empty view
 * — ratios `null` — when the rollup is absent (the reality until the metrics sweep populates
 * `video_stats`), so the component renders its encouraging empty state.
 */
export async function getDevotionIndex(talentId: string): Promise<DevotionIndexView> {
  'use cache';
  cacheLife('hours');
  cacheTag(STREAMS_TAG, talentTag(talentId));

  const row = await db.query.talentDevotion.findFirst({
    where: eq(talentDevotion.talentId, talentId),
  });
  return toDevotionIndex(row);
}

/**
 * One talent's "Resonance Replay" story (#133, epic #131 "The Time Machine") — the bounded,
 * downsampled bar-chart-race frames + the comment-velocity event chapters, read from the single
 * `talent_replay` row the nightly job UPSERTs.
 *
 * A tiny, per-talent scoped read of the precomputed rollup — never a per-request downsample over
 * `video_stats_history` (ARCHITECTURE §3). Tagged with the precise `talentTag(id)` and the coarse
 * `ANALYTICS_TAG` so the nightly job's post-rollup cache-bust (`POST /api/revalidate-analytics`,
 * #114, which marks `ANALYTICS_TAG` stale) refreshes exactly this read from the next visit on — the
 * invalidation story #133 asks for, with no new infra. The payload is already bounded + strict
 * (frame timestamps reconstructed client-side from the bounds), so only the small story crosses the
 * RSC boundary, never raw history. Returns the empty view — `racers`/`chapters` empty — when the
 * rollup is absent (the reality until the metrics sweep populates enough history), so the component
 * renders its encouraging empty state.
 */
export async function getTalentReplay(talentId: string): Promise<TalentReplayView> {
  'use cache';
  cacheLife('hours');
  cacheTag(ANALYTICS_TAG, talentTag(talentId));

  const row = await db.query.talentReplay.findFirst({
    where: eq(talentReplay.talentId, talentId),
  });
  return toTalentReplay(row);
}

/**
 * One song's precomputed rollup (#158) — the `music_songs` row the nightly job UPSERTs, read for the
 * future "same-song" hub. A tiny, key-scoped lookup of the derived table — never a per-request
 * re-grouping of the whole `cover`/`original` slice (ARCHITECTURE §3, ruling D2).
 *
 * **Explicit columns** (never `SELECT *`) — the description-prerender lesson (`getStreams` /
 * `getMusicCatalog`): a scoped read of a derived table only ever pulls the columns it needs.
 * Tagged with `ANALYTICS_TAG` (the tag the nightly `revalidate-analytics` bust hits, #114) plus the
 * precise `MUSIC_TAG`. `totalViews` stays nullable so a hidden-view song renders as unknown, never a
 * fabricated `0`. Returns `null` when the song is absent, which the hub page maps to `notFound()`.
 */
export async function getMusicSong(songKey: string): Promise<MusicSongView | null> {
  'use cache';
  cacheLife('hours');
  cacheTag(ANALYTICS_TAG, MUSIC_TAG);

  const rows = await db
    .select({
      songKey: musicSongs.songKey,
      displayName: musicSongs.displayName,
      videoCount: musicSongs.videoCount,
      talentCount: musicSongs.talentCount,
      totalViews: musicSongs.totalViews,
      originalCount: musicSongs.originalCount,
      coverCount: musicSongs.coverCount,
      videos: musicSongs.videos,
      computedAt: musicSongs.computedAt,
    })
    .from(musicSongs)
    .where(eq(musicSongs.songKey, songKey))
    .limit(1);
  return toMusicSong(rows[0]);
}

/**
 * The "Music Rankings" boards (#158) — songs (never talents, no-shaming G3) ranked by 7-/30-day view
 * growth plus the newest arrivals, read from the single `music_rankings` snapshot row the nightly job
 * UPSERTs. A dedicated read of the precomputed JSONB — never a per-request scan of
 * `video_stats_history` (ARCHITECTURE §3); only the curated top-N crosses the boundary, never raw
 * history.
 *
 * Tagged with `ANALYTICS_TAG` (the tag the post-job `revalidate-analytics` bust hits, #114) plus the
 * precise `MUSIC_TAG`. Returns empty boards when the snapshot is absent (the reality until the metrics
 * sweep populates history), so the components render their encouraging empty state. `observationStart`
 * carries the "since tracking began" note for the young history window.
 */
export async function getMusicRankings(): Promise<MusicRankingsView> {
  'use cache';
  cacheLife('hours');
  cacheTag(ANALYTICS_TAG, MUSIC_TAG);

  const row = await db.query.analyticsSnapshots.findFirst({
    where: eq(analyticsSnapshots.key, 'music_rankings'),
  });
  return toMusicRankings(row);
}

/** One row of the song catalog — the summary columns only, never the `videos` JSONB. */
export interface SongCatalogEntry {
  songKey: string;
  displayName: string;
  videoCount: number;
  talentCount: number;
}

/**
 * The whole song catalog for `/music/songs` (#256) — every song the nightly job
 * has derived, ordered most-covered first.
 *
 * **Explicit columns, and deliberately NOT the `videos` JSONB**: that column holds every
 * version of every song and is what makes `music_songs` big on the wire. The collection
 * needs a name and two counts per row, so ~2.7K of those is a small payload the page can
 * filter and page in memory — the same shape as the video catalog (`getMusicCatalog`),
 * and no per-request re-grouping of the whole slice (ARCHITECTURE §3).
 *
 * There is no `videoCount >= 2` floor: a song only one talent has sung is still a song,
 * and hiding it from the catalog would make the collection disagree with the hubs it
 * links to. Rows may still have old keys, so pages pass them to `mergeStoredSongs`.
 */
export async function getSongCatalog(): Promise<SongCatalogEntry[]> {
  'use cache';
  cacheLife('hours');
  cacheTag(ANALYTICS_TAG, MUSIC_TAG);

  return db
    .select({
      songKey: musicSongs.songKey,
      displayName: musicSongs.displayName,
      videoCount: musicSongs.videoCount,
      talentCount: musicSongs.talentCount,
    })
    .from(musicSongs)
    .orderBy(desc(musicSongs.videoCount), desc(musicSongs.talentCount), asc(musicSongs.songKey));
}

/**
 * Views each of a talent's music videos gained in its last 7 days (「この7日」, #432), by video
 * id: the ones they posted or took part in that the nightly `music_video_gains` rollup has a gain
 * for. A video it has none for (no record 7 days ago) is missing, and shows 「—」. Empty until the
 * job first runs after the migration, so the pages show 「—」 and no estimates rather than fail.
 *
 * Each gain comes with the days it really spans (`to_at − from_at`, about 6 to 7+), so the
 * estimate divides by those, not by 7. A plain record, so it crosses the cache and the RSC
 * boundary as is. Tagged {@link ANALYTICS_TAG} so the job's revalidation ping refreshes it with
 * the other rollups.
 */
export async function getTalentSongGains(talentId: string): Promise<SongGains> {
  'use cache';
  cacheLife('hours');
  cacheTag(ANALYTICS_TAG, MUSIC_TAG, talentTag(talentId));

  const tookPart = db
    .select({ id: streamParticipants.streamId })
    .from(streamParticipants)
    .where(eq(streamParticipants.talentId, talentId));
  const rows = await db
    .select({
      videoId: musicVideoGains.videoId,
      viewsGained: musicVideoGains.viewsGained,
      fromAt: musicVideoGains.fromAt,
      toAt: musicVideoGains.toAt,
    })
    .from(musicVideoGains)
    .innerJoin(streams, eq(streams.id, musicVideoGains.videoId))
    .where(or(eq(streams.hostId, talentId), inArray(streams.id, tookPart)));
  return Object.fromEntries(
    rows.map((row) => [
      row.videoId,
      {
        views: row.viewsGained,
        days: (row.toAt.getTime() - row.fromAt.getTime()) / 86_400_000,
      },
    ]),
  );
}

/** A talent's songs and pictures. When their counts were read is in the page's summary. */
export type TalentMusicView = TalentMusicHighlights;

/**
 * The songs and pictures on a talent's page. Returns only the music they posted
 * or took part in, but the database may check the whole music slice to find it:
 * the host and participant conditions are joined by OR. Only the few picked
 * videos are cached. `participantIds` isn't needed for the picking, so it isn't
 * read.
 */
export async function getTalentMusic(talentId: string): Promise<TalentMusicView> {
  'use cache';
  cacheLife('hours');
  cacheTag(STREAMS_TAG, MUSIC_TAG, talentTag(talentId));

  const tookPart = db
    .select({ id: streamParticipants.streamId })
    .from(streamParticipants)
    .where(eq(streamParticipants.talentId, talentId));
  const rows = await db
    .select({
      id: streams.id,
      title: streams.title,
      hostId: streams.hostId,
      startedAt: streams.startedAt,
      durationMin: streams.durationMin,
      kind: streams.kind,
      tags: streams.tags,
      viewCount: videoStats.viewCount,
      likeCount: videoStats.likeCount,
      commentCount: videoStats.commentCount,
    })
    .from(streams)
    .leftJoin(videoStats, eq(videoStats.videoId, streams.id))
    .where(
      and(
        arrayOverlaps(streams.tags, [...MUSIC_SLICE_CATEGORIES]),
        or(eq(streams.hostId, talentId), inArray(streams.id, tookPart)),
      ),
    );

  return buildMusicHighlights(
    rows.map((row) => toMusicVideo(row, [row.hostId])),
    talentId,
  );
}

/** One recent upload on a talent's page — everything the card needs, nothing more. */
export interface RecentStream {
  /** YouTube video id; the thumbnail URL is derived from it (zero API quota). */
  id: string;
  title: string;
  /** ISO-8601. */
  startedAt: string;
  durationMin: number;
  /** Canonical tags, for the category badge. */
  tags: string[];
}

/** How many recent uploads the talent page shows when it doesn't ask for a specific number. */
const RECENT_STREAMS_LIMIT = 8;

/**
 * A talent's most recent hosted streams (epic #222, issue #226) — a **light**,
 * bounded per-talent read for the detail page's Recent Videos strip: five lean
 * columns, `ORDER BY started_at DESC LIMIT n`, served by `streams_host_id_idx`.
 * No participant join (this is "what they uploaded", not "what they appeared
 * on") and no `video_stats` join — the strip shows no metrics, so it needs none.
 *
 * Thumbnails are derived client-side from `id` (`i.ytimg.com/vi/<id>/…`), so
 * this adds **zero YouTube API quota** and no request-path fetching: the page
 * still reads the database only.
 *
 * Tagged `STREAMS_TAG` + the precise `talentTag(id)`, like the other per-talent
 * reads, so an ingest for one talent doesn't bust every talent's entry.
 */
export async function getTalentRecentStreams(
  talentId: string,
  limit: number = RECENT_STREAMS_LIMIT,
): Promise<RecentStream[]> {
  'use cache';
  cacheLife('hours');
  cacheTag(STREAMS_TAG, talentTag(talentId));

  const rows = await db
    .select({
      id: streams.id,
      title: streams.title,
      startedAt: streams.startedAt,
      durationMin: streams.durationMin,
      tags: streams.tags,
    })
    .from(streams)
    .where(eq(streams.hostId, talentId))
    // `id` breaks ties deterministically when two uploads share a timestamp.
    .orderBy(desc(streams.startedAt), asc(streams.id))
    .limit(limit);

  return rows.map((row) => ({
    id: row.id,
    title: row.title,
    startedAt: row.startedAt.toISOString(),
    durationMin: row.durationMin,
    tags: row.tags,
  }));
}

/** The second talent's participation, for the pair's self-join. */
const partnerParticipants = alias(streamParticipants, 'partner_participants');

/**
 * Both talents in the stream, by the talent page's rule: both are in its
 * `stream_participants`, whoever hosted it (`buildTalentProfile`'s
 * collaborator count). The join is in the database: the first talent's rows (by
 * `stream_participants_talent_id_idx`), the second's by the primary key, then the stream.
 */
const partnerJoin = (pair: TalentPair) =>
  and(
    eq(partnerParticipants.streamId, streamParticipants.streamId),
    eq(partnerParticipants.talentId, pair.second),
  );

/**
 * Everything the pair page shows for a pair in code-unit order (#426, #430): the
 * sessions both were in, the videos and Shorts, by whose channel and by year, and the
 * sessions' videos themselves. Grouping videos into sessions compares their times and
 * titles, so the pair's videos are read (seven lean columns and the view count; a few
 * hundred rows for the busiest pairs) and `buildPairData` groups them, with the
 * function the talent page's count comes from. Sorting, filtering and paging are done
 * on this in code, so there is one entry per pair, whatever the URL asks.
 *
 * Tagged like the other per-talent reads: `STREAMS_TAG`, so ingestion's invalidation
 * refreshes it, and both talents' own tags. The view counts are the metrics sweep's
 * (`video_stats`): they are as fresh as this entry, a few hours at most.
 */
async function getCanonicalPairData(pair: TalentPair): Promise<PairData> {
  'use cache';
  cacheLife('hours');
  cacheTag(STREAMS_TAG, talentTag(pair.first), talentTag(pair.second));

  const rows = await db
    .select({
      id: streams.id,
      title: streams.title,
      hostId: streams.hostId,
      startedAt: streams.startedAt,
      durationMin: streams.durationMin,
      tags: streams.tags,
      views: videoStats.viewCount,
    })
    .from(streamParticipants)
    .innerJoin(partnerParticipants, partnerJoin(pair))
    .innerJoin(streams, eq(streams.id, streamParticipants.streamId))
    .leftJoin(videoStats, eq(videoStats.videoId, streams.id))
    .where(eq(streamParticipants.talentId, pair.first));

  return buildPairData(
    rows.map((row) => ({ ...row, startedAt: row.startedAt.toISOString() })),
    pair,
  );
}

/**
 * What `/talents/[a]/with/[b]` shows for two talents: the numbers, the sessions and the
 * Shorts (`PairData`). The page sorts, filters and pages the sessions in code
 * (`selectPairPage`), so the URL's `?sort=`, `?host=` and `?page=` never make a cache
 * entry of their own.
 *
 * Either order of the pair (`pair.first` is whose page you came from) reads the same
 * entry, keyed by the pair in code-unit order; the numbers by whose channel are
 * swapped here. The videos name their channel by id, so they need no swapping.
 * Nothing is read from YouTube.
 */
export async function getTalentPairData(pair: TalentPair): Promise<PairData> {
  const sorted = canonicalPair(pair.first, pair.second);
  const data = await getCanonicalPairData(sorted);
  return sorted.first === pair.first ? data : { ...data, summary: mirrorPairSummary(data.summary) };
}

/**
 * The few videos the talent page's 盛り上がった動画 list names (#387) — the comment-spike
 * chapters, the milestone records and the highest-like-rate upload, at most ~11 ids. Five lean
 * columns by primary key, so `buildTalentMoments` can class each as MV・歌 or 配信 and date the
 * records. Keyed by the talent too, so the entry is busted with the rest of their page.
 */
export async function getTalentMomentVideos(
  talentId: string,
  videoIds: string[],
): Promise<MomentVideo[]> {
  'use cache';
  cacheLife('hours');
  cacheTag(STREAMS_TAG, talentTag(talentId));

  if (videoIds.length === 0) return [];
  const rows = await db
    .select({
      id: streams.id,
      title: streams.title,
      startedAt: streams.startedAt,
      durationMin: streams.durationMin,
      tags: streams.tags,
    })
    .from(streams)
    .where(inArray(streams.id, videoIds));

  return rows.map((row) => ({
    id: row.id,
    title: row.title,
    startedAt: row.startedAt.toISOString(),
    durationMin: row.durationMin,
    tags: row.tags,
  }));
}

/** One of a talent's most-viewed videos. */
export interface TopVideo {
  /** YouTube video id. */
  id: string;
  title: string;
  /** Views at the latest metrics sweep. */
  viewCount: number;
}

/**
 * A talent's most-viewed videos on their own channel (#386): hosted videos only,
 * by their latest `video_stats` view count, most first. A video whose count was
 * never read (or is hidden) is left out rather than ranked as 0. `id` breaks ties,
 * so the order is stable.
 *
 * Bounded per talent: the host filter is served by `streams_host_id_idx` and the
 * join by the `video_stats` primary key. Tagged like the other per-talent reads, plus
 * `ANALYTICS_TAG` so it refreshes with the growth numbers after the nightly job.
 */
export async function getTalentTopVideos(talentId: string, limit: number): Promise<TopVideo[]> {
  'use cache';
  cacheLife('hours');
  cacheTag(ANALYTICS_TAG, STREAMS_TAG, talentTag(talentId));

  const rows = await db
    .select({ id: streams.id, title: streams.title, viewCount: videoStats.viewCount })
    .from(streams)
    .innerJoin(videoStats, eq(videoStats.videoId, streams.id))
    .where(and(eq(streams.hostId, talentId), isNotNull(videoStats.viewCount)))
    .orderBy(desc(videoStats.viewCount), asc(streams.id))
    .limit(limit);

  return rows.flatMap((row) =>
    row.viewCount === null ? [] : [{ id: row.id, title: row.title, viewCount: row.viewCount }],
  );
}

/**
 * How far the import has reached: the newest `started_at` of any video, as ISO-8601,
 * or null with no videos. The talent page says 「動画は{date}まで取り込み済み」 with it
 * (#385), so a reader can tell "no videos yet" from "the import is behind".
 *
 * Site-wide on purpose: a talent who hasn't posted lately isn't behind. One
 * aggregate row, so it costs one scan per cache window, and every talent page shares
 * the entry. Tagged `STREAMS_TAG`, so an ingest refreshes it.
 */
export async function getLatestStreamDate(): Promise<string | null> {
  'use cache';
  cacheLife('hours');
  cacheTag(STREAMS_TAG);

  const [row] = await db.select({ latest: max(streams.startedAt) }).from(streams);
  return row?.latest ? row.latest.toISOString() : null;
}

/**
 * One talent's karaoke streams that are outside the music slice: tagged
 * `singing_stream` but not `cover`, `original` or `dance` (#428). Their music page's
 * 歌枠 tab (and Shorts tab, for a karaoke Short) needs them; `getMusicCatalog` leaves
 * them out, so `/music` and its counts stay as they are. Hosted or taken part in,
 * newest first, as {@link MusicVideo}s with the catalog's columns.
 *
 * Per talent, so it reads one talent's rows, and tagged with `talentTag(id)` as well
 * as `STREAMS_TAG` and `MUSIC_TAG`, so an ingest refreshes it with the catalog.
 */
export async function getTalentKaraokeVideos(talentId: string): Promise<MusicVideo[]> {
  'use cache';
  cacheLife('hours');
  cacheTag(STREAMS_TAG, MUSIC_TAG, talentTag(talentId));

  const rows = await db
    .select({
      id: streams.id,
      title: streams.title,
      hostId: streams.hostId,
      startedAt: streams.startedAt,
      durationMin: streams.durationMin,
      kind: streams.kind,
      tags: streams.tags,
      viewCount: videoStats.viewCount,
      likeCount: videoStats.likeCount,
      commentCount: videoStats.commentCount,
    })
    .from(streams)
    .leftJoin(videoStats, eq(videoStats.videoId, streams.id))
    .leftJoin(
      streamParticipants,
      and(eq(streamParticipants.streamId, streams.id), eq(streamParticipants.talentId, talentId)),
    )
    .where(
      and(
        arrayContains(streams.tags, ['singing_stream']),
        not(arrayOverlaps(streams.tags, [...MUSIC_SLICE_CATEGORIES])),
        or(eq(streams.hostId, talentId), isNotNull(streamParticipants.talentId)),
      ),
    )
    .orderBy(desc(streams.startedAt), asc(streams.id));
  if (rows.length === 0) return [];

  const participantRows = await db
    .select({ streamId: streamParticipants.streamId, talentId: streamParticipants.talentId })
    .from(streamParticipants)
    .where(
      inArray(
        streamParticipants.streamId,
        rows.map((row) => row.id),
      ),
    );
  const participantsByStream = new Map<string, string[]>();
  for (const row of participantRows) {
    const list = participantsByStream.get(row.streamId);
    if (list) list.push(row.talentId);
    else participantsByStream.set(row.streamId, [row.talentId]);
  }
  // A row appears once per matching edge; one edge is for this talent at most.
  const seen = new Set<string>();
  return rows.flatMap((row) => {
    if (seen.has(row.id)) return [];
    seen.add(row.id);
    return [toMusicVideo(row, participantsByStream.get(row.id) ?? [row.hostId])];
  });
}

/** The whole music slice plus its stats freshness — see {@link getMusicCatalog}. */
export interface MusicCatalog {
  /** Every cover/original video, newest first (`started_at DESC, id ASC`). */
  videos: MusicVideo[];
  /** Latest `video_stats.fetched_at` in the slice (the "data as of" stamp); null before any sweep. */
  statsAsOf: string | null;
}

/**
 * The single cached read behind every music page (epic #153, ruling D1/D2):
 * all `cover`/`original` streams (~5.5K rows) joined with their latest
 * `video_stats`, as lean {@link MusicVideo}s. Search, facets, song-hub
 * grouping, and the talent discography are all pure in-memory derivations over
 * this one entry (`src/domain/music*`), so arbitrary `?q=` input never mints
 * new cache keys and Neon serves one read per revalidation window.
 *
 * - **Lean, explicit columns** — never `SELECT *`: heavyweight/audit columns
 *   (`description`, `raw_tags`) stay out of the payload *and* out of the
 *   build-time prerender, so adding offline-only columns never couples a deploy
 *   to its migration (the `description` incident — see `getStreams`).
 * - **Tags**: coarse `STREAMS_TAG` keeps existing ingestion invalidation
 *   working; precise `MUSIC_TAG` is additive for future music-only busts (#158).
 * - **History is never touched** — this joins the latest-stats table only;
 *   rankings that need `video_stats_history` are a nightly-job concern (#158).
 */
export async function getMusicCatalog(): Promise<MusicCatalog> {
  'use cache';
  cacheLife('hours');
  cacheTag(STREAMS_TAG, MUSIC_TAG);

  const isMusic = arrayOverlaps(streams.tags, [...MUSIC_SLICE_CATEGORIES]);

  const [rows, participantRows] = await Promise.all([
    db
      .select({
        id: streams.id,
        title: streams.title,
        hostId: streams.hostId,
        startedAt: streams.startedAt,
        durationMin: streams.durationMin,
        kind: streams.kind,
        tags: streams.tags,
        viewCount: videoStats.viewCount,
        likeCount: videoStats.likeCount,
        commentCount: videoStats.commentCount,
        fetchedAt: videoStats.fetchedAt,
      })
      .from(streams)
      .leftJoin(videoStats, eq(videoStats.videoId, streams.id))
      .where(isMusic)
      .orderBy(desc(streams.startedAt), asc(streams.id)),
    db
      .select({
        streamId: streamParticipants.streamId,
        talentId: streamParticipants.talentId,
      })
      .from(streamParticipants)
      .innerJoin(streams, eq(streamParticipants.streamId, streams.id))
      .where(isMusic),
  ]);

  const participantsByStream = new Map<string, string[]>();
  for (const row of participantRows) {
    const list = participantsByStream.get(row.streamId);
    if (list) list.push(row.talentId);
    else participantsByStream.set(row.streamId, [row.talentId]);
  }

  let latestFetch: Date | null = null;
  for (const row of rows) {
    if (row.fetchedAt && (latestFetch === null || row.fetchedAt > latestFetch)) {
      latestFetch = row.fetchedAt;
    }
  }

  return {
    videos: rows.map((row) => toMusicVideo(row, participantsByStream.get(row.id) ?? [row.hostId])),
    statsAsOf: latestFetch?.toISOString() ?? null,
  };
}
