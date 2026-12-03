/**
 * Pure mappers: database rows → domain models.
 *
 * These functions are deliberately framework- and Drizzle-agnostic (they accept
 * plain structural inputs, not Drizzle row classes) so they can be unit-tested
 * without a database and so the *exact* domain shapes in `src/domain/types` stay
 * the contract the visual components depend on.
 */

import type {
  ActivityHeatmapPayload,
  AirtimeLeaderboardPayload,
  BranchMatrixPayload,
  CategoryTrendsPayload,
  ComebackEntry,
  ComebackPayload,
  FandomPulsePayload,
  FandomPulsePoint,
  MusicNewArrivalEntry,
  MusicRankingEntry,
  MusicRankingsPayload,
  NowRisingEntry,
  NowRisingPayload,
  PredictionEntry,
  PredictionPayload,
  TagEngagementPayload,
} from '@/domain/analytics';
import type { BranchMatrixByYear } from '@/domain/branch/branch-matrix';
import { buildGrowthSeries, type GrowthSample, type GrowthSeries } from '@/domain/talent/growth';
import type { AirtimeTotals } from '@/domain/talent/leaderboard';
import type { TermFrequency, TermLang } from '@/domain/talent/word-cloud';
import {
  GENERATIONS,
  type GenerationId,
  type Stream,
  type StreamFacts,
  type StreamKind,
  type Talent,
} from '@/domain/types';
import type { MusicDisplayKind, MusicVideo } from '@/domain/video/music';

const TERM_LANGS: ReadonlySet<string> = new Set<TermLang>(['ja', 'en', 'id', 'other']);

const GENERATION_SET: ReadonlySet<string> = new Set(GENERATIONS);
const STREAM_KINDS: ReadonlySet<string> = new Set<StreamKind>(['solo', 'collab']);

/** Structural shape of a `talents` row (decoupled from Drizzle's inferred type). */
export interface TalentRow {
  id: string;
  name: string;
  nameJp: string | null;
  generation: string;
  debutDate: string;
  birthday: string | null;
  color: string;
  youtubeChannelId: string | null;
}

/** Structural shape of a `streams` row, excluding its participants. */
export interface StreamRow {
  id: string;
  title: string;
  hostId: string;
  startedAt: Date;
  durationMin: number;
  kind: string;
  tags: string[];
}

function assertGeneration(value: string, talentId: string): GenerationId {
  if (!GENERATION_SET.has(value)) {
    throw new Error(`Invalid generation "${value}" for talent "${talentId}"`);
  }
  return value as GenerationId;
}

function assertStreamKind(value: string, streamId: string): StreamKind {
  if (!STREAM_KINDS.has(value)) {
    throw new Error(`Invalid stream kind "${value}" for stream "${streamId}"`);
  }
  return value as StreamKind;
}

export function toTalent(row: TalentRow): Talent {
  return {
    id: row.id,
    name: row.name,
    nameJp: row.nameJp,
    generation: assertGeneration(row.generation, row.id),
    debutDate: row.debutDate,
    birthday: row.birthday,
    color: row.color,
    youtubeChannelId: row.youtubeChannelId,
  };
}

/**
 * Map a stream row plus its participant ids into the domain `StreamFacts`, which
 * doesn't need the title. {@link toStream} adds it.
 *
 * - `startedAt` (a DB `Date`) is normalized to an ISO-8601 string, matching the
 *   domain contract and keeping the value serializable across the RSC boundary.
 * - `participantIds` are de-duplicated and sorted so the result is deterministic
 *   regardless of join/row order; the downstream graph builder is already
 *   order-independent, but determinism keeps snapshots and tests stable.
 */
export function toStreamFacts(
  row: Omit<StreamRow, 'title'>,
  participantIds: readonly string[],
): StreamFacts {
  return {
    id: row.id,
    hostId: row.hostId,
    startedAt: row.startedAt.toISOString(),
    durationMin: row.durationMin,
    kind: assertStreamKind(row.kind, row.id),
    participantIds: Array.from(new Set(participantIds)).sort((a, b) => a.localeCompare(b)),
    tags: row.tags,
  };
}

