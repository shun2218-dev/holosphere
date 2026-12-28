/**
 * The work of `repair-phantom-mates.ts` (#336) around the rules: read the videos, ask
 * YouTube and Gemini, and write or undo an approved plan. Everything outside is passed
 * in, so that tests can run it without a database, a key or the network.
 */
import { SHARED_CHANNEL } from '@/data/shared-channel';
import { type GeminiCallBudget, GeminiCallBudgetExceededError } from '@/ingestion/extract';
import { isExtractionContentFailure, isQuotaExhausted } from '@/ingestion/quarantine';
import { describeHardCap, hardCapReasonOf } from '@/ingestion/retry';
import {
  type VideoDetails,
  type YouTubeCallBudget,
  YouTubeCallBudgetExceededError,
  youtubeLimitOf,
} from '@/ingestion/youtube';

import {
  answerNames,
  applyVetoes,
  type ComparedVideo,
  compareWithNow,
  type Decision,
  descriptionSign,
  hasNicknames,
  type MateRepair,
  matesOn,
  type Reason,
  type RosterTalent,
  type SavedStream,
  titleSign,
  type Veto,
} from './_repair-phantom-mates';
import { type Credits, planRevert } from './_repair-shared-channel';

/** Only this part of `pg` is needed, so tests can pass a fake. */
export interface DbClient {
  query(
    sql: string,
    params?: unknown[],
    // biome-ignore lint/suspicious/noExplicitAny: the shape depends on the statement, as in pg
  ): Promise<{ rows: any[]; rowCount?: number | null }>;
}

/** `videos.list` takes up to 50 ids for 1 quota unit. */
export const IDS_PER_CALL = 50;
/** How often Gemini must leave someone out. */
export const GEMINI_RUNS = 2;
/** After this many failed requests in a row, something is wrong with Gemini or the key. */
export const MAX_FAILURES_IN_A_ROW = 3;

// ---- Reading ------------------------------------------------------------------------

export interface Selection {
  talentId: string;
  /** "YYYY-MM-DD" in Japan. It only selects videos, and never decides anything. */
  from: string;
}

/**
 * The selected videos and the roster, from a transaction that Postgres itself keeps
 * read-only. It ends before any API call, so it holds nothing open meanwhile.
 */
export async function readSelection(
  client: DbClient,
  { talentId, from }: Selection,
): Promise<{ streams: SavedStream[]; roster: RosterTalent[] }> {
  await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
  try {
    const { rows: roster } = await client.query(
      `SELECT id, name, name_jp AS "nameJp", generation, youtube_channel_id AS "channelId"
         FROM talents ORDER BY id`,
    );
    if (!roster.some(({ id }) => id === talentId)) {
      throw new Error(`There is no talent "${talentId}" in the database.`);
    }
    const { rows } = await client.query(
      `SELECT s.id, s.title, s.description, s.host_id AS "hostId", s.kind,
              s.started_at AS "startedAt",
              ARRAY(SELECT sp.talent_id FROM stream_participants sp
                     WHERE sp.stream_id = s.id ORDER BY sp.talent_id) AS "participantIds"
         FROM streams s
        WHERE s.host_id <> $1
          AND s.host_id <> ALL($2::text[])
          AND s.started_at >= $3::timestamptz
          AND EXISTS (SELECT 1 FROM stream_participants sp
                       WHERE sp.stream_id = s.id AND sp.talent_id = $1)
        ORDER BY s.started_at DESC, s.id`,
      [talentId, [...SHARED_CHANNEL.owners], `${from}T00:00:00+09:00`],
    );
    return {
      roster,
      streams: rows.map((row) => ({ ...row, startedAt: new Date(row.startedAt).toISOString() })),
    };
  } finally {
    await client.query('ROLLBACK');
  }
}

export interface Estimate {
  /** Selected videos. */
  videos: number;
  /** Those with a stored generation-mate of their host. Only these are looked at. */
  withMates: number;
  /** People to decide about, over all videos. */
  people: number;
  youtubeUnits: number;
  /** Without retries. The titles and descriptions on YouTube can only make it smaller. */
  geminiRequests: number;
}

