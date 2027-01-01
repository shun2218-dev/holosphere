/**
 * Drizzle schema for HoloSphere persistence.
 *
 * The relational model is intentionally normalized so the *pure* domain layer
 * (`src/domain`) stays the single source of truth for derived structures:
 *
 *   - `talents`             — one row per talent.
 *   - `streams`             — one row per stream (host + metadata + tags).
 *   - `stream_participants` — the raw collaboration edges: one row per
 *                             (stream, talent) participation. The weighted
 *                             talent⇄talent graph is *derived* from these by
 *                             `buildCollaborationGraph`, never stored, so there
 *                             is no denormalized edge table to drift out of sync.
 *
 * Enums mirror the domain unions exactly (`GENERATIONS`, `StreamKind`) so the
 * database enforces the same invariants the type system does.
 */
import { relations } from 'drizzle-orm';
import {
  bigint,
  boolean,
  date,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

import { GENERATIONS } from '@/domain/types';

/** Postgres enum kept in lock-step with the domain `GenerationId` union. */
export const generationEnum = pgEnum('generation', GENERATIONS);

/** Postgres enum kept in lock-step with the domain `StreamKind` union. */
export const streamKindEnum = pgEnum('stream_kind', ['solo', 'collab']);

export const talents = pgTable('talents', {
  /** Stable kebab-case handle, e.g. "pekora". */
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  /**
   * Japanese display name (e.g. "白上フブキ"). Nullable: the roster is localized
   * incrementally and EN/ID members whose Japanese rendering equals the romanized
   * `name` can stay NULL. Consumers fall back to `name` when this is absent, so a
   * deploy never has to wait on this column being backfilled first.
   */
  nameJp: text('name_jp'),
  generation: generationEnum('generation').notNull(),
  /** Stored as a calendar date; surfaced to the domain as a "YYYY-MM-DD" string. */
  debutDate: date('debut_date', { mode: 'string' }).notNull(),
  /** Character birthday as "MM-DD" (month-day only). Nullable — may be unknown. */
  birthday: text('birthday'),
  /** "#RRGGBB". This is what the site shows; `sync-roster.ts` copies it from the roster. */
  color: text('color').notNull(),
  /**
   * YouTube channel id (`UC…`) — the RSS/backfill source for this talent.
   * Nullable + unique: the roster is filled in incrementally (many talents have
   * none yet), and a channel maps to at most one talent. Postgres allows many
   * NULLs under a UNIQUE constraint, so unregistered talents don't collide.
   */
  youtubeChannelId: text('youtube_channel_id').unique(),
});

export const streams = pgTable(
  'streams',
  {
    id: text('id').primaryKey(),
    title: text('title').notNull(),
    /**
     * Raw YouTube description captured at ingestion, for **audit only** — the
     * evidence behind the LLM's participant/kind decision (see the decollab
     * work). Nullable: rows ingested before this column existed stay NULL, and
     * the dashboard never reads it.
     */
    description: text('description'),
    /** Channel that hosted the stream. */
    hostId: text('host_id')
      .notNull()
      .references(() => talents.id, { onDelete: 'cascade' }),
    /** Stored with timezone; surfaced to the domain as an ISO-8601 string. */
    startedAt: timestamp('started_at', {
      withTimezone: true,
      mode: 'date',
    }).notNull(),
    durationMin: integer('duration_min').notNull(),
    kind: streamKindEnum('kind').notNull(),
    /**
     * The *canonical* tags the dashboard reads. Seeded with the LLM's output and
     * then rewritten in place by the deterministic normalization pipeline
     * (`src/scripts/normalize-tags.ts`), so spelling variants collapse to one
     * spelling. A scalar array is fine here — tags are not relational entities.
     */
    tags: text('tags').array().notNull().default([]),
    /**
     * Immutable snapshot of the LLM's *original* tags, taken once before the
     * normalization pipeline first rewrites `tags`. Never overwritten, so the
     * canonical `tags` can always be safely rebuilt from this column plus
     * `tag_aliases`. Empty by default; the pipeline backfills it from `tags` on
     * its first run.
     */
    rawTags: text('raw_tags').array().notNull().default([]),
  },
  // Postgres does not auto-index FK columns; index host lookups + cascade deletes.
  (table) => [index('streams_host_id_idx').on(table.hostId)],
);

/**
 * Latest YouTube engagement snapshot — one row per video (Phase 1 of the
 * Analytics Data Pipeline, see `docs/YOUTUBE_ANALYTICS_SPEC.md` §4.1). UPSERT on
 * `video_id`, so the 6-hourly metrics sweep (`src/scripts/refresh-metrics.ts`) is
 * idempotent and safe to overlap. Kept as a single-row-per-video lookup — separate
 * from `streams` so the hot `getStreams()` read stays lean, and separate from the
 * future append-only history table (Phase 2) so this latest-read never pays for
 * time-series growth.
 *
 * Counts are `bigint` because `viewCount` can exceed 2³¹; `{ mode: 'number' }` is
 * safe while values stay < `Number.MAX_SAFE_INTEGER` (true for view counts —
 * switch to `mode: 'bigint'` if that ever ceases to hold). `like_count` and
 * `comment_count` are **nullable**: the uploader can hide likes or disable
 * comments, in which case the field is simply absent from the API response and
 * must be stored as NULL — never coerced to 0, which would be a real value that lies.
 */
export const videoStats = pgTable('video_stats', {
  videoId: text('video_id')
    .primaryKey()
    .references(() => streams.id, { onDelete: 'cascade' }),
  viewCount: bigint('view_count', { mode: 'number' }),
  likeCount: bigint('like_count', { mode: 'number' }),
  commentCount: bigint('comment_count', { mode: 'number' }),
  /** Provenance + "data as of" freshness; set to the sweep time on every UPSERT. */
  fetchedAt: timestamp('fetched_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
});

/**
 * Append-only engagement time-series — one row per video per sweep *only when a
 * count changed* (spec §4.2). Kept **separate** from `video_stats` so the hot
 * latest-read never pays for history growth, and written **delta-on-change** so
 * the many finished VTuber streams that plateau soon after airing stop generating
 * rows almost immediately — the primary lever that keeps this table bounded.
 *
 * Counts mirror `video_stats` (nullable `bigint`, `{ mode: 'number' }`, so hidden
 * likes/comments stay NULL). `captured_at` is the sweep time, reused verbatim from
 * the same batch's `video_stats.fetched_at` so the latest snapshot and its history
 * row agree on "as of when". The composite PK `(video_id, captured_at)` makes each
 * capture unique and, being a leading-`video_id` btree, *itself* backs the
 * newest-first per-video range scan that View Velocity reads (§3.2) via a backward
 * index scan — so no separate secondary index is added (one on the same columns
 * would merely duplicate the PK and add INSERT/storage cost for no read benefit).
 */
export const videoStatsHistory = pgTable(
  'video_stats_history',
  {
    videoId: text('video_id')
      .notNull()
      .references(() => streams.id, { onDelete: 'cascade' }),
    capturedAt: timestamp('captured_at', { withTimezone: true, mode: 'date' }).notNull(),
    viewCount: bigint('view_count', { mode: 'number' }),
    likeCount: bigint('like_count', { mode: 'number' }),
    commentCount: bigint('comment_count', { mode: 'number' }),
  },
  (table) => [primaryKey({ columns: [table.videoId, table.capturedAt] })],
);

/**
 * Append-only channel-level engagement time-series — one row per channel per sweep
 * *only when a count changed* (issue #125, epic #122 "The Oracle"). The direct
 * analogue of `video_stats_history` one level up: where that tracks per-video
 * counts, this tracks the **whole channel's** lifetime totals (`channels.list?
 * part=statistics` → `viewCount` / `subscriberCount` / `videoCount`), the
 * foundation for channel-level milestone predictions ("Road to 100M channel
 * views"). Swept by the same job (`src/scripts/refresh-metrics.ts`) for **1 quota
 * unit per ≤50 channels** — see `docs/YOUTUBE_API_RULES.md` §3.3.
 *
 * Written **delta-on-change** against the channel's own most-recent row, so a
 * dormant channel stops generating rows — the lever that keeps this append-only
 * table bounded (mirrors `video_stats_history`'s rationale). There is deliberately
 * **no** separate latest-snapshot table (unlike `video_stats`): with only the
 * roster's ~50 channels, the newest-first range scan that the composite PK
 * `(channel_id, captured_at)` already backs makes "the channel's most recent row"
 * a cheap lookup, so a second table would be pure overhead.
 *
 * `channel_id` is the raw YouTube channel id (`UC…`) — plain text, **not** a FK to
 * `talents.youtube_channel_id` (which is nullable + incrementally filled). Like
 * `ingestion_failures.channel_id`, it is keyed on the external YouTube id and must
 * survive the roster being re-keyed; a removed talent never orphans its history.
 *
 * All three counts are nullable `bigint` (`{ mode: 'number' }`, full precision while
 * channel view totals stay < 2⁵³ — true even for billion-view channels). A hidden
 * subscriber count (`hiddenSubscriberCount: true`) is stored as NULL, **never** the
 * `0` the API reports for it — `0` is a real value that would lie (same null-honesty
 * rule as hidden video likes/comments).
 */
export const channelStatsHistory = pgTable(
  'channel_stats_history',
  {
    /** Raw YouTube channel id (`UC…`); not a talents FK (see table comment). */
    channelId: text('channel_id').notNull(),
    capturedAt: timestamp('captured_at', { withTimezone: true, mode: 'date' }).notNull(),
    /** Lifetime channel view total; nullable for parity, always present in practice. */
    viewCount: bigint('view_count', { mode: 'number' }),
    /** Subscriber count; NULL when the channel hides it (never the API's lying `0`). */
    subscriberCount: bigint('subscriber_count', { mode: 'number' }),
    /** Public upload count; nullable for parity, always present in practice. */
    videoCount: bigint('video_count', { mode: 'number' }),
  },
  (table) => [primaryKey({ columns: [table.channelId, table.capturedAt] })],
);

/**
 * Per-talent title-term frequencies (Phase 1–2 of the Analytics Data Pipeline,
 * see `docs/YOUTUBE_ANALYTICS_SPEC.md` §3.4 / §4.3).
 *
 * **No longer written or read (#394).** The word cloud that read it was removed in
 * #388, and the nightly job (`src/scripts/refresh-analytics.ts`) stopped rebuilding
 * it. The table is kept only because dropping it is a destructive change: it goes in
 * a later release, expand → contract (`docs/WORKFLOW_RULES.md` §3.5). Whatever rows
 * production still holds are the last run's and go stale.
 *
 * `term` was the NFKC-normalized surface form (Latin lower-cased) and `lang` the
 * script bucket (`'ja' | 'en' | 'id' | 'other'`).
 */
export const talentTerms = pgTable(
  'talent_terms',
  {
    talentId: text('talent_id')
      .notNull()
      .references(() => talents.id, { onDelete: 'cascade' }),
    /** NFKC-normalized surface form; Latin lower-cased. */
    term: text('term').notNull(),
    /** Detected script bucket: 'ja' | 'en' | 'id' | 'other'. */
    lang: text('lang').notNull(),
    /** Occurrences of this term across the talent's hosted stream titles. */
    count: integer('count').notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.talentId, table.term] }),
    // Read path is always "this talent's terms"; the leading-talent_id PK already
    // covers it, but an explicit index also backs the per-talent cascade delete.
    index('talent_terms_talent_idx').on(table.talentId),
  ],
);

