/**
 * Derived-analytics sweep — title-term frequencies + milestones + macro associations
 * (Phase 1–3).
 *
 * In one scan of `streams` it derives three things and writes them to four tables
 * (`docs/YOUTUBE_ANALYTICS_SPEC.md` §3.4/§4.3, §3.5/§4.4, §3.6/§4.5, all §5.2):
 *
 *   - `talent_terms`        — per talent, the top-{@link TOP_N} most frequent title
 *                             words, with a detected language bucket.
 *   - `talent_milestones`   — per talent, celebratory personal bests: the most-viewed
 *                             stream and the highest "Nth stream of a game".
 *   - `analytics_snapshots` — whole-dataset curated macro associations (spec §3.6),
 *                             one keyed JSONB row each: `'tag_engagement'` (tag/game →
 *                             median engagement density) and `'activity_heatmap'`
 *                             (day-of-week/hour → stream activity volume).
 *
 *   1. SELECT talents             — id + generation (→ branch → Latin language).
 *   2. scan streams in id-chunks  — keyset pagination keeps memory flat (LEFT JOIN
 *                                   `video_stats` for the view/like/comment counts);
 *                                   only the per-talent term *counts* + milestone
 *                                   *state* and the (bounded) association accumulators
 *                                   are retained, never the raw titles or whole list.
 *   3. accumulate                 — term counts via `Intl.Segmenter` (`_terms.ts`);
 *                                   milestone state via `_milestones.ts`; tag-density
 *                                   and day/hour buckets via `_associations.ts`.
 *   4a. tx per talent: rebuild    — DELETE+INSERT the talent's `talent_terms` rows in
 *                                   one transaction; then UPSERT its `talent_milestones`
 *                                   on the (talent_id, kind) PK.
 *   4b. UPSERT snapshots          — finalize the macro associations and UPSERT each on
 *                                   the `analytics_snapshots.key` PK. All writes are
 *                                   idempotent, so the job is safe to re-run/overlap.
 *
 * **Zero YouTube API calls** — titles, tags, and counts are already in the DB; this
 * job does no external I/O at all (so it needs no `YOUTUBE_API_KEY`, only
 * `POSTGRES_URL`). It runs nightly *after* the metrics sweep so it reads fresh counts.
 *
 * Like `src/scripts/refresh-metrics.ts`, this is a standalone Node script: it builds
 * its own node-postgres Drizzle client from `POSTGRES_URL` rather than importing the
 * `server-only` `@/db/client`, so it runs under tsx in CI. The pure derivation logic
 * lives in the unit-tested `./_terms`, `./_milestones`, and `./_associations` modules.
 *
 * Usage:   npx tsx src/scripts/refresh-analytics.ts
 * Env:     POSTGRES_URL  (loaded from .env.local for local runs; provided directly
 *          by the GitHub Actions job in CI). Optional: MAX_DB_FAILED threshold.
 */