/** Map a stream row plus its participant ids into the domain `Stream`. */
export function toStream(row: StreamRow, participantIds: readonly string[]): Stream {
  return { ...toStreamFacts(row, participantIds), title: row.title };
}

/** Structural shape of a `talent_milestones` row (decoupled from Drizzle). */
export interface MilestoneRow {
  kind: string;
  label: string;
  streamId: string | null;
  value: number | null;
  achievedAt: Date | null;
  computedAt: Date;
}

/**
 * Serializable milestone view — what the cached read layer returns and the
 * 盛り上がった動画 list reads. `Date`s become ISO strings so the value crosses the
 * `use cache` / RSC boundary cleanly; `value`/`achievedAt` stay nullable so a
 * hidden view count renders as "—", never a fabricated 0 (UI_SPEC principle 3).
 */
export interface TalentMilestone {
  kind: string;
  label: string;
  streamId: string | null;
  value: number | null;
  achievedAt: string | null;
  computedAt: string;
}

export function toTalentMilestone(row: MilestoneRow): TalentMilestone {
  return {
    kind: row.kind,
    label: row.label,
    streamId: row.streamId,
    value: row.value,
    achievedAt: row.achievedAt ? row.achievedAt.toISOString() : null,
    computedAt: row.computedAt.toISOString(),
  };
}

/** Structural shape of a `talent_terms` row (decoupled from Drizzle). */
export interface TermRow {
  term: string;
  lang: string;
  count: number;
}

/** Narrow the free-text `lang` column to the rendering bucket; unknown → 'other'. */
function asTermLang(value: string): TermLang {
  return TERM_LANGS.has(value) ? (value as TermLang) : 'other';
}

export function toTermFrequency(row: TermRow): TermFrequency {
  return { term: row.term, lang: asTermLang(row.lang), count: row.count };
}

/** Structural shape of a `video_stats_history` row (decoupled from Drizzle). */
export interface GrowthSampleRow {
  videoId: string;
  capturedAt: Date;
  viewCount: number | null;
  likeCount: number | null;
  commentCount: number | null;
}

/**
 * Map one append-only history reading into the pure builder's input. `captured_at`
 * (a DB `Date`) becomes an ISO string so the value crosses the `use cache` / RSC
 * boundary cleanly; the hideable `like`/`comment` counts stay nullable so a hidden
 * count is never coerced to 0 (UI_SPEC principle 3 / R6).
 */
export function toGrowthSample(row: GrowthSampleRow): GrowthSample {
  return {
    videoId: row.videoId,
    capturedAt: row.capturedAt.toISOString(),
    viewCount: row.viewCount,
    likeCount: row.likeCount,
    commentCount: row.commentCount,
  };
}

/** Structural shape of an `analytics_snapshots` row (decoupled from Drizzle). */
export interface AnalyticsSnapshotRow {
  key: string;
  payload: unknown;
  computedAt: Date;
}

/**
 * Serializable macro-dashboard snapshots (UI_SPEC §3.4–§3.5) — what the cached read
 * returns and the dashboard consumes. Each payload is the trusted JSONB our own
 * nightly job wrote, narrowed by `key` + `metric`; an absent or shape-mismatched
 * row maps to `null` so the component renders its empty state rather than crashing.
 * `computedAt` is the latest compute time across the recognized snapshots, surfaced
 * as "data as of …" provenance (principle 3).
 */
export interface AnalyticsSnapshotsView {
  tagEngagement: TagEngagementPayload | null;
  activityHeatmap: ActivityHeatmapPayload | null;
  computedAt: string | null;
}