/** What a preview would cost at most, from the database alone. */
export function estimate(
  streams: readonly SavedStream[],
  roster: readonly RosterTalent[],
): Estimate {
  const withMates = streams.filter((stream) => matesOn(stream, roster).length > 0);
  const open = withMates.filter((stream) =>
    matesOn(stream, roster).some(
      (mate) =>
        hasNicknames(mate.id) && titleSign(stream.title, mate, stream.hostId, roster) === null,
    ),
  );
  return {
    videos: streams.length,
    withMates: withMates.length,
    people: withMates.reduce((sum, stream) => sum + matesOn(stream, roster).length, 0),
    youtubeUnits: Math.ceil(withMates.length / IDS_PER_CALL),
    geminiRequests: open.length * GEMINI_RUNS,
  };
}

// ---- The preview --------------------------------------------------------------------

export interface PreviewInput {
  streams: readonly SavedStream[];
  roster: readonly RosterTalent[];
  /** One `videos.list` call. Throws when it fails. */
  fetchBatch: (ids: string[]) => Promise<VideoDetails[]>;
  /** One answer from Gemini that read the description, or an error. */
  ask: (video: VideoDetails, hostId: string) => Promise<string[]>;
  log?: (line: string) => void;
}

export interface PreviewResult {
  decisions: Decision[];
  /** Why it stopped early, or `null` when everything was checked. */
  stopped: string | null;
}

const message = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

/**
 * Decide about every person, cheapest checks first: the title, then the description,
 * and Gemini only for those still open. A spent limit or quota ends it; the people not
 * reached are `stopped`, and the result can't be applied.
 */
export async function preview(input: PreviewInput): Promise<PreviewResult> {
  const { roster, fetchBatch, ask, log = () => undefined } = input;
  const streams = input.streams.filter((stream) => matesOn(stream, roster).length > 0);
  const found = new Map<string, VideoDetails>();
  const failed = new Set<string>();
  let stopped: string | null = null;

  for (let i = 0; i < streams.length && !stopped; i += IDS_PER_CALL) {
    const ids = streams.slice(i, i + IDS_PER_CALL).map(({ id }) => id);
    try {
      for (const video of await fetchBatch(ids)) found.set(video.id, video);
    } catch (error) {
      if (error instanceof YouTubeCallBudgetExceededError) stopped = message(error);
      else if (youtubeLimitOf(error)) stopped = 'The YouTube quota or rate limit is reached.';
      else {
        for (const id of ids) failed.add(id);
        log(`videos.list failed for ${ids.length} video(s), which stay unclear.`);
      }
    }
  }
  if (!stopped) log(`YouTube returned ${found.size} of ${streams.length} video(s).`);

  const byHost = new Map<string, ComparedVideo[]>();
  for (const { id, hostId, startedAt } of streams) {
    const video = found.get(id);
    if (!video) continue;
    const { description } = video;
    byHost.set(hostId, [...(byHost.get(hostId) ?? []), { id, description, startedAt }]);
  }

  const decisions: Decision[] = [];
  let failures = 0;
  for (const [index, stream] of streams.entries()) {
    const decide = (mate: RosterTalent, reason: Reason, note = '') => {
      const { id: streamId, title, startedAt, hostId } = stream;
      decisions.push({ streamId, title, startedAt, hostId, talentId: mate.id, reason, note });
    };
    const mates = matesOn(stream, roster);
    const video = found.get(stream.id);
    const early = stopped ? 'stopped' : videoProblem(stream, video, failed, roster);
    if (early || !video) {
      for (const mate of mates) decide(mate, early ?? 'video-missing');
      continue;
    }

    const open: Array<{ mate: RosterTalent; note: string }> = [];
    for (const mate of mates) {
      const { reason, note } = signOf(stream, video, mate, roster, byHost.get(stream.hostId) ?? []);
      if (reason) decide(mate, reason, note);
      else open.push({ mate, note });
    }

    let problem: Reason | null = null;
    let asking = open;
    for (let run = 1; run <= GEMINI_RUNS && asking.length > 0 && !problem; run += 1) {
      try {
        const answer = await ask(video, stream.hostId);
        failures = 0;
        for (const { mate } of asking.filter((o) => answerNames(answer, o.mate))) {
          decide(mate, 'gemini-names-them', `${run}回目`);
        }
        asking = asking.filter((o) => !answerNames(answer, o.mate));
      } catch (error) {
        const limit = limitReached(error);
        if (limit) {
          stopped = limit;
          problem = 'stopped';
        } else if (isExtractionContentFailure(error)) {
          failures = 0;
          problem = 'gemini-blocked';
        } else {
          failures += 1;
          problem = 'gemini-failed';
          if (failures >= MAX_FAILURES_IN_A_ROW) {
            stopped = `Gemini failed ${failures} times in a row: ${message(error)}`;
          }
        }
      }
    }
    for (const { mate, note } of asking) decide(mate, problem ?? 'removed', problem ? '' : note);
    if ((index + 1) % 25 === 0) log(`${index + 1} of ${streams.length} video(s) checked.`);
  }
  return { decisions, stopped };
}

