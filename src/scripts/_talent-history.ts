/**
 * The nightly job's read of one talent's view history. Apart from `refresh-analytics.ts`,
 * which runs as soon as it is imported, so that a test can check whose videos are read.
 */
import { sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';

import { ownStreams } from '@/db/own-streams';
import type { schema } from '@/db/schema';
import type { GrowthSample } from '@/domain/talent/growth';

import type { ReplayVideo } from './_replay';
import type { VelocitySample } from './_velocity';

/**
 * Most-recent history rows fetched **per video** for the two per-talent rollups that read a
 * talent's whole catalogue: the Resonance Replay (#133) and the growth series (#190). The replay
 * downsamples to ≤ `MAX_FRAMES` keyframes and the growth series windows to its display range, so
 * this only bounds how far back each video's series can reach — and with delta-on-change history
 * that span is most of a video's tracked life (at daily sweeps, ~200 days). Capped per video (not
 * per talent) so one prolific catalogue can't blow up memory, mirroring the windowed boards'
 * per-video `row_number` cap. No recency filter: both rollups tell the *whole* journey, not just
 * what is active now.
 */
const TALENT_HISTORY_ROWS_PER_VIDEO = 200;
/**
 * How far back (days) the growth series reads every reading and every day the metrics sweep ran
 * (#393). Covers the series' 90-day window, the 7-day velocity look-back before it and slack.
 * Further back, the per-video row cap applies and a day only keeps the points it already has.
 */
export const GROWTH_LOOKBACK_DAYS = 120;

/** Coerce a pg int8 column (returned as a string, or null when hidden/absent) to a number. */
const toNumber = (value: string | null): number | null => (value === null ? null : Number(value));

/**
 * One raw `db.execute` row from the per-talent Replay history query — the counts plus the stream
 * title for the racer label / chapter caption (pg returns int8 as text). No host column: the query
 * is already scoped to one talent.
 */
type RawReplayRow = {
  video_id: string;
  captured_at: Date | string;
  view_count: string | null;
  like_count: string | null;
  comment_count: string | null;
  title: string;
  started_at: Date | string;
};

/**
 * One talent's history, as the two per-talent rollups read it. Replay gets each video's newest
 * {@link TALENT_HISTORY_ROWS_PER_VIDEO} rows, as before. Growth also gets every reading in the last
 * {@link GROWTH_LOOKBACK_DAYS} days and the last one before them (#393), and each publish time.
 */
export interface TalentHistory {
  replay: ReplayVideo[];
  growth: GrowthSample[];
  publishedAt: Map<string, string>;
}

/**
 * Fetch one talent's hosted videos' history for the Resonance Replay ({@link buildReplay}) and the
 * growth series ({@link buildGrowthSeries}, #190) in one read, so the job's heaviest query is not
 * run twice.
 *
 * A row is kept when any of these hold:
 * - it is among the video's newest {@link TALENT_HISTORY_ROWS_PER_VIDEO} rows — the whole-journey
 *   cap the replay has always used, so one prolific catalogue can't blow up memory;
 * - it is inside the last {@link GROWTH_LOOKBACK_DAYS} days (#393). The cap alone could drop
 *   in-window readings of a busy video, and the growth series would then carry the oldest kept
 *   reading back over them and lose real gains. The days bound it: at two sweeps a day, at most
 *   ~240 rows a video, and only for videos that changed on every sweep;
 * - it is the video's last reading before those days, so the window starts from a real total.
 *
 * Only the capped rows go to the replay, so its frames are unchanged. Counts arrive as int8 text
 * and are coerced; a hidden like/comment stays `null`. Rows arrive grouped by `video_id`
 * (ORDER BY `video_id, captured_at`), so consecutive rows fold into one video's ascending list.
 *
 * Each of the three is its own range scan of the `(video_id, captured_at)` PK index per video
 * (#415): the newest rows (`LIMIT`), the rows since the bound, and the one row before it. So a
 * video's rows older than all three are never read, and the read does not grow with the whole
 * history (before #415, two window functions ran over every row of every video first). A row
 * picked by more than one is returned once, kept for the replay when the cap picked it.
 */
export async function fetchTalentHistory(
  db: Pick<NodePgDatabase<typeof schema>, 'execute'>,
  talentId: string,
): Promise<TalentHistory> {
  const result = await db.execute<RawReplayRow & { in_cap: boolean }>(sql`
    WITH videos AS (
      SELECT id, title, started_at FROM streams WHERE ${ownStreams(talentId)}
    ),
    bound AS (
      SELECT now() - (${GROWTH_LOOKBACK_DAYS}::int * interval '1 day') AS since
    ),
    picked AS (
      SELECT c.video_id, c.captured_at, c.view_count, c.like_count, c.comment_count,
             true AS in_cap
      FROM videos v
      CROSS JOIN LATERAL (
        SELECT h.video_id, h.captured_at, h.view_count, h.like_count, h.comment_count
        FROM video_stats_history h
        WHERE h.video_id = v.id
        ORDER BY h.captured_at DESC
        LIMIT ${TALENT_HISTORY_ROWS_PER_VIDEO}
      ) c
      UNION ALL
      SELECT h.video_id, h.captured_at, h.view_count, h.like_count, h.comment_count,
             false AS in_cap
      FROM videos v
      CROSS JOIN bound b
      JOIN video_stats_history h ON h.video_id = v.id AND h.captured_at >= b.since
      UNION ALL
      SELECT p.video_id, p.captured_at, p.view_count, p.like_count, p.comment_count,
             false AS in_cap
      FROM videos v
      CROSS JOIN bound b
      CROSS JOIN LATERAL (
        SELECT h.video_id, h.captured_at, h.view_count, h.like_count, h.comment_count
        FROM video_stats_history h
        WHERE h.video_id = v.id AND h.captured_at < b.since
        ORDER BY h.captured_at DESC
        LIMIT 1
      ) p
    )
    SELECT
      r.video_id, r.captured_at, r.view_count, r.like_count, r.comment_count, v.title,
      v.started_at, bool_or(r.in_cap) AS in_cap
    FROM picked r
    JOIN videos v ON v.id = r.video_id
    GROUP BY
      r.video_id, r.captured_at, r.view_count, r.like_count, r.comment_count, v.title,
      v.started_at
    ORDER BY r.video_id, r.captured_at ASC
  `);

  const replay = new Map<string, ReplayVideo & { samples: VelocitySample[] }>();
  const growth: GrowthSample[] = [];
  const publishedAt = new Map<string, string>();
  for (const row of result.rows) {
    const sample: VelocitySample = {
      capturedAt: new Date(row.captured_at).toISOString(),
      viewCount: toNumber(row.view_count),
      likeCount: toNumber(row.like_count),
      commentCount: toNumber(row.comment_count),
    };
    growth.push({ videoId: row.video_id, ...sample });
    if (!publishedAt.has(row.video_id)) {
      publishedAt.set(row.video_id, new Date(row.started_at).toISOString());
    }
    if (!row.in_cap) continue;
    let video = replay.get(row.video_id);
    if (!video) {
      video = {
        videoId: row.video_id,
        title: row.title,
        samples: [],
        publishedAt: publishedAt.get(row.video_id) ?? null,
      };
      replay.set(row.video_id, video);
    }
    video.samples.push(sample);
  }
  return { replay: [...replay.values()], growth, publishedAt };
}