export function toAnalyticsSnapshots(
  rows: readonly AnalyticsSnapshotRow[],
): AnalyticsSnapshotsView {
  let tagEngagement: TagEngagementPayload | null = null;
  let activityHeatmap: ActivityHeatmapPayload | null = null;
  let latest: Date | null = null;

  for (const row of rows) {
    if (row.payload === null || typeof row.payload !== 'object') continue;
    const metric = (row.payload as { metric?: unknown }).metric;
    let recognized = false;
    if (row.key === 'tag_engagement' && metric === 'median_engagement_density') {
      tagEngagement = row.payload as TagEngagementPayload;
      recognized = true;
    } else if (row.key === 'activity_heatmap' && metric === 'stream_activity_volume') {
      activityHeatmap = row.payload as ActivityHeatmapPayload;
      recognized = true;
    }
    if (recognized && (latest === null || row.computedAt > latest)) latest = row.computedAt;
  }

  return { tagEngagement, activityHeatmap, computedAt: latest ? latest.toISOString() : null };
}

/**
 * Serializable category-trends view (#190) — the three prebuilt granularities the
 * dedicated cached read (`getCategoryTrends`) returns and `/tags` renders. `computedAt`
 * carries the "data as of" provenance. An absent or shape-mismatched row maps to `null`
 * trends so the board shows its empty state rather than crashing.
 */
export interface CategoryTrendsView {
  trends: CategoryTrendsPayload | null;
  computedAt: string | null;
}

/** Narrow the `category_trends` snapshot row (the trusted JSONB our nightly job wrote). */
export function toCategoryTrends(row: AnalyticsSnapshotRow | null | undefined): CategoryTrendsView {
  if (row?.key !== 'category_trends') return { trends: null, computedAt: null };
  if (row.payload === null || typeof row.payload !== 'object')
    return { trends: null, computedAt: null };
  const payload = row.payload as Partial<CategoryTrendsPayload>;
  if (payload.metric !== 'category_trends' || !payload.week || !payload.month || !payload.year) {
    return { trends: null, computedAt: null };
  }
  return { trends: payload as CategoryTrendsPayload, computedAt: row.computedAt.toISOString() };
}

/**
 * Serializable branch-matrix view (#190) — the all-time + per-year collaboration matrices
 * the dedicated cached read (`getBranchMatrix`) returns. An absent or shape-mismatched row
 * maps to `null` so the board shows its empty state.
 */
export interface BranchMatrixView {
  matrixByYear: BranchMatrixByYear | null;
  computedAt: string | null;
}

/** Narrow the `branch_matrix` snapshot row (the trusted JSONB our nightly job wrote). */
export function toBranchMatrix(row: AnalyticsSnapshotRow | null | undefined): BranchMatrixView {
  if (row?.key !== 'branch_matrix') return { matrixByYear: null, computedAt: null };
  if (row.payload === null || typeof row.payload !== 'object') {
    return { matrixByYear: null, computedAt: null };
  }
  const payload = row.payload as Partial<BranchMatrixPayload>;
  if (payload.metric !== 'branch_matrix' || !payload.matrixByYear) {
    return { matrixByYear: null, computedAt: null };
  }
  return { matrixByYear: payload.matrixByYear, computedAt: row.computedAt.toISOString() };
}

/**
 * Serializable airtime view (#190) — per-talent hosted totals (**ids only**, no display
 * fields) which the page ranks against the live localized roster. An absent or
 * shape-mismatched row maps to an empty list so the board shows its empty state.
 */
export interface AirtimeTotalsView {
  entries: AirtimeTotals[];
  computedAt: string | null;
}

/** Narrow the `airtime_leaderboard` snapshot row (the trusted JSONB our nightly job wrote). */
export function toAirtimeTotals(row: AnalyticsSnapshotRow | null | undefined): AirtimeTotalsView {
  if (row?.key !== 'airtime_leaderboard') return { entries: [], computedAt: null };
  if (row.payload === null || typeof row.payload !== 'object')
    return { entries: [], computedAt: null };
  const payload = row.payload as Partial<AirtimeLeaderboardPayload>;
  if (payload.metric !== 'airtime_leaderboard' || !Array.isArray(payload.entries)) {
    return { entries: [], computedAt: null };
  }
  return { entries: payload.entries, computedAt: row.computedAt.toISOString() };
}

/**
 * Serializable "Now Rising" view (#111) — the curated top-N the dedicated cached read
 * (`getNowRising`) returns and the board renders. `computedAt` carries the "rising as of"
 * provenance. An absent or shape-mismatched row maps to an empty board so the component
 * shows its encouraging empty state rather than crashing.
 */
