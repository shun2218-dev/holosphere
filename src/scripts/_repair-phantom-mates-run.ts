/**
 * The work of `repair-phantom-mates.ts` (#336) around the rules: read the videos, ask
 * YouTube and Gemini, and write or undo an approved plan. Everything outside is passed
 * in, so that tests can run it without a database, a key or the network.
 */
import { SHARED_CHANNEL } from '@/data/shared-channel';
import {
  type GeminiCallBudget,
  GeminiCallBudgetExceededError,
  MAX_DESCRIPTION_CHARS,
} from '@/ingestion/extract';
import { isExtractionContentFailure, isQuotaExhausted } from '@/ingestion/quarantine';
import { describeHardCap, HttpError, hardCapReasonOf } from '@/ingestion/retry';
import {
  type VideoDetails,
  type YouTubeCallBudget,
  YouTubeCallBudgetExceededError,
  youtubeLimitOf,
} from '@/ingestion/youtube';

import {
  asHostVideo,
  type OverlapSign,
  OWN_VIDEO_DAYS,
  type OwnVideo,
  overlapNote,
  overlapSigns,
} from './_phantom-mate-overlap';
import { entriesOf } from './_phantom-mate-sample';
import {
  answerNames,
  type ComparedVideo,
  compareWithNow,
  DAY_MS,
  type Decision,
  type DescriptionSign,
  descriptionSign,
  fingerprint,
  hasNicknames,
  isSoundAnswer,
  linkedVideoIds,
  type MateRepair,
  matesOn,
  type Reason,
  type RosterTalent,
  type SavedStream,
  titleSign,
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

/**
 * Which tables the unqualified names mean here. The address alone doesn't tell: a setting
 * of the connection or the user can choose another schema with a copy of the same rows.
 */
async function readTables(client: DbClient): Promise<string> {
  const { rows } = await client.query(
    `SELECT current_database() AS db, 'streams'::regclass::oid::text AS streams,
            'stream_participants'::regclass::oid::text AS participants`,
  );
  return fingerprint([rows[0].db, rows[0].streams, rows[0].participants].join('|'));
}

export interface Selection {
  talentId: string;
  /** "YYYY-MM-DD" in Japan. It only selects videos, and never decides anything. */
  from: string;
  /** The last day, also in Japan. Without it there is no end. */
  to?: string;
  /**
   * The videos on the owner's list. They are read whatever they are, so that each can be
   * accounted for. The shared channel then isn't left out of the others either.
   */
  listed?: readonly string[];
}

/** Midnight in Japan at the start of a day. */
const startOfDay = (day: string): number => Date.parse(`${day}T00:00:00+09:00`);

async function readRoster(client: DbClient): Promise<RosterTalent[]> {
  const { rows } = await client.query(
    `SELECT id, name, name_jp AS "nameJp", generation, youtube_channel_id AS "channelId"
       FROM talents ORDER BY id`,
  );
  return rows;
}

/**
 * The videos on the channels of everyone who may be removed, from around that time. One
 * query for all of them. A video of both owners of the shared channel is each one's own,
 * whoever its host is (see `videoOwnerIds`). Which of them overlap is decided in `_phantom-mate-overlap`.
 */
async function readOwnVideos(
  client: DbClient,
  streams: ReadonlyArray<Pick<SavedStream, 'hostId' | 'participantIds' | 'startedAt'>>,
  roster: readonly RosterTalent[],
): Promise<OwnVideo[]> {
  const mates = new Set(streams.flatMap((stream) => matesOn(stream, roster).map(({ id }) => id)));
  if (mates.size === 0) return [];
  const times = streams.map(({ startedAt }) => Date.parse(startedAt));
  const day = (time: number): string => new Date(time).toISOString();
  const first = times.reduce((a, b) => Math.min(a, b));
  const last = times.reduce((a, b) => Math.max(a, b));
  const { rows } = await client.query(
    `SELECT o.id, o.host_id AS "hostId", o.title, o.description,
            o.started_at AS "startedAt", o.duration_min AS "durationMin",
            ARRAY(SELECT sp.talent_id FROM stream_participants sp
                   WHERE sp.stream_id = o.id ORDER BY sp.talent_id) AS "participantIds"
       FROM streams o
      WHERE (o.host_id = ANY($1::text[])
             OR (o.host_id = ANY($4::text[])
                 AND EXISTS (SELECT 1 FROM stream_participants sp
                              WHERE sp.stream_id = o.id
                                AND sp.talent_id = ANY($1::text[])
                                AND sp.talent_id = ANY($4::text[]))))
        AND o.started_at BETWEEN $2::timestamptz AND $3::timestamptz
      ORDER BY o.started_at, o.id`,
    [
      [...mates].sort(),
      day(first - OWN_VIDEO_DAYS * DAY_MS),
      day(last + OWN_VIDEO_DAYS * DAY_MS),
      [...SHARED_CHANNEL.owners],
    ],
  );
  return rows.map((row) => ({ ...row, startedAt: new Date(row.startedAt).toISOString() }));
}

/**
 * The selected videos, the roster and the mates' own videos, from a transaction that
 * Postgres itself keeps read-only. It ends before any API call, so it holds nothing open meanwhile.
 */
export async function readSelection(
  client: DbClient,
  { talentId, from, to, listed }: Selection,
): Promise<{
  streams: SavedStream[];
  roster: RosterTalent[];
  /** Empty for the owner's list, which doesn't use the rules. */
  ownVideos: OwnVideo[];
  tables: string;
}> {
  await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
  try {
    const roster = await readRoster(client);
    if (!roster.some(({ id }) => id === talentId)) {
      throw new Error(`There is no talent "${talentId}" in the database.`);
    }
    const { rows } = await client.query(
      `SELECT s.id, s.title, s.description, s.host_id AS "hostId", s.kind,
              s.started_at AS "startedAt", s.duration_min AS "durationMin",
              ARRAY(SELECT sp.talent_id FROM stream_participants sp
                     WHERE sp.stream_id = s.id ORDER BY sp.talent_id) AS "participantIds"
         FROM streams s
        WHERE s.id = ANY($4::text[])
           OR (s.host_id <> $1
               AND s.host_id <> ALL($2::text[])
               AND s.started_at >= $3::timestamptz
               AND ($5::timestamptz IS NULL OR s.started_at < $5::timestamptz)
               AND EXISTS (SELECT 1 FROM stream_participants sp
                            WHERE sp.stream_id = s.id AND sp.talent_id = $1))
        ORDER BY s.started_at DESC, s.id`,
      [
        talentId,
        listed ? [] : [...SHARED_CHANNEL.owners],
        `${from}T00:00:00+09:00`,
        listed ?? [],
        // The day after it, not included. Japan has no summer time.
        to === undefined ? null : new Date(startOfDay(to) + DAY_MS).toISOString(),
      ],
    );
    const streams: SavedStream[] = rows.map((row) => ({
      ...row,
      startedAt: new Date(row.startedAt).toISOString(),
    }));
    return {
      tables: await readTables(client),
      roster,
      streams,
      ownVideos: listed ? [] : await readOwnVideos(client, streams, roster),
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
  ownVideos: readonly OwnVideo[],
): Estimate {
  const withMates = streams.filter((stream) => matesOn(stream, roster).length > 0);
  const entries = entriesOf(withMates, roster, ownVideos);
  const open = new Set(entries.filter((entry) => entry.open).map(({ stream }) => stream.id));
  return {
    videos: streams.length,
    withMates: withMates.length,
    people: entries.length,
    youtubeUnits: Math.ceil(withMates.length / IDS_PER_CALL),
    geminiRequests: open.size * GEMINI_RUNS,
  };
}

// ---- The preview --------------------------------------------------------------------

export interface PreviewInput {
  streams: readonly SavedStream[];
  roster: readonly RosterTalent[];
  /** The mates' own videos: see `readSelection`. */
  ownVideos: readonly OwnVideo[];
  /** One `videos.list` call. Throws when it fails. */
  fetchBatch: (ids: string[]) => Promise<VideoDetails[]>;
  /** One answer from Gemini that read the description, or an error. */
  ask: (video: VideoDetails, hostId: string) => Promise<string[]>;
  log?: (line: string) => void;
}

export interface PreviewResult {
  decisions: Decision[];
  /** By video, what YouTube's description links to now: see `linkedVideoIds`. */
  links: Map<string, string[]>;
  /** Why it stopped early, or `null` when everything was checked. */
  stopped: string | null;
}

/** What failed, without the message: it can have the response body in it. */
const kindOf = (error: unknown): string =>
  error instanceof HttpError ? `HTTP ${error.status}` : 'no answer';

/**
 * Decide about every person, cheapest checks first: the title, their own videos from that
 * time, then the description, and Gemini only for those still open. A spent limit or quota
 * ends it; the people not reached are `stopped`, and the result can't be applied.
 */
export async function preview(input: PreviewInput): Promise<PreviewResult> {
  const { roster, ownVideos, fetchBatch, ask, log = () => undefined } = input;
  const streams = input.streams.filter((stream) => matesOn(stream, roster).length > 0);
  const found = new Map<string, VideoDetails>();
  const failed = new Set<string>();
  let stopped: string | null = null;

  for (let i = 0; i < streams.length && !stopped; i += IDS_PER_CALL) {
    const ids = streams.slice(i, i + IDS_PER_CALL).map(({ id }) => id);
    try {
      for (const video of await fetchBatch(ids)) found.set(video.id, video);
    } catch (error) {
      if (error instanceof YouTubeCallBudgetExceededError) stopped = error.message;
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
    // Another channel's description says nothing about what this host repeats.
    if (!video || !isUploadedBy(hostId, video, roster)) continue;
    const { description } = video;
    byHost.set(hostId, [...(byHost.get(hostId) ?? []), { id, description, startedAt }]);
  }

  const decisions: Decision[] = [];
  let failures = 0;
  for (const [index, stream] of streams.entries()) {
    const decide = (mate: RosterTalent, reason: Reason, note = '', detail?: string) => {
      const { id: streamId, title, startedAt, hostId } = stream;
      const about = { streamId, title, startedAt, hostId, talentId: mate.id };
      decisions.push({ ...about, reason, note, ...(detail && { detail }) });
    };
    const mates = matesOn(stream, roster);
    const video = found.get(stream.id);
    const early = stopped ? 'stopped' : videoProblem(stream, video, failed, roster);
    if (early || !video) {
      for (const mate of mates) decide(mate, early ?? 'video-missing');
      continue;
    }

    const different = timesDiffer(stream, video);
    if (different !== null) {
      for (const mate of mates) decide(mate, 'times-differ', '', different);
      continue;
    }

    const overlaps = overlapSigns(
      {
        ...asHostVideo(stream),
        titles: [video.title, stream.title],
        descriptions: [video.description, stream.description],
      },
      mates,
      roster,
      ownVideos,
    );
    const open: Array<{ mate: RosterTalent; note: string }> = [];
    for (const mate of mates) {
      const others = byHost.get(stream.hostId) ?? [];
      const { reason, note, detail } = signOf(
        stream,
        video,
        mate,
        roster,
        others,
        overlaps.get(mate.id) ?? null,
      );
      if (reason) decide(mate, reason, note, detail);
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
        if (!isSoundAnswer(answer, stream.hostId, roster)) problem = 'gemini-bad-answer';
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
            stopped = `Gemini failed ${failures} times in a row (${kindOf(error)}).`;
          }
        }
      }
    }
    for (const { mate, note } of asking) decide(mate, problem ?? 'removed', problem ? '' : note);
    if ((index + 1) % 25 === 0) log(`${index + 1} of ${streams.length} video(s) checked.`);
  }
  const links = new Map([...found].map(([id, v]) => [id, linkedVideoIds(v.description)]));
  return { decisions, links, stopped };
}

function limitReached(error: unknown): string | null {
  if (error instanceof GeminiCallBudgetExceededError) return error.message;
  if (!isQuotaExhausted(error)) return null;
  return `Stopped by Gemini: ${describeHardCap(hardCapReasonOf(error) ?? 'unknown')}`;
}

const isUploadedBy = (
  hostId: string,
  video: VideoDetails,
  roster: readonly RosterTalent[],
): boolean => video.channelId === roster.find(({ id }) => id === hostId)?.channelId;

/** Why nothing can be said about anyone on this video, or `null`. */
function videoProblem(
  stream: SavedStream,
  video: VideoDetails | undefined,
  failed: ReadonlySet<string>,
  roster: readonly RosterTalent[],
): Reason | null {
  if (!video) return failed.has(stream.id) ? 'youtube-failed' : 'video-missing';
  if (!isUploadedBy(stream.hostId, video, roster)) return 'other-channel';
  return video.durationMin > 0 ? null : 'not-finished';
}

/**
 * How far the saved start and length may be from what YouTube says now. Lengths are saved in
 * whole minutes, so two readings of one video can be a minute apart, and YouTube cuts a
 * little off some archives. Next to the hour that `timingOf` allows, this is nothing.
 */
export const TIME_TOLERANCE_MIN = 5;

/**
 * What is different, or `null`. Then nobody knows when the video really ran, so nobody can
 * tell what else ran at that time, neither now nor when `--apply` looks again.
 */
export function timesDiffer(
  saved: Pick<SavedStream, 'startedAt' | 'durationMin'>,
  now: Pick<VideoDetails, 'startedAt' | 'durationMin'>,
): string | null {
  const start = Math.abs(Date.parse(saved.startedAt) - Date.parse(now.startedAt)) / 60_000;
  if (Number.isNaN(start)) return '開始時刻がどちらかにない';
  if (start > TIME_TOLERANCE_MIN) return '開始時刻が違う';
  if (!saved.durationMin || !now.durationMin) return '長さがどちらかにない';
  return Math.abs(saved.durationMin - now.durationMin) > TIME_TOLERANCE_MIN ? '長さが違う' : null;
}

/**
 * The checks before Gemini, on what YouTube has now and on what we saved at ingestion: the
 * uploader may have edited either, and one sign that they took part is enough.
 */
function signOf(
  stream: SavedStream,
  video: VideoDetails,
  mate: RosterTalent,
  roster: readonly RosterTalent[],
  others: readonly ComparedVideo[],
  overlap: OverlapSign | null,
): DescriptionSign {
  if (!hasNicknames(mate.id)) return { reason: 'no-nicknames', note: '' };
  // The rule for after a graduation needs both dates to be after it, so take the earlier.
  const startedAt =
    Date.parse(video.startedAt) < Date.parse(stream.startedAt) ? video.startedAt : stream.startedAt;
  let ignored: string | undefined;
  for (const title of new Set([video.title, stream.title])) {
    const sign = titleSign({ ...stream, startedAt, title }, mate, roster);
    if (sign.reason) return { reason: sign.reason, note: '', detail: sign.detail };
    ignored ??= sign.ignored;
  }
  if (overlap?.reason) {
    return { reason: overlap.reason, note: overlapNote(overlap), detail: overlap.detail };
  }
  const check = (description: string): DescriptionSign => {
    const sign = descriptionSign({ ...stream, description }, mate, stream.hostId, roster, others);
    if (sign.reason || ignored === undefined) return sign;
    // The owner must see where the rule for one person decided.
    return { ...sign, note: `${sign.note}。題名の「${ignored}」は、卒業後の動画なので数えない` };
  };
  const now = withOverlap(check(video.description), overlap);
  if (now.reason) return now;
  // The prompt cuts the description there, so an answer says nothing about the rest.
  if (video.description.length > MAX_DESCRIPTION_CHARS) {
    return { reason: 'description-too-long', note: `${video.description.length}文字` };
  }
  if (!stream.description || stream.description === video.description) return now;
  const saved = check(stream.description);
  return saved.reason ? saved : now;
}

/** The owner must see it when they were live with something else, but it decides nothing. */
const withOverlap = (sign: DescriptionSign, overlap: OverlapSign | null): DescriptionSign =>
  sign.reason || !overlap ? sign : { ...sign, note: `${sign.note}。${overlapNote(overlap)}` };

/** The lines about a run's cost, for the screen and the owner's list. */
export const usageLines = (youtube: YouTubeCallBudget, gemini: GeminiCallBudget): string[] => [
  `使った量: YouTube ${youtube.used}単位（上限 ${youtube.limit}）、Gemini ${gemini.used}回（上限 ${gemini.limit}）`,
];

// ---- Writing ------------------------------------------------------------------------

type Row = Pick<SavedStream, 'id' | 'title' | 'description' | 'startedAt' | 'durationMin'> &
  Credits;

/** Read the videos, with the transaction that last wrote each `streams` row. */
async function readRows(client: DbClient, ids: string[]): Promise<Array<Row & { xmin: string }>> {
  const { rows } = await client.query(
    `SELECT s.id, s.title, s.description, s.started_at AS "startedAt", s.host_id AS "hostId",
            s.duration_min AS "durationMin", s.kind, s.xmin::text AS xmin,
            ARRAY(SELECT sp.talent_id FROM stream_participants sp
                   WHERE sp.stream_id = s.id ORDER BY sp.talent_id) AS "participantIds"
       FROM streams s
      WHERE s.id = ANY($1::text[])
      ORDER BY s.started_at DESC, s.id`,
    [ids],
  );
  return rows.map((row) => ({ ...row, startedAt: new Date(row.startedAt).toISOString() }));
}

/**
 * Keep everyone else from changing these videos and who is on them, until the end. The
 * full FOR UPDATE matters: with a weaker lock on the video, another job could still add a
 * participant to it. Locks must be taken before the read, in their own statements: one
 * that also read would see the rows as they were before it waited.
 */
async function lock(client: DbClient, ids: string[]): Promise<void> {
  await client.query('SELECT id FROM streams WHERE id = ANY($1::text[]) ORDER BY id FOR UPDATE', [
    ids,
  ]);
  await client.query(
    `SELECT 1 FROM stream_participants WHERE stream_id = ANY($1::text[])
      ORDER BY stream_id, talent_id FOR UPDATE`,
    [ids],
  );
}

const idsOf = (repairs: readonly MateRepair[]): string[] => repairs.map((r) => r.streamId);

async function checkTables(client: DbClient, tables: string): Promise<void> {
  if ((await readTables(client)) !== tables) throw new Error('This file is for other tables.');
}

/** The number of this transaction, which every row it writes will carry. */
async function transactionOf(client: DbClient): Promise<string> {
  const { rows } = await client.query('SELECT pg_current_xact_id()::text AS id');
  return rows[0].id;
}

/** `xmin` only has the low 32 bits of a transaction's number. */
const wroteLast = (transaction: string, xmin: string): boolean =>
  BigInt.asUintN(32, BigInt(transaction)) === BigInt(xmin);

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

/** Look once more before the commit: every video must be exactly as planned. */
async function checkWritten(client: DbClient, repairs: readonly MateRepair[]): Promise<void> {
  const { done } = compareWithNow(repairs, await readRows(client, idsOf(repairs)));
  if (done.length !== repairs.length) {
    throw new Error('The result is not what was planned, so everything was rolled back.');
  }
}

/** Called before the first write, to save the file that leads back. */
type SaveFirst = (repairs: MateRepair[], transaction: string) => void;

/**
 * The videos on which someone's own videos now speak against a removal. The preview looked
 * at the same, but one of theirs can have been saved or changed since, and that isn't in
 * the plan. Whoever can't be checked counts too. `rows` are the videos as they
 * were before the removal.
 */
async function refuseProtected(
  client: DbClient,
  repairs: readonly MateRepair[],
  rows: readonly Row[],
): Promise<void> {
  const roster = await readRoster(client);
  const ownVideos = await readOwnVideos(client, rows, roster);
  const byId = new Map(rows.map((row) => [row.id, row]));
  const kept = repairs
    .filter(({ streamId, removed, linkedVideoIds: linked = [] }) => {
      const row = byId.get(streamId);
      if (!row) return true;
      const video = asHostVideo(row);
      // What only YouTube's description linked to counts as at the preview (#663).
      const descriptions = [...video.descriptions, ...linked];
      const mates = matesOn(row, roster);
      const signs = overlapSigns({ ...video, descriptions }, mates, roster, ownVideos);
      return removed.some((id) => !signs.has(id) || Boolean(signs.get(id)?.reason));
    })
    .map(({ streamId }) => streamId);
  if (kept.length === 0) return;
  throw new Error(
    `On ${kept.length} video(s) someone's own video now shows that they may have taken part, ` +
      `so nothing was written: ${listOf(kept)}. Do another preview and have it reviewed.`,
  );
}

const listOf = (ids: readonly string[]): string =>
  `${ids.slice(0, 20).join(', ')}${ids.length > 20 ? ', …' : ''}`;

/**
 * Write approved changes in ONE transaction. It writes nothing at all if any of the
 * videos changed since the preview, or if they were already written. With `checkOverlap`,
 * nor if anyone's own video now speaks for them. Only a plan from the owner's list goes
 * without: that person chose the videos by hand, and the rules were never used.
 */
export async function applyPlan(
  client: DbClient,
  repairs: MateRepair[],
  tables: string,
  saveFirst: SaveFirst,
  { checkOverlap }: { checkOverlap: boolean },
): Promise<MateRepair[]> {
  if (repairs.length === 0) return [];
  await begin(client, true);
  try {
    await checkTables(client, tables);
    await lock(client, idsOf(repairs));
    const rows = await readRows(client, idsOf(repairs));
    const { changed, done } = compareWithNow(repairs, rows);
    if (done.length === repairs.length) {
      await client.query('ROLLBACK');
      return [];
    }
    const different = [...changed, ...done];
    if (different.length > 0) {
      throw new Error(
        `${different.length} video(s) changed since the preview, so nothing was written: ` +
          `${listOf(different)}. Do another preview and have it reviewed.`,
      );
    }
    if (checkOverlap) await refuseProtected(client, repairs, rows);
    saveFirst(repairs, await transactionOf(client));
    await write(client, repairs);
    await checkWritten(client, repairs);
    // Their own videos aren't locked, so another job may have saved one since. Only what is
    // saved between this and the commit is missed.
    if (checkOverlap) await refuseProtected(client, repairs, rows);
    await client.query('COMMIT');
    return repairs;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  }
}

/**
 * Put back what a run removed, only on videos that nobody wrote since. The run updated
 * every one of its `streams` rows, so each must still carry its transaction. That is never
 * so if the run wasn't committed, or if anything has updated the row later.
 */
export async function revertRun(
  client: DbClient,
  applied: { repairs: readonly MateRepair[]; transaction: string; tables: string },
  writes: boolean,
  saveFirst: SaveFirst,
): Promise<{ reverts: MateRepair[]; skipped: string[] }> {
  const ids = idsOf(applied.repairs);
  await begin(client, writes);
  try {
    await checkTables(client, applied.tables);
    if (writes) await lock(client, ids);
    const now = await readRows(client, ids);
    const untouched = now.filter(({ xmin }) => wroteLast(applied.transaction, xmin));
    const { reverts, skipped } = planRevert(applied.repairs, untouched);
    const saved = new Map(applied.repairs.map((r) => [r.streamId, r]));
    const plan = {
      skipped,
      reverts: reverts.map((r) => ({
        ...r,
        descriptionHash: saved.get(r.streamId)?.descriptionHash ?? '',
        startedAt: saved.get(r.streamId)?.startedAt,
        durationMin: saved.get(r.streamId)?.durationMin,
      })),
    };
    if (!writes || plan.reverts.length === 0) {
      await client.query('ROLLBACK');
      return plan;
    }
    saveFirst(plan.reverts, await transactionOf(client));
    await write(client, plan.reverts);
    await checkWritten(client, plan.reverts);
    await client.query('COMMIT');
    return plan;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  }
}