/**
 * Per-talent celebratory milestones / personal bests (Phase 2 of the Analytics
 * Data Pipeline, see `docs/YOUTUBE_ANALYTICS_SPEC.md` §3.5 / §4.4). The nightly
 * analytics job (`src/scripts/refresh-analytics.ts`) scans the talent's hosted
 * streams + their `video_stats` counts and records achievements — e.g. their
 * most-viewed stream ever, or their "100th Minecraft stream". **Zero YouTube API
 * cost**: views are already in `video_stats`, tags already in `streams.tags`.
 *
 * Deliberately *celebratory, never comparative* (spec principle 3 / R4): a talent
 * is measured against their own history, never ranked against others. The composite
 * PK `(talent_id, kind)` keeps **one current row per kind per talent**, so the job's
 * UPSERT refreshes each talent's headline milestone in place and is idempotent.
 *
 * `kind` is the milestone type (e.g. `'most_viewed_stream' | 'nth_game_stream'`) —
 * plain text, not a pgEnum, because the kind set is a detail of the analytics job,
 * not a domain invariant. `label` is the human-readable celebration ("100th
 * Minecraft stream"); `stream_id` points at the achieving stream (ON DELETE SET
 * NULL — the milestone survives the stream being removed); `value` carries the datum
 * (the view count, or the N) as `bigint` since view counts can exceed 2³¹;
 * `achieved_at` is when it happened (the achieving stream's start), `computed_at`
 * when the job last wrote the row.
 */