export interface NowRisingView {
  entries: NowRisingEntry[];
  computedAt: string | null;
}

/** An empty Now Rising board (no snapshot yet, or a malformed payload). */
const EMPTY_NOW_RISING: NowRisingView = { entries: [], computedAt: null };

/**
 * Narrow the `now_rising` snapshot row (the trusted JSONB our own nightly job wrote) to the
 * view. Validates the `key`/`metric` discriminators and that `entries` is an array before
 * trusting the payload — a missing/legacy/mismatched row yields the empty board.
 */
export function toNowRising(row: AnalyticsSnapshotRow | null | undefined): NowRisingView {
  if (row?.key !== 'now_rising') return EMPTY_NOW_RISING;
  if (row.payload === null || typeof row.payload !== 'object') return EMPTY_NOW_RISING;
  const payload = row.payload as Partial<NowRisingPayload>;
  if (payload.metric !== 'now_rising' || !Array.isArray(payload.entries)) return EMPTY_NOW_RISING;
  return { entries: payload.entries, computedAt: row.computedAt.toISOString() };
}

/**
 * Serializable "Fandom Pulse" view (#113) — the bounded heartbeat the dedicated cached read
 * (`getFandomPulse`) returns and the homepage line renders. `computedAt` carries the "fandom
 * activity as of" provenance. An absent or shape-mismatched row maps to an empty heartbeat
 * so the component shows its encouraging empty state rather than crashing.
 */
export interface FandomPulseView {
  points: FandomPulsePoint[];
  computedAt: string | null;
}

/** An empty Fandom Pulse heartbeat (no snapshot yet, or a malformed payload). */
const EMPTY_FANDOM_PULSE: FandomPulseView = { points: [], computedAt: null };

/**
 * Narrow the `fandom_pulse` snapshot row (the trusted JSONB our own nightly job wrote) to the
 * view. Validates the `key`/`metric` discriminators and that `points` is an array before
 * trusting the payload — a missing/legacy/mismatched row yields the empty heartbeat.
 */
export function toFandomPulse(row: AnalyticsSnapshotRow | null | undefined): FandomPulseView {
  if (row?.key !== 'fandom_pulse') return EMPTY_FANDOM_PULSE;
  if (row.payload === null || typeof row.payload !== 'object') return EMPTY_FANDOM_PULSE;
  const payload = row.payload as Partial<FandomPulsePayload>;
  if (payload.metric !== 'fandom_pulse' || !Array.isArray(payload.points)) {
    return EMPTY_FANDOM_PULSE;
  }
  return { points: payload.points, computedAt: row.computedAt.toISOString() };
}

/**
 * Serializable "The Comeback" view (#123) — the curated top-N the dedicated cached read
 * (`getComebacks`) returns and the board renders. `computedAt` carries the "trending again as of"
 * provenance. An absent or shape-mismatched row maps to an empty board so the component shows its
 * encouraging empty state rather than crashing.
 */
export interface ComebackView {
  entries: ComebackEntry[];
  computedAt: string | null;
}

/** An empty Comeback board (no snapshot yet, or a malformed payload). */
const EMPTY_COMEBACKS: ComebackView = { entries: [], computedAt: null };

/**
 * Narrow the `comebacks` snapshot row (the trusted JSONB our own nightly job wrote) to the view.
 * Validates the `key`/`metric` discriminators and that `entries` is an array before trusting the
 * payload — a missing/legacy/mismatched row yields the empty board.
 */
export function toComebacks(row: AnalyticsSnapshotRow | null | undefined): ComebackView {
  if (row?.key !== 'comebacks') return EMPTY_COMEBACKS;
  if (row.payload === null || typeof row.payload !== 'object') return EMPTY_COMEBACKS;
  const payload = row.payload as Partial<ComebackPayload>;
  if (payload.metric !== 'comebacks' || !Array.isArray(payload.entries)) return EMPTY_COMEBACKS;
  return { entries: payload.entries, computedAt: row.computedAt.toISOString() };
}