function limitReached(error: unknown): string | null {
  if (error instanceof GeminiCallBudgetExceededError) return message(error);
  if (!isQuotaExhausted(error)) return null;
  return `Stopped by Gemini: ${describeHardCap(hardCapReasonOf(error) ?? 'unknown')}`;
}

/** Why nothing can be said about anyone on this video, or `null`. */
function videoProblem(
  stream: SavedStream,
  video: VideoDetails | undefined,
  failed: ReadonlySet<string>,
  roster: readonly RosterTalent[],
): Reason | null {
  if (!video) return failed.has(stream.id) ? 'youtube-failed' : 'video-missing';
  if (video.channelId !== roster.find(({ id }) => id === stream.hostId)?.channelId) {
    return 'other-channel';
  }
  return video.durationMin > 0 ? null : 'not-finished';
}

/**
 * The first two checks, on what YouTube has now and on what we saved at ingestion: the
 * uploader may have edited either, and one sign that they took part is enough.
 */
function signOf(
  stream: SavedStream,
  video: VideoDetails,
  mate: RosterTalent,
  roster: readonly RosterTalent[],
  others: readonly ComparedVideo[],
): { reason: Reason | null; note: string } {
  if (!hasNicknames(mate.id)) return { reason: 'no-nicknames', note: '' };
  for (const title of new Set([video.title, stream.title])) {
    const reason = titleSign(title, mate, stream.hostId, roster);
    if (reason) return { reason, note: '' };
  }
  const { generation } = mate;
  const mates = roster.filter((p) => p.generation === generation && p.id !== stream.hostId);
  const check = (description: string) =>
    descriptionSign({ ...stream, description }, mate, mates, others);
  const now = check(video.description);
  if (now.reason || !stream.description || stream.description === video.description) return now;
  const saved = check(stream.description);
  return saved.reason ? saved : now;
}

/** The lines about a run's cost, for the screen and the owner's list. */
export const usageLines = (youtube: YouTubeCallBudget, gemini: GeminiCallBudget): string[] => [
  `使った量: YouTube ${youtube.used}単位（上限 ${youtube.limit}）、Gemini ${gemini.used}回（上限 ${gemini.limit}）`,
];

// ---- Writing ------------------------------------------------------------------------

type Row = Pick<SavedStream, 'id' | 'title'> & Credits;

/**
 * Lock the videos against other writers, then read them. The lock must be its own
 * statement: one that also read the participants would see them as they were before it
 * waited. NO KEY UPDATE still lets the metrics sweep add rows that point here.
 */