import { config } from 'dotenv';
import { asc, eq, gt, sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';

import {
  analyticsSnapshots,
  schema,
  streams,
  talentMilestones,
  talents,
  talentTerms,
  videoStats,
} from '@/db/schema';
import { GENERATION_BRANCH, type GenerationId } from '@/domain/types';

import {
  accumulateActivityHeatmap,
  accumulateTagEngagement,
  createActivityHeatmapAccumulator,
  createTagEngagementAccumulator,
  finalizeActivityHeatmap,
  finalizeTagEngagement,
} from './_associations';
import {
  accumulateMilestoneStream,
  createAccumulator,
  finalizeMilestones,
  type MilestoneAccumulator,
} from './_milestones';
import { accumulateTerms, type LatinLang, type TermCount, topTerms } from './_terms';

// Default to .env.local; set ENV_FILE=.env.production to target another DB.
config({ path: process.env.ENV_FILE ?? '.env.local' });

/** Terms kept per talent (spec §4.3: "top-~50 terms per talent"). */
const TOP_N = 50;
/** Rows per keyset page when scanning streams — bounds memory, table-size-agnostic. */
const SCAN_CHUNK = 1000;
/**
 * Minimum qualifying-stream count a tag needs before its median engagement density is
 * published into the `tag_engagement` snapshot. The small-sample guard (spec §3.6) that
 * keeps a tag carried by a handful of streams from publishing a noisy figure.
 */
const MIN_TAG_SAMPLE = 5;
/** `analytics_snapshots.key` for the tag/game → median engagement-density association. */
const TAG_ENGAGEMENT_KEY = 'tag_engagement';
/** `analytics_snapshots.key` for the day-of-week/hour → activity-volume association. */
const ACTIVITY_HEATMAP_KEY = 'activity_heatmap';

const message = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set — add it to .env.local (or the job env)`);
  return value;
}

/** Read a positive-integer threshold from the env, falling back to `fallback`. */
function threshold(name: string, fallback: number): number {
  const parsed = Number.parseInt(process.env[name] ?? '', 10);
  return Number.isInteger(parsed) && parsed >= 0 ? parsed : fallback;
}

/**
 * Which language Latin-script terms are labelled as. A single token cannot be told
 * apart EN-vs-ID, but the *hosting talent's* hololive branch can: ID branch → 'id',
 * everything else (JP / DEV_IS / EN) → 'en'. Japanese-script terms are always 'ja'
 * regardless of branch (decided by script in `_terms.ts`).
 */
function latinLangFor(generation: GenerationId): LatinLang {
  return GENERATION_BRANCH[generation] === 'ID' ? 'id' : 'en';
}

type Db = ReturnType<typeof drizzle<typeof schema>>;

interface Counts {
  /** Talents in the roster (each gets its term set rebuilt). */
  talents: number;
  /** Stream rows scanned. */
  streamsScanned: number;
  /** Talents that ended up with ≥1 kept term. */
  talentsWithTerms: number;
  /** Total `talent_terms` rows written. */
  termsWritten: number;
  /** Talents that ended up with ≥1 milestone. */
  talentsWithMilestones: number;
  /** Total `talent_milestones` rows UPSERTed. */
  milestonesWritten: number;
  /** `analytics_snapshots` rows UPSERTed (the curated macro associations). */
  snapshotsWritten: number;
  /** Per-talent term rebuild / milestone UPSERT, or a snapshot UPSERT, that rejected. */
  dbFailed: number;
}

/** One scanned stream: the columns the term, milestone, and association passes consume. */
interface ScanRow {
  id: string;
  title: string;
  hostId: string;
  startedAt: Date;
  tags: string[];
  /** Latest `video_stats.view_count`; `null` when hidden/absent or not yet swept. */
  viewCount: number | null;
  /** Latest `video_stats.like_count`; `null` when the uploader hid likes. */
  likeCount: number | null;
  /** Latest `video_stats.comment_count`; `null` when comments are disabled. */
  commentCount: number | null;
}

/**
 * Walk every stream in ascending-id chunks, invoking `onChunk` per batch. Keyset
 * pagination (`id > cursor`) keeps memory flat regardless of table size (mirrors
 * `normalize-tags.ts`); ids never move, so the scan is stable. The LEFT JOIN to
 * `video_stats` carries each stream's latest view/like/comment counts for the
 * milestone and engagement-density passes — left, not inner, so a stream not yet
 * swept (no stats row) is still scanned with `null` counts rather than dropped.
 */
async function scanStreams(db: Db, onChunk: (rows: ScanRow[]) => void): Promise<number> {
  let cursor = '';
  let total = 0;
  for (;;) {
    const rows = await db
      .select({
        id: streams.id,
        title: streams.title,
        hostId: streams.hostId,
        startedAt: streams.startedAt,
        tags: streams.tags,
        viewCount: videoStats.viewCount,
        likeCount: videoStats.likeCount,
        commentCount: videoStats.commentCount,
      })
      .from(streams)
      .leftJoin(videoStats, eq(videoStats.videoId, streams.id))
      .where(gt(streams.id, cursor))
      .orderBy(asc(streams.id))
      .limit(SCAN_CHUNK);
    if (rows.length === 0) break;
    onChunk(rows);
    total += rows.length;
    cursor = rows[rows.length - 1].id;
    if (rows.length < SCAN_CHUNK) break;
  }
  return total;
}

async function main(): Promise<void> {
  const connectionString = requireEnv('POSTGRES_URL');
  const maxDbFailed = threshold('MAX_DB_FAILED', 1);

  const pool = new Pool({ connectionString, max: 5 });
  const db = drizzle(pool, { schema });

  const counts: Counts = {
    talents: 0,
    streamsScanned: 0,
    talentsWithTerms: 0,
    termsWritten: 0,
    talentsWithMilestones: 0,
    milestonesWritten: 0,
    snapshotsWritten: 0,
    dbFailed: 0,
  };

  try {
    // Preload the roster: id → Latin language (from branch). Every talent is
    // rebuilt — including those whose streams all vanished — so stale terms are
    // cleared rather than left dangling.
    const roster = await db
      .select({ id: talents.id, generation: talents.generation })
      .from(talents);
    counts.talents = roster.length;
    if (roster.length === 0) {
      console.log('No talents in the DB — nothing to refresh.');
      return;
    }
    const latinLangById = new Map(roster.map((t) => [t.id, latinLangFor(t.generation)]));

    // Single scan, three derivations: per-talent term counts (counts only — titles are
    // never all held in memory) and per-talent milestone state (only the running
    // best-viewed stream + the major-game stream refs, never the whole stream list),
    // plus the whole-dataset macro associations (per-tag densities + a 7×24 grid —
    // both bounded, never the whole stream list).
    const termsByTalent = new Map<string, Map<string, TermCount>>();
    const milestonesByTalent = new Map<string, MilestoneAccumulator>();
    const tagEngagement = createTagEngagementAccumulator();
    const activityHeatmap = createActivityHeatmapAccumulator();
    counts.streamsScanned = await scanStreams(db, (rows) => {
      for (const row of rows) {
        const latinLang = latinLangById.get(row.hostId);
        if (latinLang === undefined) continue; // host not in roster (shouldn't happen via FK)

        let talentCounts = termsByTalent.get(row.hostId);
        if (!talentCounts) {
          talentCounts = new Map();
          termsByTalent.set(row.hostId, talentCounts);
        }
        accumulateTerms(talentCounts, row.title, latinLang);

        let milestoneAcc = milestonesByTalent.get(row.hostId);
        if (!milestoneAcc) {
          milestoneAcc = createAccumulator();
          milestonesByTalent.set(row.hostId, milestoneAcc);
        }
        accumulateMilestoneStream(milestoneAcc, {
          id: row.id,
          startedAt: row.startedAt,
          tags: row.tags,
          viewCount: row.viewCount,
        });

        // Macro associations (cross-talent, whole-dataset): tag → engagement density
        // (null-safe per §3.1, so hidden/zero-view streams are excluded) and the
        // day-of-week/hour activity grid. Both fold over every stream regardless of host.
        accumulateTagEngagement(tagEngagement, {
          tags: row.tags,
          viewCount: row.viewCount,
          likeCount: row.likeCount,
          commentCount: row.commentCount,
        });
        accumulateActivityHeatmap(activityHeatmap, row.startedAt);
      }
    });

    console.log(
      `Scanned ${counts.streamsScanned} stream(s) across ${counts.talents} talent(s); ` +
        `rebuilding talent_terms (top-${TOP_N} per talent)…`,
    );

    // Rebuild each talent's terms in its own transaction (delete-then-insert). Per
    // talent so one bad row never abandons the whole sweep; idempotent on re-run.
    for (const talentId of latinLangById.keys()) {
      const talentCounts = termsByTalent.get(talentId);
      const rows = (talentCounts ? topTerms(talentCounts, TOP_N) : []).map((t) => ({
        talentId,
        term: t.term,
        lang: t.lang,
        count: t.count,
      }));

      try {
        await db.transaction(async (tx) => {
          await tx.delete(talentTerms).where(eq(talentTerms.talentId, talentId));
          if (rows.length > 0) await tx.insert(talentTerms).values(rows);
        });
        if (rows.length > 0) {
          counts.talentsWithTerms += 1;
          counts.termsWritten += rows.length;
        }
      } catch (error) {
        counts.dbFailed += 1;
        console.warn(`! rebuild failed for talent ${talentId} — ${message(error)}`);
      }
    }

    console.log('Refreshing talent_milestones (most-viewed + Nth-game per talent)…');

    // UPSERT each talent's milestones on the (talent_id, kind) PK. Only talents that
    // hosted ≥1 stream are visited — one with none has no milestone to write. A
    // personal best is monotonic (once earned it is never lost; counts only grow), so
    // an in-place UPSERT keeps "one current row per kind" fresh without a stale sweep.
    // Per talent (not one giant statement) so one rejected row never abandons the rest.
    for (const [talentId, milestoneAcc] of milestonesByTalent) {
      const rows = finalizeMilestones(milestoneAcc).map((m) => ({ talentId, ...m }));
      if (rows.length === 0) continue;

      try {
        await db
          .insert(talentMilestones)
          .values(rows)
          .onConflictDoUpdate({
            target: [talentMilestones.talentId, talentMilestones.kind],
            set: {
              label: sql`excluded.label`,
              streamId: sql`excluded.stream_id`,
              value: sql`excluded.value`,
              achievedAt: sql`excluded.achieved_at`,
              computedAt: sql`now()`,
            },
          });
        counts.talentsWithMilestones += 1;
        counts.milestonesWritten += rows.length;
      } catch (error) {
        counts.dbFailed += 1;
        console.warn(`! milestone upsert failed for talent ${talentId} — ${message(error)}`);
      }
    }

    console.log('Refreshing analytics_snapshots (tag engagement + activity heatmap)…');

    // UPSERT each curated macro association on the `key` PK — one current row per key,
    // so a re-run/overlap overwrites in place (idempotent). The payloads are built from
    // the deterministic finalizers, so an unchanged dataset yields an identical payload.
    // Per key (not one statement) so one rejected snapshot never abandons the other.
    const snapshots: { key: string; payload: Record<string, unknown> }[] = [
      { key: TAG_ENGAGEMENT_KEY, payload: finalizeTagEngagement(tagEngagement, MIN_TAG_SAMPLE) },
      { key: ACTIVITY_HEATMAP_KEY, payload: finalizeActivityHeatmap(activityHeatmap) },
    ];
    for (const snapshot of snapshots) {
      try {
        await db
          .insert(analyticsSnapshots)
          .values(snapshot)
          .onConflictDoUpdate({
            target: analyticsSnapshots.key,
            set: { payload: sql`excluded.payload`, computedAt: sql`now()` },
          });
        counts.snapshotsWritten += 1;
      } catch (error) {
        counts.dbFailed += 1;
        console.warn(`! snapshot upsert failed for key ${snapshot.key} — ${message(error)}`);
      }
    }
  } finally {
    await pool.end();
  }

  console.log(
    `\nDone. talents=${counts.talents} streamsScanned=${counts.streamsScanned} ` +
      `talentsWithTerms=${counts.talentsWithTerms} termsWritten=${counts.termsWritten} ` +
      `talentsWithMilestones=${counts.talentsWithMilestones} ` +
      `milestonesWritten=${counts.milestonesWritten} snapshotsWritten=${counts.snapshotsWritten} ` +
      `dbFailed=${counts.dbFailed}`,
  );

  // Fail the job (and so notify) on a threshold breach — mirrors refresh-metrics.ts.
  if (counts.dbFailed >= maxDbFailed) {
    throw new Error(`Threshold breach: dbFailed=${counts.dbFailed} (≥ ${maxDbFailed})`);
  }
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error('Analytics refresh failed:', message(error));
    process.exit(1);
  });