/**
 * Serializable "Crystal Ball" view (#124) — the curated top-N ETA countdowns the dedicated cached
 * read (`getPredictions`) returns and the board renders. `computedAt` carries the "estimated as of"
 * provenance. An absent or shape-mismatched row maps to an empty board so the component shows its
 * encouraging empty state rather than crashing.
 */
export interface PredictionsView {
  entries: PredictionEntry[];
  computedAt: string | null;
}

/** An empty Crystal Ball board (no snapshot yet, or a malformed payload). */
const EMPTY_PREDICTIONS: PredictionsView = { entries: [], computedAt: null };

/**
 * Narrow the `predictions` snapshot row (the trusted JSONB our own nightly job wrote) to the view.
 * Validates the `key`/`metric` discriminators and that `entries` is an array before trusting the
 * payload — a missing/legacy/mismatched row yields the empty board.
 */
export function toPredictions(row: AnalyticsSnapshotRow | null | undefined): PredictionsView {
  if (row?.key !== 'predictions') return EMPTY_PREDICTIONS;
  if (row.payload === null || typeof row.payload !== 'object') return EMPTY_PREDICTIONS;
  const payload = row.payload as Partial<PredictionPayload>;
  if (payload.metric !== 'predictions' || !Array.isArray(payload.entries)) return EMPTY_PREDICTIONS;
  return { entries: payload.entries, computedAt: row.computedAt.toISOString() };
}

/**
 * Serializable "Music Rankings" view (#158) — the songs-only rising boards + newest arrivals the
 * dedicated cached read (`getMusicRankings`) returns and the music Should UI renders. `computedAt`
 * carries the "data as of" provenance; `observationStart` is the "since tracking began" note. An
 * absent or shape-mismatched row maps to empty boards so the components show their encouraging empty
 * state rather than crashing.
 */
export interface MusicRankingsView {
  observationStart: string | null;
  rising7d: MusicRankingEntry[];
  rising30d: MusicRankingEntry[];
  newArrivals: MusicNewArrivalEntry[];
  computedAt: string | null;
}

/** Empty music rankings (no snapshot yet, or a malformed payload). */
const EMPTY_MUSIC_RANKINGS: MusicRankingsView = {
  observationStart: null,
  rising7d: [],
  rising30d: [],
  newArrivals: [],
  computedAt: null,
};

/**
 * Narrow the `music_rankings` snapshot row (the trusted JSONB our own nightly job wrote) to the view.
 * Validates the `key`/`metric` discriminators and that the three board arrays are arrays before
 * trusting the payload — a missing/legacy/mismatched row yields empty boards. The inner element
 * shapes are trusted, exactly as the other macro snapshot mappers trust their `entries` arrays.
 */
export function toMusicRankings(row: AnalyticsSnapshotRow | null | undefined): MusicRankingsView {
  if (row?.key !== 'music_rankings') return EMPTY_MUSIC_RANKINGS;
  if (row.payload === null || typeof row.payload !== 'object') return EMPTY_MUSIC_RANKINGS;
  const payload = row.payload as Partial<MusicRankingsPayload>;
  if (
    payload.metric !== 'music_rankings' ||
    !Array.isArray(payload.rising7d) ||
    !Array.isArray(payload.rising30d) ||
    !Array.isArray(payload.newArrivals)
  ) {
    return EMPTY_MUSIC_RANKINGS;
  }
  return {
    observationStart:
      typeof payload.observationStart === 'string' ? payload.observationStart : null,
    rising7d: payload.rising7d,
    rising30d: payload.rising30d,
    newArrivals: payload.newArrivals,
    computedAt: row.computedAt.toISOString(),
  };
}

/** Structural shape of a `talent_devotion` row (decoupled from Drizzle). */
export interface DevotionRow {
  warmth: number | null;
  conversation: number | null;
  warmthSampleSize: number;
  conversationSampleSize: number;
  videoCount: number;
  topVideo: unknown;
  computedAt: Date;
}

/** The most-loved upload surfaced as the per-video meter. */
export interface DevotionTopVideo {
  videoId: string;
  title: string;
  warmth: number;
  conversation: number;
}

