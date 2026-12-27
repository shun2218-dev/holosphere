/**
 * The metrics sweep's run log (#412, #415): which runs finished, and whose videos each one
 * read. Pure rules, kept apart from the database so they can be tested.
 *
 * `video_stats_history` gets a row only when a count changed, so a day's rows cannot say
 * whether the sweep finished that day, or whether it read a given talent's videos. The sweep
 * (`refresh-metrics.ts`) therefore records each run in one `analytics_snapshots` row
 * ({@link METRICS_SWEEPS_KEY}; no new table, no migration): when it started and finished,
 * whether it reached every video ({@link SweepRun.complete}), and the talents whose videos it
 * did not read ({@link SweepRun.unmeasuredHosts}). The nightly job (`refresh-analytics.ts`)
 * turns that into the days each talent was measured ({@link buildSweepDays}).
 *
 * A run belongs to the UTC day it finished on: by then it has read every video it was going to
 * read, while the day it started on (a run across midnight) has only part of its readings.
 */

import { channelHostOf } from '@/data/shared-channel';
import { METRICS_SWEEPS_KEY } from '@/db/schema';

/** `analytics_snapshots.key` of the run log (defined beside the table). No page reads it. */
export { METRICS_SWEEPS_KEY };

/**
 * How long a run stays in the log (days). Longer than the growth rollup's look-back (120 days)
 * so every day it reads has its runs.
 */
export const SWEEP_LOG_RETENTION_DAYS = 150;

/** One run of the metrics sweep. */
export interface SweepRun {
  /** ISO-8601. */
  startedAt: string;
  /** ISO-8601. Its UTC day is the day the run counts for. */
  finishedAt: string;
  /**
   * It tried every video: not stopped by a quota/rate stop, not capped by `MAX_BATCHES`. A
   * run that was not complete measures no one.
   */
  complete: boolean;
  /**
   * Talents (`streams.host_id`) it did not measure, though it was complete: a batch with one
   * of their videos failed (API or database), or none of their videos came back (all private
   * or removed). Empty for a run that was not complete (it measures no one anyway).
   */
  unmeasuredHosts: string[];
}

/** The `analytics_snapshots` payload. Oldest run first. */
export interface SweepLog {
  metric: 'metrics_sweeps';
  runs: SweepRun[];
}

const MS_PER_DAY = 86_400_000;
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

const isTime = (value: unknown): value is string =>
  typeof value === 'string' && Number.isFinite(Date.parse(value));

/** UTC day (`YYYY-MM-DD`) of an ISO time. */
const dayOf = (iso: string): string => new Date(iso).toISOString().slice(0, 10);

/**
 * The runs of a stored payload, oldest first. Anything that is not a well-formed run is left
 * out, never guessed; a payload that is not a log at all reads as no runs.
 */
export function parseSweepRuns(payload: unknown): SweepRun[] {
  if (typeof payload !== 'object' || payload === null) return [];
  const runs = (payload as { runs?: unknown }).runs;
  if (!Array.isArray(runs)) return [];
  const out: SweepRun[] = [];
  for (const run of runs) {
    if (typeof run !== 'object' || run === null) continue;
    const { startedAt, finishedAt, complete, unmeasuredHosts } = run as Record<string, unknown>;
    if (!isTime(startedAt) || !isTime(finishedAt) || typeof complete !== 'boolean') continue;
    if (!Array.isArray(unmeasuredHosts)) continue;
    out.push({
      startedAt,
      finishedAt,
      complete,
      unmeasuredHosts: unmeasuredHosts.filter((h): h is string => typeof h === 'string'),
    });
  }
  return out.sort((a, b) => Date.parse(a.finishedAt) - Date.parse(b.finishedAt));
}

/**
 * The log with `run` added, and runs that finished more than
 * {@link SWEEP_LOG_RETENTION_DAYS} days before `now` dropped.
 */
export function appendSweepRun(previous: unknown, run: SweepRun, now: Date): SweepLog {
  const keepFrom = now.getTime() - SWEEP_LOG_RETENTION_DAYS * MS_PER_DAY;
  const runs = [...parseSweepRuns(previous), run].filter(
    (r) => Date.parse(r.finishedAt) >= keepFrom,
  );
  runs.sort((a, b) => Date.parse(a.finishedAt) - Date.parse(b.finishedAt));
  return { metric: 'metrics_sweeps', runs };
}

/** One video the sweep was asked to read. */
export interface SweepVideo {
  id: string;
  hostId: string;
}

/**
 * The talents a complete run did not measure. A talent is measured when every batch holding
 * one of their videos was answered and saved (`settled`; a video missing from the answer is
 * settled — it is private or removed, not unread), and at least one of their videos came back
 * (`read`). Both owners of a shared channel are measured as one, under its first owner
 * (#532). Sorted, for a stable payload.
 */
export function unmeasuredHostsOf(
  videos: readonly SweepVideo[],
  settled: ReadonlySet<string>,
  read: ReadonlySet<string>,
): string[] {
  const failed = new Set<string>();
  const anyRead = new Set<string>();
  for (const video of videos) {
    const host = channelHostOf(video.hostId);
    if (!settled.has(video.id)) failed.add(host);
    if (read.has(video.id)) anyRead.add(host);
  }
  const hosts = new Set(videos.map((v) => channelHostOf(v.hostId)));
  return [...hosts].filter((h) => failed.has(h) || !anyRead.has(h)).sort();
}

/** The days the sweep measured, as the growth rollup and the song gains read them. */
export interface SweepDays {
  /**
   * Days with a complete run, plus the legacy days before the log starts: the sweep reached
   * every video. For reads that are not per talent (the music boards, the song gains).
   */
  siteDays: string[];
  /** Days a complete run measured this talent's videos, plus the legacy days. */
  daysFor(talentId: string): string[];
  /**
   * The first UTC day the log covers, or null with no log. From it on, a day is measured only
   * when a run says so; a day with readings but no such run (a run that stopped partway) is
   * not a day of the growth series (`sweepDaysOnlyFrom` in `buildGrowthSeries`).
   */
  loggedFrom: string | null;
}

/**
 * The measured days from the run log. `legacyDays` are the days the sweep ran by the older
 * evidence (any row that day, which cannot tell a stopped run from a finished one); only the
 * ones before the log starts are used.
 */
export function buildSweepDays(runs: readonly SweepRun[], legacyDays: Iterable<string>): SweepDays {
  let loggedFrom: string | null = null;
  for (const run of runs) {
    const day = dayOf(run.finishedAt);
    if (loggedFrom === null || day < loggedFrom) loggedFrom = day;
  }
  const legacy = [...new Set(legacyDays)].filter(
    (day) => DAY_RE.test(day) && (loggedFrom === null || day < loggedFrom),
  );

  const site = new Set(legacy);
  const complete = runs.filter((run) => run.complete);
  for (const run of complete) site.add(dayOf(run.finishedAt));
  const siteDays = [...site].sort();

  return {
    siteDays,
    loggedFrom,
    daysFor(talentId) {
      const host = channelHostOf(talentId);
      const days = new Set(legacy);
      for (const run of complete) {
        if (!run.unmeasuredHosts.includes(host)) days.add(dayOf(run.finishedAt));
      }
      return [...days].sort();
    },
  };
}