export const talentMilestones = pgTable(
  'talent_milestones',
  {
    talentId: text('talent_id')
      .notNull()
      .references(() => talents.id, { onDelete: 'cascade' }),
    /** Milestone type, e.g. 'most_viewed_stream' | 'nth_game_stream'. */
    kind: text('kind').notNull(),
    /** Human-readable celebration, e.g. "100th Minecraft stream". */
    label: text('label').notNull(),
    /** The achieving stream; SET NULL so the milestone outlives the stream row. */
    streamId: text('stream_id').references(() => streams.id, { onDelete: 'set null' }),
    /** The datum: the view count (most-viewed) or the N (Nth game stream). Nullable. */
    value: bigint('value', { mode: 'number' }),
    /** When the milestone was achieved (the achieving stream's start). Nullable. */
    achievedAt: timestamp('achieved_at', { withTimezone: true, mode: 'date' }),
    /** When the analytics job last (re)computed this row. */
    computedAt: timestamp('computed_at', { withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.talentId, table.kind] }),
    // Read path is always "this talent's milestones"; also backs the cascade delete.
    index('talent_milestones_talent_idx').on(table.talentId),
  ],
);

/**
 * Curated macro-association snapshots (Phase 3 of the Analytics Data Pipeline, see
 * `docs/YOUTUBE_ANALYTICS_SPEC.md` §3.6 / §4.5 / §5.2). The nightly analytics job
 * (`src/scripts/refresh-analytics.ts`) precomputes a **small, curated, defensible**
 * set of whole-dataset aggregates and stores each as one keyed JSONB row. **Zero
 * YouTube API cost**: it reads only `streams` + `video_stats`, already in the DB.
 *
 * Deliberately *not* an open correlation matrix (spec R5): an all-pairs correlation
 * over many derived variables invites spurious correlations and implies causation we
 * cannot support. The curated set is presented as *associations, never causation*.
 * Current keys (the job UPSERTs one row each):
 *
 *   - `'tag_engagement'`  — tag/game → median engagement density across that tag's
 *                           qualifying streams (spec §3.6, density per §3.1).
 *   - `'activity_heatmap'`— day-of-week / hour → stream activity volume.
 *   - `'category_trends'` — the stream mix over time at week/month/year granularity (#190).
 *   - `'branch_matrix'`   — cross-branch collaboration counts, all-time + per year (#190).
 *   - `'airtime_leaderboard'` — hosted stream count + live-minutes per talent id (#190).
 *                           Ids and totals only: names/colors are resolved per request.
 *   - `'collab_suggestions'`, `'collab_share'`, `'collab_egos'` — the collab view's
 *                           collabs per talent (last 30 days and all time, for who it suggests,
 *                           #491), share of collabs and each talent's partners (#490). Ids and
 *                           counts only, versioned (`domain/collab/collab-snapshot.ts`). Read
 *                           only by the collab view, so the dashboards' read leaves them out.
 *                           (`'collab_graph'`, the whole-roster graph, is no longer written.)
 *
 * The last three replaced per-request derivations over the whole `streams` table
 * (`buildCategoryTrends` / `buildBranchMatrixByYear` / `buildAirtimeLeaderboard`), which a
 * cold serverless instance paid in full on every render — `use cache` does not persist
 * between invocations (see `docs/ARCHITECTURE.md` §3.2). The nightly job folds them from
 * the same keyset scan it already runs (`src/scripts/_dashboard.ts`).
 *
 * Heterogeneous, low-row, and read-whole, so a single keyed-JSONB table beats many
 * bespoke ones (spec §4.5). UPSERT on the `key` PK keeps **one current row per key**,
 * so the job is idempotent and safe to re-run/overlap. `payload` is a JSON object
 * whose shape depends on `key` (typed/built by `src/scripts/_associations.ts`);
 * `computed_at` records when the job last wrote the row ("data as of" provenance).
 */