/**
 * Serializable Devotion Index view (#112) — what `getDevotionIndex` returns and the
 * 盛り上がった動画 list reads (its `topVideo`). `warmth` / `conversation` stay **nullable** so a hidden count
 * renders as an omitted texture, never a fabricated `0%` (NULL-safe, spec §3.1). `computedAt`
 * is the "data as of …" provenance. An absent row maps to an all-null view so the component
 * shows its encouraging empty state rather than crashing.
 */
export interface DevotionIndexView {
  warmth: number | null;
  conversation: number | null;
  warmthSampleSize: number;
  conversationSampleSize: number;
  videoCount: number;
  topVideo: DevotionTopVideo | null;
  computedAt: string | null;
}

/** An empty Devotion view (no rollup yet, or a malformed `top_video` payload). */
const EMPTY_DEVOTION: DevotionIndexView = {
  warmth: null,
  conversation: null,
  warmthSampleSize: 0,
  conversationSampleSize: 0,
  videoCount: 0,
  topVideo: null,
  computedAt: null,
};

/** Validate the trusted `top_video` JSONB shape; a malformed/legacy value maps to `null`. */
function toDevotionTopVideo(value: unknown): DevotionTopVideo | null {
  if (value === null || typeof value !== 'object') return null;
  const v = value as Record<string, unknown>;
  if (
    typeof v.videoId !== 'string' ||
    typeof v.title !== 'string' ||
    typeof v.warmth !== 'number' ||
    typeof v.conversation !== 'number'
  ) {
    return null;
  }
  return { videoId: v.videoId, title: v.title, warmth: v.warmth, conversation: v.conversation };
}

/** Map a `talent_devotion` row to the serializable view; an absent row → the empty view. */
export function toDevotionIndex(row: DevotionRow | null | undefined): DevotionIndexView {
  if (!row) return EMPTY_DEVOTION;
  return {
    warmth: row.warmth,
    conversation: row.conversation,
    warmthSampleSize: row.warmthSampleSize,
    conversationSampleSize: row.conversationSampleSize,
    videoCount: row.videoCount,
    topVideo: toDevotionTopVideo(row.topVideo),
    computedAt: row.computedAt.toISOString(),
  };
}

/** Structural shape of a `talent_replay` row (decoupled from Drizzle). */
export interface TalentReplayRow {
  payload: unknown;
  computedAt: Date;
}

/** One racing upload's downsampled view track (mirrors `_replay.ReplayRacer`). */
export interface ReplayRacerView {
  videoId: string;
  title: string;
  /** Per-frame carry-forward view count; `null` before the upload first appears (a gap). */
  values: (number | null)[];
}

/** One detected event chapter (mirrors `_replay.ReplayChapter`). */
export interface ReplayChapterView {
  startedAt: string;
  endedAt: string;
  videoId: string;
  title: string;
  commentsPerDay: number;
  baselineCommentsPerDay: number;
  spikeRatio: number;
}

/**
 * Serializable "Resonance Replay" view (#133) — what `getTalentReplay` returns and the Time
 * Machine component consumes. The frame grid is evenly spaced, so frame `f`'s timestamp is
 * reconstructed as `lerp(startedAt, endedAt, f / (frameCount − 1))` — timestamps are never carried
 * per frame (the payload stays strict). An absent or shape-mismatched row maps to the empty view
 * (`racers`/`chapters` empty, `computedAt` null) so the component renders its encouraging empty
 * state rather than crashing.
 */
export interface TalentReplayView {
  /** ISO-8601 start of the frame grid, or `null` when there is no replay yet. */
  startedAt: string | null;
  /** ISO-8601 end of the frame grid, or `null` when there is no replay yet. */
  endedAt: string | null;
  /** Number of evenly-spaced frames (0 when absent). */
  frameCount: number;
  /** The relative-spike multiple the chapters were detected with (for the UI caveat). */
  spikeMultiplier: number | null;
  /** The absolute comments/day floor the chapters were detected with (for the UI caveat). */
  minCommentVelocity: number | null;
  racers: ReplayRacerView[];
  chapters: ReplayChapterView[];
  /** "Data as of …" provenance; `null` when no replay has been computed. */
  computedAt: string | null;
}