async function lockAndRead(client: DbClient, ids: string[], lock: boolean): Promise<Row[]> {
  if (lock) {
    await client.query(
      'SELECT id FROM streams WHERE id = ANY($1::text[]) ORDER BY id FOR NO KEY UPDATE',
      [ids],
    );
  }
  const { rows } = await client.query(
    `SELECT s.id, s.title, s.host_id AS "hostId", s.kind,
            ARRAY(SELECT sp.talent_id FROM stream_participants sp
                   WHERE sp.stream_id = s.id ORDER BY sp.talent_id) AS "participantIds"
       FROM streams s
      WHERE s.id = ANY($1::text[])
      ORDER BY s.started_at DESC, s.id`,
    [ids],
  );
  return rows;
}

async function begin(client: DbClient, writes: boolean): Promise<void> {
  // Each statement of a run that writes must see what was committed before it (READ
  // COMMITTED), for the read after the lock. Postgres refuses any write in the other.
  await client.query(
    writes
      ? 'BEGIN ISOLATION LEVEL READ COMMITTED READ WRITE'
      : 'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY',
  );
  // Give up instead of waiting forever for another writer.
  await client.query("SET LOCAL lock_timeout = '30s'");
}

async function write(client: DbClient, repairs: readonly MateRepair[]): Promise<void> {
  for (const { streamId, after, added, removed } of repairs) {
    await client.query('UPDATE streams SET kind = $2 WHERE id = $1', [streamId, after.kind]);
    if (removed.length > 0) {
      const { rowCount } = await client.query(
        'DELETE FROM stream_participants WHERE stream_id = $1 AND talent_id = ANY($2::text[])',
        [streamId, removed],
      );
      if (rowCount !== removed.length) {
        throw new Error(`${streamId}: ${rowCount} row(s) deleted instead of ${removed.length}.`);
      }
    }
    if (added.length > 0) {
      await client.query(
        `INSERT INTO stream_participants (stream_id, talent_id)
         SELECT $1, unnest($2::text[]) ON CONFLICT DO NOTHING`,
        [streamId, added],
      );
    }
  }
}

/**
 * Write an approved plan, minus the vetoes, in ONE transaction. It writes nothing at all
 * if any of its videos changed since the preview, or if it was already applied.
 * `beforeWrite` saves the run's file, so there is always a way back.
 */
export async function applyPlan(
  client: DbClient,
  plan: readonly MateRepair[],
  vetoes: readonly Veto[],
  beforeWrite: (repairs: MateRepair[]) => void,
): Promise<MateRepair[]> {
  const repairs = applyVetoes(plan, vetoes);
  if (repairs.length === 0) return [];
  await begin(client, true);
  try {
    const now = await lockAndRead(
      client,
      repairs.map(({ streamId }) => streamId),
      true,
    );
    const { changed, done } = compareWithNow(repairs, now);
    if (done.length === repairs.length) {
      await client.query('ROLLBACK');
      return [];
    }
    const different = [...changed, ...done];
    if (different.length > 0) {
      throw new Error(
        `${different.length} video(s) changed since the preview, so nothing was written: ` +
          `${different.slice(0, 20).join(', ')}${different.length > 20 ? ', …' : ''}. ` +
          'Do another preview and have it reviewed.',
      );
    }
    beforeWrite(repairs);
    await write(client, repairs);
    await client.query('COMMIT');
    return repairs;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  }
}

/** Put back what a run removed, only on videos that are still as it left them. */
export async function revertRun(
  client: DbClient,
  applied: readonly MateRepair[],
  writes: boolean,
  beforeWrite: (reverts: MateRepair[]) => void,
): Promise<{ reverts: MateRepair[]; skipped: string[] }> {
  await begin(client, writes);
  try {
    const now = await lockAndRead(
      client,
      applied.map(({ streamId }) => streamId),
      writes,
    );
    const plan = planRevert(applied, now);
    if (!writes || plan.reverts.length === 0) {
      await client.query('ROLLBACK');
      return plan;
    }
    beforeWrite(plan.reverts);
    await write(client, plan.reverts);
    await client.query('COMMIT');
    return plan;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  }
}