export const analyticsSnapshots = pgTable('analytics_snapshots', {
  /** Aggregate identifier, e.g. 'tag_engagement' | 'activity_heatmap'. */
  key: text('key').primaryKey(),
  /** The precomputed aggregate; a JSON object whose shape depends on `key`. */
  payload: jsonb('payload').notNull().$type<Record<string, unknown>>(),
  /** When the analytics job last (re)computed this snapshot. */
  computedAt: timestamp('computed_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
});

/**
 * The `analytics_snapshots` key of the metrics sweep's run log (#412, `src/scripts/_sweep-log.ts`).
 * Written by `refresh-metrics.ts`, read by the nightly job; no page reads it.
 */
export const METRICS_SWEEPS_KEY = 'metrics_sweeps';

/**
 * Per-talent "Devotion Index" (愛され度) rollup (issue #112, planning
 * `docs/planning/dashboard_roadmap_phase3.md` §4 issue #3). The nightly analytics job
 * (`src/scripts/refresh-analytics.ts`) folds every hosted stream's latest `video_stats`
 * counts into two view-weighted engagement-density ratios — **warmth** (`Σlikes / Σviews`)
 * and **conversation** (`Σcomments / Σviews`) — plus the talent's most-loved upload. The
 * pure math (incl. the null/zero handling) lives in the unit-tested `_devotion.ts`. **Zero
 * YouTube API cost**: counts are already in `video_stats`.
 *
 * A **per-talent table** (one row per talent, `talent_id` PK) rather than an
 * `analytics_snapshots` key, so the scoped read (`getDevotionIndex`) is cached + invalidated
 * by the precise `talentTag(id)`, exactly like `talent_milestones`.
 *
 * **NULL-safe (spec §3.1).** A hidden like/comment count is excluded from its ratio
 * entirely, so `warmth` / `conversation` are **nullable** — `null` means "no upload exposed
 * that count" (the meter omits that texture), never a fabricated `0`. `top_video` holds the
 * most-loved upload (`{ videoId, title, warmth, conversation }`) or is `null` when no upload
 * has both counts visible; it is denormalized JSONB (rewritten every run, like a milestone's
 * label) with no FK, so a removed stream never blocks the rollup. UPSERT on the `talent_id`
 * PK keeps one current row per talent (idempotent re-runs). The historical **trend** is
 * derived request-side from the growth series (`src/domain/devotion.ts`), not stored here.
 */
export const talentDevotion = pgTable('talent_devotion', {
  talentId: text('talent_id')
    .primaryKey()
    .references(() => talents.id, { onDelete: 'cascade' }),
  /** Aggregate `Σlikes / Σviews`; NULL when no upload has a visible like count. */
  warmth: doublePrecision('warmth'),
  /** Aggregate `Σcomments / Σviews`; NULL when no upload has a visible comment count. */
  conversation: doublePrecision('conversation'),
  /** Videos that fed the warmth ratio (visible likes + positive views). */
  warmthSampleSize: integer('warmth_sample_size').notNull().default(0),
  /** Videos that fed the conversation ratio (visible comments + positive views). */
  conversationSampleSize: integer('conversation_sample_size').notNull().default(0),
  /** Videos with a positive view count considered (the eligible pool). */
  videoCount: integer('video_count').notNull().default(0),
  /** The most-loved upload, or NULL when no upload has both counts visible. */
  topVideo: jsonb('top_video').$type<{
    videoId: string;
    title: string;
    warmth: number;
    conversation: number;
  }>(),
  /** When the analytics job last (re)computed this row ("data as of" provenance). */
  computedAt: timestamp('computed_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
});

/**
 * Per-talent "Resonance Replay" rollup (issue #133, epic #131 "The Time Machine"; planning
 * `docs/planning/dashboard_roadmap_phase3.md` §3 v1.11.0). The nightly analytics job
 * (`src/scripts/refresh-analytics.ts`) folds a talent's hosted-video `video_stats_history`
 * into a single **bounded** JSONB story: a set of evenly-spaced, downsampled animation frames
 * for the client-side bar-chart-race (per-video carry-forward view counts) plus the **chapters**
 * discovered automatically from comment-velocity spikes (unsupervised event detection — no manual
 * tagging). The pure math (downsampling + spike thresholds) lives in the unit-tested `_replay.ts`.
 * **Zero YouTube API cost**: history is already in `video_stats_history`.
 *
 * A **per-talent table** (one row per talent, `talent_id` PK) rather than an `analytics_snapshots`
 * key, so the scoped read (`getTalentReplay`) is cached + invalidated by the precise `talentTag(id)`
 * (plus the coarse `ANALYTICS_TAG` the nightly cache-bust already triggers), exactly like
 * `talent_devotion`. The whole replay is one cohesive object, so it is stored as a **single
 * denormalized `payload` JSONB** (rewritten wholesale each run, no FK) — the frame *timestamps*
 * are never stored (the grid is evenly spaced, so a consumer reconstructs them from the bounds +
 * frame count), keeping the payload strict and the initial page load fast. UPSERT on the
 * `talent_id` PK keeps one current row per talent (idempotent re-runs). A talent without enough
 * history to animate simply has no row, and `getTalentReplay` returns the empty view.
 */
export const talentReplay = pgTable('talent_replay', {
  talentId: text('talent_id')
    .primaryKey()
    .references(() => talents.id, { onDelete: 'cascade' }),
  /** The bounded replay payload (downsampled racer frames + comment-velocity chapters). */
  payload: jsonb('payload').notNull().$type<Record<string, unknown>>(),
  /** When the analytics job last (re)computed this row ("data as of" provenance). */
  computedAt: timestamp('computed_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
});

/**
 * Per-talent growth series (issue #190) — the aggregate views/likes/comments trend the desktop
 * chart and the mobile sparkline draw, precomputed nightly instead of derived per request.
 *
 * It replaced a read that could not stay bounded: `video_stats_history` is the one table that
 * grows without limit, and the request-time query asked for `video_id IN (…every hosted video…)
 * ORDER BY captured_at DESC LIMIT 5000`. The PK is `(video_id, captured_at)`, so an `IN` list
 * cannot yield rows in `captured_at` order — Postgres had to fetch **every** matching row and
 * sort it, growing with the history. The 5,000-row cap that bounded the *result* is itself a
 * hazard: each sweep writes roughly one row per video, and the busiest talents host ~3,200
 * videos, so five thousand rows is under two sweeps — the intended 90-day window collapses to a
 * couple of days the moment history accumulates (measured on the current data the two paths
 * still agree exactly, because history is only a few sweeps deep). The rollup fixes the cost
 * now and forecloses that quiet truncation.
 *
 * A **per-talent table** (one row per talent, `talent_id` PK) rather than an `analytics_snapshots`
 * key, so the scoped read (`getTalentGrowth`) is cached + invalidated by the precise `talentTag(id)`,
 * exactly like `talent_replay` / `talent_devotion`. The payload is the already-derived
 * {@link GrowthSeries} — points, not raw history — so the cached value and the props crossing the
 * RSC boundary stay small. UPSERT on the `talent_id` PK keeps one current row per talent
 * (idempotent re-runs). A talent without enough history to draw a trend has **no row**, and
 * `getTalentGrowth` returns the empty series so the chart shows its encouraging empty state.
 */
export const talentGrowth = pgTable('talent_growth', {
  talentId: text('talent_id')
    .primaryKey()
    .references(() => talents.id, { onDelete: 'cascade' }),
  /** The derived growth series (aggregate points + provenance), never raw history rows. */
  payload: jsonb('payload').notNull().$type<Record<string, unknown>>(),
  /** When the analytics job last (re)computed this row ("data as of" provenance). */
  computedAt: timestamp('computed_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
});

/**
 * Per-song music rollup (epic #153, issue #158) — one row per canonical song key, the derived
 * basis the song list reads instead of re-grouping the whole
 * `cover`/`original` slice on every request (ARCHITECTURE §3, ruling D2). The nightly analytics job
 * (`src/scripts/refresh-analytics.ts`) groups the music slice with the **same #01 predicate** the
 * catalog uses (`songsOf`, so the two never drift) and UPSERTs one row per key.
 * The pure grouping (incl. the cover∩original single-count and the display-name tie-break) lives in
 * the unit-tested `_music.ts`. **Zero YouTube API cost**: it reads only `streams` + `video_stats`.
 *
 * Keyed by the canonical `song_key` (the public hub URL segment) — a lossy lower-cased/hyphen-folded
 * form, so `display_name` carries the actual spelling to render. `videos` is a bounded, denormalized
 * JSONB ref list (rewritten wholesale each run, no FK) so a removed stream never blocks the rollup.
 * UPSERT on the `song_key` PK keeps one current row per song (idempotent re-runs), exactly like
 * `talent_devotion` / `talent_replay`. **NULL-safe**: `total_views` is nullable — `NULL` means no
 * video in the group exposes a view count, never a fabricated `0`.
 */
export const musicSongs = pgTable('music_songs', {
  /** Canonical song key (NFKC + lower-case + hyphen-folded) — the public hub URL segment. */
  songKey: text('song_key').primaryKey(),
  /** Most-frequent original tag spelling across the group (never the lossy key). */
  displayName: text('display_name').notNull(),
  /** Distinct videos in the group. */
  videoCount: integer('video_count').notNull().default(0),
  /** Distinct talents (hosts + participants) across every version — the song's reach. */
  talentCount: integer('talent_count').notNull().default(0),
  /** Σ visible view counts across the group; NULL when no video exposes a view count. */
  totalViews: bigint('total_views', { mode: 'number' }),
  /** Original-song versions in the group (provenance). */
  originalCount: integer('original_count').notNull().default(0),
  /** Cover versions in the group (provenance). */
  coverCount: integer('cover_count').notNull().default(0),
  /** The group's videos (lean refs, chronological) — the bounded ref list for the hub. */
  videos: jsonb('videos')
    .notNull()
    .$type<
      {
        videoId: string;
        hostId: string;
        kind: 'cover' | 'original' | 'dance';
        startedAt: string;
        viewCount: number | null;
      }[]
    >()
    .default([]),
  /**
   * The video whose picture is at the top of the song's page (`pickSongHero`), for the list of
   * songs (#706). NULL only until the job first runs after the migration.
   */
  artVideoId: text('art_video_id'),
  /** That video is a Short, so its picture is vertical. */
  artVertical: boolean('art_vertical').notNull().default(false),
  /** When the analytics job last (re)computed this row ("data as of" provenance). */
  computedAt: timestamp('computed_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
});

/**
 * Views each music video gained in its last 7 days (#432): 「この7日」 on the talent page and the
 * talent's music page, and the 「いまの伸びなら約○日」 estimate. One row per video tagged
 * `cover`, `original`, `dance` or `singing_stream` (the music page's 歌枠 tab) whose gain can be
 * told; a video with no row shows 「—」.
 *
 * The nightly analytics job (`src/scripts/refresh-analytics.ts`) rebuilds it wholesale (DELETE +
 * INSERT in one transaction) from `video_stats` (the latest reading) and, per video, the newest
 * `video_stats_history` row from before the 7 days. The pure rules (when the reading 7 days ago is a
 * real record, a video published inside the 7 days) live in the unit-tested `_song-gains.ts`.
 * **Zero YouTube API cost.** Like `music_songs`, no FK: a stream removed between the job's read and
 * its write never fails the rebuild, and the pages only ever look rows up by id.
 *
 * Derived, so it is **empty right after the migration** until the job runs; the pages then show
 * 「—」 and no estimates, never an error.
 */
export const musicVideoGains = pgTable('music_video_gains', {
  videoId: text('video_id').primaryKey(),
  /**
   * Views gained from `from_at` to `to_at`; never negative. The base is the last reading on
   * or before the UTC day 7 days before `to_at`'s day, so the span is about 6 to 7+ days.
   */
  viewsGained: bigint('views_gained', { mode: 'number' }).notNull(),
  /**
   * When the base count is known for: its history row, the start of the later sweep day that
   * confirmed it unchanged, or the publish time of a video with no reading before (base 0).
   * The estimate divides by `to_at − from_at`, the real span, not by 7.
   */
  fromAt: timestamp('from_at', { withTimezone: true, mode: 'date' }).notNull(),
  /** The latest reading the gain runs to (`video_stats.fetched_at`). */
  toAt: timestamp('to_at', { withTimezone: true, mode: 'date' }).notNull(),
  /** When the analytics job last (re)computed this row ("data as of" provenance). */
  computedAt: timestamp('computed_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
});

/**
 * Deterministic tag alias map produced by `src/scripts/normalize-tags.ts`.
 *
 * One row per raw tag spelling that resolves to a *different* canonical tag —
 * the persisted, auditable record of how `streams.raw_tags` were folded into
 * `streams.tags`. Storing it in the database (not just in the script) means the
 * canonical `tags` can be rebuilt from `raw_tags` without re-deriving the map.
 * Plain text keys: tags are values, not relational entities, so there is no FK
 * to a tags table.
 */
export const tagAliases = pgTable(
  'tag_aliases',
  {
    /** The raw tag spelling (NFKC-normalised), e.g. "マイクラ". */
    alias: text('alias').primaryKey(),
    /** The canonical spelling it folds into, e.g. "Minecraft". */
    canonical: text('canonical').notNull(),
    /** Provenance of the decision: 'bracket' | 'synonym' | 'merge'. */
    source: text('source').notNull(),
  },
  // Reverse lookups ("which raw spellings map to this canonical?") for auditing.
  (table) => [index('tag_aliases_canonical_idx').on(table.canonical)],
);

/**
 * Dead-letter markers for videos whose Gemini extraction failed at the content
 * level (a blocked, empty or unusable answer). One row per video — `video_id` is
 * the PRIMARY KEY, and the upsert adds 1 to `attempts` atomically. Overlapping
 * poll runs don't lose a failure, but each one counts, so this isn't idempotent.
 * Once `attempts` reaches the quarantine threshold (`@/ingestion/quarantine`), the
 * poll endpoint and `seed-historical.ts` skip the id. Before then, they only retry
 * the video if the answer check passes (`@/ingestion/answer-check`). The manual-override script
 * (`src/scripts/ingest-video-override.ts`) is the escape hatch, but it saves the
 * host as the only participant.
 *
 * `channel_id` is the raw YouTube channel id (`UC…`), not a talents FK — it is
 * diagnostic context for the human reviewing the quarantine, and must survive
 * even if the roster row is ever re-keyed or removed.
 */
export const ingestionFailures = pgTable('ingestion_failures', {
  videoId: text('video_id').primaryKey(),
  channelId: text('channel_id').notNull(),
  /**
   * Last failure message, e.g. "Gemini blocked the prompt (finishReason: SAFETY)".
   * Since #355, unusable-answer messages never include text from the answer. NUL is
   * removed from every message.
   */
  reason: text('reason').notNull(),
  attempts: integer('attempts').notNull().default(1),
  firstSeen: timestamp('first_seen', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  lastSeen: timestamp('last_seen', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
});

/**
 * Join table = the collaboration edges. The composite primary key guarantees a
 * talent appears at most once per stream, and both FKs guarantee referential
 * integrity (no participation can reference a missing stream or talent).
 */
export const streamParticipants = pgTable(
  'stream_participants',
  {
    streamId: text('stream_id')
      .notNull()
      .references(() => streams.id, { onDelete: 'cascade' }),
    talentId: text('talent_id')
      .notNull()
      .references(() => talents.id, { onDelete: 'cascade' }),
  },
  (table) => [
    primaryKey({ columns: [table.streamId, table.talentId] }),
    // The composite PK covers stream_id-prefixed lookups; this covers the
    // reverse direction ("which streams did talent X join?") + cascade deletes.
    index('stream_participants_talent_id_idx').on(table.talentId),
  ],
);

export const talentsRelations = relations(talents, ({ many }) => ({
  hostedStreams: many(streams),
  participations: many(streamParticipants),
}));

export const streamsRelations = relations(streams, ({ one, many }) => ({
  host: one(talents, { fields: [streams.hostId], references: [talents.id] }),
  participants: many(streamParticipants),
}));

export const streamParticipantsRelations = relations(streamParticipants, ({ one }) => ({
  stream: one(streams, {
    fields: [streamParticipants.streamId],
    references: [streams.id],
  }),
  talent: one(talents, {
    fields: [streamParticipants.talentId],
    references: [talents.id],
  }),
}));

/** Full schema object handed to `drizzle()` so the relational query API works. */
export const schema = {
  talents,
  streams,
  videoStats,
  videoStatsHistory,
  channelStatsHistory,
  talentTerms,
  talentMilestones,
  analyticsSnapshots,
  talentDevotion,
  talentReplay,
  talentGrowth,
  musicSongs,
  musicVideoGains,
  streamParticipants,
  tagAliases,
  ingestionFailures,
  talentsRelations,
  streamsRelations,
  streamParticipantsRelations,
};