/** An empty Replay view (no rollup yet, or a malformed payload). */
const EMPTY_REPLAY: TalentReplayView = {
  startedAt: null,
  endedAt: null,
  frameCount: 0,
  spikeMultiplier: null,
  minCommentVelocity: null,
  racers: [],
  chapters: [],
  computedAt: null,
};

/** The trusted `talent_replay.payload` shape (our own nightly writer; see `_replay.ReplayPayload`). */
interface ReplayPayloadShape {
  metric?: unknown;
  startedAt?: unknown;
  endedAt?: unknown;
  frameCount?: unknown;
  spikeMultiplier?: unknown;
  minCommentVelocity?: unknown;
  racers?: unknown;
  chapters?: unknown;
}

/**
 * Map a `talent_replay` row to the serializable view. Validates the `metric` discriminator and that
 * `racers`/`chapters` are arrays before trusting the (own-written) payload — a missing/legacy/
 * mismatched row yields the empty view. The inner element shapes are trusted, exactly as the macro
 * snapshot mappers trust their `entries` arrays.
 */
export function toTalentReplay(row: TalentReplayRow | null | undefined): TalentReplayView {
  if (!row || row.payload === null || typeof row.payload !== 'object') return EMPTY_REPLAY;
  const payload = row.payload as ReplayPayloadShape;
  if (payload.metric !== 'resonance_replay') return EMPTY_REPLAY;
  if (!Array.isArray(payload.racers) || !Array.isArray(payload.chapters)) return EMPTY_REPLAY;

  return {
    startedAt: typeof payload.startedAt === 'string' ? payload.startedAt : null,
    endedAt: typeof payload.endedAt === 'string' ? payload.endedAt : null,
    frameCount: typeof payload.frameCount === 'number' ? payload.frameCount : 0,
    spikeMultiplier: typeof payload.spikeMultiplier === 'number' ? payload.spikeMultiplier : null,
    minCommentVelocity:
      typeof payload.minCommentVelocity === 'number' ? payload.minCommentVelocity : null,
    racers: payload.racers as ReplayRacerView[],
    chapters: payload.chapters as ReplayChapterView[],
    computedAt: row.computedAt.toISOString(),
  };
}

/** Structural shape of a `talent_growth` row (decoupled from Drizzle). */
export interface TalentGrowthRow {
  payload: unknown;
  computedAt: Date;
}

/** The trusted `talent_growth.payload` shape (our own nightly writer; see `_growth.GrowthPayload`). */
interface GrowthPayloadShape {
  metric?: unknown;
  series?: unknown;
}

/**
 * Map a `talent_growth` row to the {@link GrowthSeries} the chart renders.
 *
 * Validates the `metric` discriminator and that `series.points` is an array before trusting the
 * (own-written) payload; the point shapes are trusted, exactly as the macro snapshot mappers trust
 * their `entries` arrays. An absent, legacy, or mismatched row yields the **empty series**
 * (`hasData: false`), which is what a talent with no history has always produced — so the
 * component keeps showing its encouraging empty state instead of crashing or, worse, drawing a
 * line from nothing.
 */
export function toTalentGrowth(row: TalentGrowthRow | null | undefined): GrowthSeries {
  // `buildGrowthSeries([])` IS the empty series — reusing it keeps the "no data" shape defined
  // in exactly one place (and carries the same default velocity window the chart legend reads).
  if (!row || row.payload === null || typeof row.payload !== 'object') return buildGrowthSeries([]);
  const payload = row.payload as GrowthPayloadShape;
  if (payload.metric !== 'talent_growth' || !payload.series) return buildGrowthSeries([]);
  const series = payload.series as Partial<GrowthSeries>;
  if (!Array.isArray(series.points)) return buildGrowthSeries([]);
  return series as GrowthSeries;
}

/** Structural shape of a music-catalog row (`streams` ⋈ latest `video_stats`). */
export interface MusicVideoRow {
  id: string;
  title: string;
  hostId: string;
  startedAt: Date;
  durationMin: number;
  kind: string;
  tags: string[];
  viewCount: number | null;
  likeCount: number | null;
  commentCount: number | null;
}

/**
 * Map a music-catalog row plus its participant ids into the domain
 * {@link MusicVideo}. Same conventions as {@link toStream}: `startedAt`
 * normalized to ISO-8601, participants deduped/sorted for determinism — with
 * the host unioned in defensively so a row missing its host edge still
 * satisfies the "participants include the host" domain contract. Counts pass
 * through as-is: a hidden like/comment count stays `null` (never 0).
 */
export function toMusicVideo(row: MusicVideoRow, participantIds: readonly string[]): MusicVideo {
  return {
    id: row.id,
    title: row.title,
    hostId: row.hostId,
    startedAt: row.startedAt.toISOString(),
    durationMin: row.durationMin,
    kind: assertStreamKind(row.kind, row.id),
    participantIds: Array.from(new Set([row.hostId, ...participantIds])).sort((a, b) =>
      a.localeCompare(b),
    ),
    tags: row.tags,
    viewCount: row.viewCount,
    likeCount: row.likeCount,
    commentCount: row.commentCount,
  };
}

/** One video reference in a song's `videos` JSONB (mirrors `_music.SongVideoRef`). */
export interface SongVideoRef {
  videoId: string;
  hostId: string;
  /** `'cover' | 'original' | 'dance'` — the music display kind, not the solo/collab `StreamKind`. */
  kind: MusicDisplayKind;
  startedAt: string;
  viewCount: number | null;
}

/** Structural shape of a `music_songs` row (decoupled from Drizzle). */
export interface MusicSongRow {
  songKey: string;
  displayName: string;
  videoCount: number;
  talentCount: number;
  totalViews: number | null;
  originalCount: number;
  coverCount: number;
  videos: unknown;
  computedAt: Date;
}

/**
 * Serializable per-song view (#158) — what `getMusicSong` returns for the future "same-song" hub.
 * `totalViews` stays **nullable** so a song whose videos all hide their view count renders as unknown,
 * never a fabricated `0`. `computedAt` is the "data as of …" provenance.
 */
export interface MusicSongView {
  songKey: string;
  displayName: string;
  videoCount: number;
  talentCount: number;
  totalViews: number | null;
  originalCount: number;
  coverCount: number;
  videos: SongVideoRef[];
  computedAt: string;
}

/** Validate one trusted `videos` JSONB element; a malformed entry is dropped. */
function toSongVideoRef(value: unknown): SongVideoRef | null {
  if (value === null || typeof value !== 'object') return null;
  const v = value as Record<string, unknown>;
  if (
    typeof v.videoId !== 'string' ||
    typeof v.hostId !== 'string' ||
    (v.kind !== 'cover' && v.kind !== 'original' && v.kind !== 'dance') ||
    typeof v.startedAt !== 'string' ||
    (v.viewCount !== null && typeof v.viewCount !== 'number')
  ) {
    return null;
  }
  return {
    videoId: v.videoId,
    hostId: v.hostId,
    kind: v.kind,
    startedAt: v.startedAt,
    viewCount: (v.viewCount as number | null) ?? null,
  };
}

/**
 * Map a `music_songs` row to the serializable view; `null`/undefined (no such song) → `null`, which
 * the hub page maps to `notFound()`. The trusted `videos` JSONB (our own nightly writer) is validated
 * element-wise so a legacy/malformed entry is dropped rather than crashing the read.
 */
export function toMusicSong(row: MusicSongRow | null | undefined): MusicSongView | null {
  if (!row) return null;
  const videos = Array.isArray(row.videos)
    ? row.videos.map(toSongVideoRef).filter((ref): ref is SongVideoRef => ref !== null)
    : [];
  return {
    songKey: row.songKey,
    displayName: row.displayName,
    videoCount: row.videoCount,
    talentCount: row.talentCount,
    totalViews: row.totalViews,
    originalCount: row.originalCount,
    coverCount: row.coverCount,
    videos,
    computedAt: row.computedAt.toISOString(),
  };
}
