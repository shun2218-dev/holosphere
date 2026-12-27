import { drizzle } from 'drizzle-orm/pg-proxy';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ANSWER_CHECK_VIDEO } from '@/ingestion/answer-check';
import type { ExtractInput } from '@/ingestion/extract';
import { QUARANTINE_AFTER_ATTEMPTS, UnusableAnswerError } from '@/ingestion/quarantine';
import { HttpError } from '@/ingestion/retry';
import type { VideoDetails } from '@/ingestion/youtube';

// YouTube, Gemini and the stream write are mocked at their module boundaries. The
// database is real Drizzle over a fake connection, so no test calls an API or a DB.
const h = vi.hoisted(() => ({
  resolveChannel: vi.fn(),
  listIds: vi.fn(),
  fetchDetails: vi.fn(),
  extract: vi.fn(),
  upsert: vi.fn(),
}));

vi.mock('@/ingestion/youtube', () => ({
  resolveChannel: h.resolveChannel,
  listPlaylistVideoIds: h.listIds,
  fetchVideoDetails: h.fetchDetails,
}));
vi.mock('@/ingestion/extract', () => ({ extractStreamMetadata: h.extract }));
vi.mock('@/db/ingest-core', () => ({ upsertStreamTx: h.upsert }));

import {
  type BackfillContext,
  type CliOptions,
  type Counts,
  type Db,
  type Limits,
  newCounts,
  processChannel,
  readLimits,
  runFailures,
  summaryLine,
  sweep,
} from './_seed-historical';

const CHANNEL = 'UCdn5BQ06XqgXoAxIhbqw5Rg';

/** What the fake database holds, and the statements it was sent. */
const state = {
  savedIds: new Set<string>(),
  /** Recorded failures by video id, as in `ingestion_failures`. */
  markers: new Map<string, number>(),
  /** The values of each marker write. */
  markerWrites: [] as unknown[][],
  markerDeletes: [] as string[],
  /** Make the next marker writes fail with this error. */
  insertError: null as Error | null,
  /** While set, marker writes wait for this before they answer. */
  insertWait: null as Promise<void> | null,
  /** How many marker writes have started. */
  insertsStarted: 0,
  /** Make the marker reads fail with this error. */
  readError: null as Error | null,
  unexpected: [] as string[],
};

const MARKER_WRITE =
  'insert into "ingestion_failures" ' +
  '("video_id", "channel_id", "reason", "attempts", "first_seen", "last_seen") ' +
  'values ($1, $2, $3, default, default, default) ' +
  'on conflict ("video_id") do update set ' +
  '"reason" = $4, "attempts" = "ingestion_failures"."attempts" + 1, "last_seen" = now()';

/** Answers the statements `processChannel` sends. Anything else is recorded. */
async function runQuery(sql: string, params: unknown[]): Promise<{ rows: unknown[][] }> {
  if (sql.startsWith('select "id" from "streams" where "streams"."id" in (')) {
    return { rows: params.filter((id) => state.savedIds.has(String(id))).map((id) => [id]) };
  }
  if (
    sql.startsWith(
      'select "video_id", "attempts" from "ingestion_failures" ' +
        'where "ingestion_failures"."video_id" in (',
    )
  ) {
    if (state.readError) throw state.readError;
    return {
      rows: params
        .filter((id) => state.markers.has(String(id)))
        .map((id) => [id, state.markers.get(String(id))]),
    };
  }
  if (sql === MARKER_WRITE) {
    state.insertsStarted += 1;
    if (state.insertWait) await state.insertWait;
    if (state.insertError) throw state.insertError;
    state.markerWrites.push(params);
    const id = String(params[0]);
    state.markers.set(id, (state.markers.get(id) ?? 0) + 1);
    return { rows: [] };
  }
  if (sql === 'delete from "ingestion_failures" where "ingestion_failures"."video_id" = $1') {
    state.markerDeletes.push(String(params[0]));
    state.markers.delete(String(params[0]));
    return { rows: [] };
  }
  state.unexpected.push(sql);
  return { rows: [] };
}

function makeDb(): Db {
  const db = drizzle(runQuery) as unknown as Db;
  // The proxy driver has no transactions; the stream write itself is mocked.
  db.transaction = (async (fn: (tx: unknown) => Promise<unknown>) => fn(db)) as Db['transaction'];
  return db;
}

const makeVideo = (id: string): VideoDetails => ({
  id,
  title: `Stream ${id}`,
  description: 'desc',
  channelId: CHANNEL,
  channelTitle: 'Shiranui Flare Ch.',
  startedAt: '2026-06-10T11:00:00Z',
  durationMin: 95,
});

function makeContext(options: Partial<CliOptions> = {}): BackfillContext {
  const roster = new Map([['flare', 'Shiranui Flare']]);
  return {
    db: makeDb(),
    roster,
    rosterIds: new Set(roster.keys()),
    channelHosts: new Map([[CHANNEL, 'flare']]),
    youtubeApiKey: 'yt-key',
    geminiApiKey: 'gm-key',
    limit: undefined,
    options: {
      all: true,
      model: 'test-model',
      delayMs: 0,
      dryRun: false,
      force: false,
      concurrency: 1,
      ...options,
    },
    counts: newCounts(),
    abortReason: null,
  };
}

const LIMITS: Limits = readLimits({});

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
  state.savedIds = new Set();
  state.markers = new Map();
  state.markerWrites = [];
  state.markerDeletes = [];
  state.insertError = null;
  state.insertWait = null;
  state.insertsStarted = 0;
  state.readError = null;
  state.unexpected = [];

  h.resolveChannel.mockResolvedValue({
    uploadsPlaylistId: 'UU-flare',
    channelTitle: 'Shiranui Flare Ch.',
  });
  h.listIds.mockResolvedValue(['vid-1', 'vid-2', 'vid-3']);
  h.fetchDetails.mockImplementation(async (ids: string[]) => ({
    videos: ids.map(makeVideo),
    failedCount: 0,
  }));
  h.extract.mockResolvedValue({ participantIds: ['flare'], tags: ['game'] });
  h.upsert.mockResolvedValue(undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
  expect(state.unexpected).toEqual([]);
});

const savedIds = () => h.upsert.mock.calls.map(([, stream]) => stream.id);

describe('processChannel — videos from other channels (#583)', () => {
  it("saves another talent's video as theirs, and skips one from outside the roster", async () => {
    h.fetchDetails.mockResolvedValue({
      videos: [
        makeVideo('vid-1'),
        { ...makeVideo('vid-2'), channelId: 'UC-noel' },
        { ...makeVideo('vid-3'), channelId: 'UC-outside' },
      ],
      failedCount: 0,
    });
    const ctx = makeContext();
    ctx.roster.set('noel', 'Shirogane Noel');
    ctx.rosterIds.add('noel');
    ctx.channelHosts = new Map([...ctx.channelHosts, ['UC-noel', 'noel']]);
    await processChannel(CHANNEL, 'flare', ctx);

    expect(h.upsert.mock.calls.map(([, stream]) => [stream.id, stream.hostId])).toEqual([
      ['vid-1', 'flare'],
      ['vid-2', 'noel'],
    ]);
    expect(ctx.counts).toMatchObject({ fetched: 3, upserted: 2, skippedOtherChannel: 1 });
    expect(summaryLine(ctx.counts, ctx.abortReason)).toContain('skippedOtherChannel=1');
    expect(runFailures(ctx.counts, LIMITS, ctx.abortReason)).toEqual([]);
  });

  it('still saves a channel outside the roster as the talent given with --host', async () => {
    const channelId = `UC${'x'.repeat(22)}`;
    h.fetchDetails.mockResolvedValue({
      videos: [{ ...makeVideo('vid-1'), channelId }],
      failedCount: 0,
    });
    const ctx = makeContext();
    await processChannel(channelId, 'flare', ctx);

    expect(h.upsert.mock.calls.map(([, stream]) => stream.hostId)).toEqual(['flare']);
  });
});

describe('processChannel — videos.list failures (#324)', () => {
  it('counts nothing as failed when every batch succeeds, and the run passes', async () => {
    const ctx = makeContext();
    await processChannel(CHANNEL, 'flare', ctx);

    expect(ctx.counts).toMatchObject({ fetched: 3, upserted: 3, youtubeFailed: 0 });
    expect(runFailures(ctx.counts, LIMITS, ctx.abortReason)).toEqual([]);
  });

  it('fails the run when every batch failed', async () => {
    h.fetchDetails.mockResolvedValue({ videos: [], failedCount: 3 });
    const ctx = makeContext();
    await processChannel(CHANNEL, 'flare', ctx);

    expect(ctx.counts).toMatchObject({ fetched: 0, upserted: 0, youtubeFailed: 3 });
    expect(h.extract).not.toHaveBeenCalled();
    expect(runFailures(ctx.counts, LIMITS, ctx.abortReason)).toEqual([
      expect.stringContaining('youtubeFailed=3 breached the threshold (1)'),
    ]);
  });

  it('saves the videos it got when only some batches failed, and still fails the run', async () => {
    h.fetchDetails.mockResolvedValue({ videos: [makeVideo('vid-1')], failedCount: 2 });
    const ctx = makeContext();
    await processChannel(CHANNEL, 'flare', ctx);

    expect(savedIds()).toEqual(['vid-1']);
    expect(ctx.counts).toMatchObject({ fetched: 1, upserted: 1, youtubeFailed: 2 });
    expect(runFailures(ctx.counts, LIMITS, ctx.abortReason)).toEqual([
      expect.stringContaining('youtubeFailed=2 breached the threshold (1)'),
    ]);
  });

  it("doesn't count videos missing from a successful response", async () => {
    // Deleted or private videos are just left out of `items`.
    h.fetchDetails.mockResolvedValue({ videos: [makeVideo('vid-1')], failedCount: 0 });
    const ctx = makeContext();
    await processChannel(CHANNEL, 'flare', ctx);

    expect(ctx.counts).toMatchObject({ fetched: 1, upserted: 1, youtubeFailed: 0 });
    expect(runFailures(ctx.counts, LIMITS, ctx.abortReason)).toEqual([]);
  });

  it('only asks YouTube for videos that are not saved yet, in one call', async () => {
    state.savedIds = new Set(['vid-2']);
    const ctx = makeContext();
    await processChannel(CHANNEL, 'flare', ctx);

    expect(h.fetchDetails).toHaveBeenCalledTimes(1);
    expect(h.fetchDetails).toHaveBeenCalledWith(['vid-1', 'vid-3'], 'yt-key');
    expect(ctx.counts.skippedExisting).toBe(1);
  });

  it('adds up the failures of every channel', async () => {
    h.fetchDetails
      .mockResolvedValueOnce({ videos: [], failedCount: 3 })
      .mockResolvedValueOnce({ videos: [makeVideo('vid-1')], failedCount: 2 });
    const ctx = makeContext();
    await sweep(
      [
        { channel: CHANNEL, host: 'flare' },
        { channel: CHANNEL, host: 'flare' },
      ],
      ctx,
    );

    expect(ctx.counts.youtubeFailed).toBe(5);
    expect(summaryLine(ctx.counts, ctx.abortReason)).toContain('youtubeFailed=5');
  });
});

describe('sweep — channels that fail (#324)', () => {
  it('counts a failed channel, goes on with the next one, and fails the run', async () => {
    h.resolveChannel.mockRejectedValueOnce(new Error('channels.list failed'));
    const ctx = makeContext();
    await sweep(
      [
        { channel: 'UCbroken', host: 'flare' },
        { channel: CHANNEL, host: 'flare' },
      ],
      ctx,
    );

    expect(ctx.counts).toMatchObject({ channelsFailed: 1, upserted: 3 });
    expect(runFailures(ctx.counts, LIMITS, ctx.abortReason)).toEqual([
      expect.stringContaining('1 channel(s) failed'),
    ]);
  });
});

describe('readLimits', () => {
  it('uses the same default as the incremental ingest', () => {
    expect(readLimits({})).toEqual({
      youtubeFailed: 1,
      geminiFailed: 10,
      quotaExhausted: 1,
      dbFailed: 1,
    });
  });

  it('reads MAX_YOUTUBE_FAILED', () => {
    expect(readLimits({ MAX_YOUTUBE_FAILED: '5' }).youtubeFailed).toBe(5);
    const counts = { ...newCounts(), youtubeFailed: 4 };
    expect(runFailures(counts, readLimits({ MAX_YOUTUBE_FAILED: '5' }), null)).toEqual([]);
  });

  it.each(['-1', '1.5', 'one', '01', ' 1'])('rejects %j', (value) => {
    expect(() => readLimits({ MAX_YOUTUBE_FAILED: value })).toThrow(
      'MAX_YOUTUBE_FAILED must be a whole number',
    );
  });
});

/** What the answer check gets from Gemini: a usable answer, or this error. */
let checkError: Error | null = null;
/** While set, the answer check waits for this before it answers. */
let checkWait: Promise<void> | null = null;

/** Gemini's answer for each real video, by id. Others get a usable answer. */
function answerWith(byId: Record<string, Error>): void {
  h.extract.mockImplementation(async (input: ExtractInput & { id?: string }) => {
    if (input === ANSWER_CHECK_VIDEO) {
      if (checkWait) await checkWait;
      if (checkError) throw checkError;
    } else if (input.id && byId[input.id]) {
      throw byId[input.id];
    }
    return { participantIds: ['flare'], tags: ['game'] };
  });
}

/** The real videos sent to Gemini, and `check` for each answer check, in order. */
const geminiCalls = () =>
  h.extract.mock.calls.map(([input]) =>
    input === ANSWER_CHECK_VIDEO ? 'check' : (input as VideoDetails).id,
  );

describe('processChannel — quarantine and the answer check (#376)', () => {
  beforeEach(() => {
    checkError = null;
    checkWait = null;
    answerWith({});
  });

  it('skips quarantined videos without asking YouTube or Gemini for them', async () => {
    state.markers.set('vid-2', QUARANTINE_AFTER_ATTEMPTS);
    const ctx = makeContext();
    await processChannel(CHANNEL, 'flare', ctx);

    expect(h.fetchDetails).toHaveBeenCalledWith(['vid-1', 'vid-3'], 'yt-key');
    expect(ctx.counts).toMatchObject({ skippedQuarantined: 1, upserted: 2 });
    expect(summaryLine(ctx.counts, ctx.abortReason)).toContain('skippedQuarantined=1');
    expect(runFailures(ctx.counts, LIMITS, ctx.abortReason)).toEqual([]);
  });

  it('checks the answers once before retrying marked videos, which go last, and clears their markers', async () => {
    state.markers.set('vid-1', 2);
    state.markers.set('vid-2', QUARANTINE_AFTER_ATTEMPTS - 1);
    const ctx = makeContext();
    await processChannel(CHANNEL, 'flare', ctx);

    expect(geminiCalls()).toEqual(['vid-3', 'check', 'vid-1', 'vid-2']);
    expect(savedIds()).toEqual(['vid-3', 'vid-1', 'vid-2']);
    expect(state.markerDeletes).toEqual(['vid-1', 'vid-2']);
    expect(runFailures(ctx.counts, LIMITS, ctx.abortReason)).toEqual([]);
  });

  it("doesn't check anything when no video has a marker and none fails", async () => {
    const ctx = makeContext();
    await processChannel(CHANNEL, 'flare', ctx);

    expect(geminiCalls()).toEqual(['vid-1', 'vid-2', 'vid-3']);
    expect(state.markerWrites).toEqual([]);
    expect(state.markerDeletes).toEqual([]);
  });

  it("doesn't retry a marked video when the check fails, stops the sweep and fails the run", async () => {
    state.markers.set('vid-1', 1);
    checkError = new Error('Gemini returned an unusable answer');
    const ctx = makeContext();
    await sweep(
      [
        { channel: CHANNEL, host: 'flare' },
        { channel: 'UCnext', host: 'flare' },
      ],
      ctx,
    );

    // vid-2 and vid-3 have no marker, so they go first.
    expect(geminiCalls()).toEqual(['vid-2', 'vid-3', 'check']);
    expect(h.resolveChannel).toHaveBeenCalledTimes(1);
    expect(state.markers.get('vid-1')).toBe(1);
    expect(ctx.counts).toMatchObject({ answerChecksFailed: 1, geminiFailed: 0, upserted: 2 });
    expect(ctx.abortReason).toContain('answer check failed');
    expect(summaryLine(ctx.counts, ctx.abortReason)).toMatch(/^ABORTED — the Gemini answer check/);
    expect(runFailures(ctx.counts, LIMITS, ctx.abortReason)).toEqual([
      expect.stringContaining('the sweep stopped early'),
      expect.stringContaining('1 Gemini answer check(s) failed'),
    ]);
  });

  it('records an unusable answer, checks the answers, and goes on when the check passes', async () => {
    answerWith({ 'vid-1': new UnusableAnswerError('Gemini returned JSON of the wrong shape') });
    const ctx = makeContext();
    await processChannel(CHANNEL, 'flare', ctx);

    expect(geminiCalls()).toEqual(['vid-1', 'check', 'vid-2', 'vid-3']);
    expect(state.markerWrites).toEqual([
      [
        'vid-1',
        CHANNEL,
        'Gemini returned JSON of the wrong shape',
        'Gemini returned JSON of the wrong shape',
      ],
    ]);
    expect(state.markers.get('vid-1')).toBe(1);
    expect(ctx.counts).toMatchObject({ geminiFailed: 1, upserted: 2, answerChecksFailed: 0 });
    expect(runFailures(ctx.counts, LIMITS, ctx.abortReason)).toEqual([]);
  });

  it('records the channel id, not the @handle given on the command line', async () => {
    h.resolveChannel.mockResolvedValue({
      uploadsPlaylistId: `UU${CHANNEL.slice(2)}`,
      channelTitle: 'Shiranui Flare Ch.',
    });
    answerWith({ 'vid-1': new UnusableAnswerError('Gemini returned an incomplete answer') });
    const ctx = makeContext();
    await processChannel('@ShiranuiFlare', 'flare', ctx);

    expect(state.markerWrites.map((params) => params[1])).toEqual([CHANNEL]);
  });

  it('counts a blocked answer (422) toward quarantine and removes NUL from its reason', async () => {
    state.markers.set('vid-1', 1);
    answerWith({ 'vid-1': new HttpError(422, 'Gemini blocked\0 the prompt') });
    const ctx = makeContext();
    await processChannel(CHANNEL, 'flare', ctx);

    expect(state.markers.get('vid-1')).toBe(2);
    expect(state.markerWrites[0][2]).toBe('Gemini blocked the prompt');
    // The check before the retry is reused after the failure.
    expect(geminiCalls()).toEqual(['vid-2', 'vid-3', 'check', 'vid-1']);
  });

  it('stops the sweep when the check after an unusable answer fails', async () => {
    answerWith({ 'vid-1': new UnusableAnswerError('Gemini returned an incomplete answer') });
    checkError = new Error('Gemini returned an incomplete answer');
    const ctx = makeContext();
    await processChannel(CHANNEL, 'flare', ctx);

    expect(geminiCalls()).toEqual(['vid-1', 'check']);
    expect(state.markers.get('vid-1')).toBe(1);
    expect(ctx.counts).toMatchObject({ geminiFailed: 1, answerChecksFailed: 1, upserted: 0 });
    expect(runFailures(ctx.counts, LIMITS, ctx.abortReason)).toEqual([
      expect.stringContaining('the sweep stopped early'),
      expect.stringContaining('1 Gemini answer check(s) failed'),
    ]);
  });

  it('stops the sweep without a check when the marker cannot be saved', async () => {
    answerWith({ 'vid-1': new UnusableAnswerError('Gemini returned an incomplete answer') });
    state.insertError = new Error('connection reset');
    const ctx = makeContext();
    await processChannel(CHANNEL, 'flare', ctx);

    expect(geminiCalls()).toEqual(['vid-1']);
    expect(ctx.counts).toMatchObject({ dbFailed: 1, answerChecksFailed: 0 });
    expect(ctx.abortReason).toContain('could not save the failure marker for vid-1');
    expect(runFailures(ctx.counts, LIMITS, ctx.abortReason)).toEqual([
      expect.stringContaining('the sweep stopped early'),
      expect.stringContaining('dbFailed=1 breached the threshold (1)'),
    ]);
  });

  it.each([
    ['a 503', new HttpError(503, 'Gemini HTTP 503')],
    ['a 403', new HttpError(403, 'Gemini HTTP 403')],
    ['a network error', new TypeError('fetch failed')],
  ])("doesn't record or check after %s", async (_name, error) => {
    answerWith({ 'vid-1': error });
    const ctx = makeContext();
    await processChannel(CHANNEL, 'flare', ctx);

    expect(geminiCalls()).toEqual(['vid-1', 'vid-2', 'vid-3']);
    expect(state.markerWrites).toEqual([]);
    expect(ctx.counts).toMatchObject({ geminiFailed: 1, upserted: 2 });
  });

  it('writes nothing in a dry run, but still checks the answers', async () => {
    state.markers.set('vid-3', 1);
    answerWith({ 'vid-1': new UnusableAnswerError('Gemini returned an incomplete answer') });
    const ctx = makeContext({ dryRun: true });
    await processChannel(CHANNEL, 'flare', ctx);

    expect(geminiCalls()).toEqual(['vid-1', 'check', 'vid-2', 'vid-3']);
    expect(state.markerWrites).toEqual([]);
    expect(state.markerDeletes).toEqual([]);
    expect(h.upsert).not.toHaveBeenCalled();
    expect(ctx.counts.upserted).toBe(2);
  });

  it('sends only one check when videos run in parallel', async () => {
    state.markers.set('vid-1', 1);
    state.markers.set('vid-2', 1);
    state.markers.set('vid-3', 1);
    const ctx = makeContext({ concurrency: 3 });
    await processChannel(CHANNEL, 'flare', ctx);

    expect(geminiCalls().filter((call) => call === 'check')).toHaveLength(1);
    expect(savedIds()).toHaveLength(3);
  });

  it('fails a stopped sweep even when no count reaches its limit', async () => {
    answerWith({ 'vid-1': new UnusableAnswerError('Gemini returned an incomplete answer') });
    state.insertError = new Error('connection reset');
    const ctx = makeContext();
    await processChannel(CHANNEL, 'flare', ctx);

    const limits = readLimits({ MAX_DB_FAILED: '2' });
    expect(ctx.counts.dbFailed).toBe(1);
    expect(runFailures(ctx.counts, limits, ctx.abortReason)).toEqual([
      expect.stringContaining(
        'the sweep stopped early: could not save the failure marker for vid-1',
      ),
    ]);
  });

  it('stops the whole sweep when the markers cannot be read', async () => {
    state.readError = new Error('connection reset');
    const ctx = makeContext();
    await sweep(
      [
        { channel: CHANNEL, host: 'flare' },
        { channel: 'UCnext', host: 'flare' },
      ],
      ctx,
    );

    expect(h.resolveChannel).toHaveBeenCalledTimes(1);
    expect(h.fetchDetails).not.toHaveBeenCalled();
    expect(h.extract).not.toHaveBeenCalled();
    expect(ctx.counts).toMatchObject({ channelsFailed: 0, dbFailed: 1 });
    expect(ctx.abortReason).toContain('could not read the failure markers');
    expect(runFailures(ctx.counts, LIMITS, ctx.abortReason)).toEqual([
      expect.stringContaining('the sweep stopped early: could not read the failure markers'),
      expect.stringContaining('dbFailed=1 breached the threshold (1)'),
    ]);
  });

  it('starts no extraction in parallel while a check is pending, nor after it fails', async () => {
    h.listIds.mockResolvedValue(['vid-1', 'vid-2', 'vid-3', 'vid-4']);
    answerWith({ 'vid-1': new UnusableAnswerError('Gemini returned an incomplete answer') });
    let release = () => {};
    checkWait = new Promise((resolve) => {
      release = resolve;
    });
    checkError = new Error('Gemini returned an incomplete answer');
    const ctx = makeContext({ concurrency: 2 });
    const run = processChannel(CHANNEL, 'flare', ctx);

    await vi.waitFor(() => expect(geminiCalls()).toContain('check'));
    // Let the other worker finish vid-2 and try to claim the next video.
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(geminiCalls()).toEqual(['vid-1', 'vid-2', 'check']);

    release();
    await run;
    expect(geminiCalls()).toEqual(['vid-1', 'vid-2', 'check']);
    expect(ctx.abortReason).toContain('answer check failed');
  });

  it('goes on in parallel once a pending check passes', async () => {
    h.listIds.mockResolvedValue(['vid-1', 'vid-2', 'vid-3', 'vid-4']);
    answerWith({ 'vid-1': new UnusableAnswerError('Gemini returned an incomplete answer') });
    let release = () => {};
    checkWait = new Promise((resolve) => {
      release = resolve;
    });
    const ctx = makeContext({ concurrency: 2 });
    const run = processChannel(CHANNEL, 'flare', ctx);

    await vi.waitFor(() => expect(geminiCalls()).toContain('check'));
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(geminiCalls()).toEqual(['vid-1', 'vid-2', 'check']);

    release();
    await run;
    expect(geminiCalls().toSorted()).toEqual(['check', 'vid-1', 'vid-2', 'vid-3', 'vid-4']);
    expect(ctx.abortReason).toBeNull();
  });

  it('waits for a marker write that started during its check before extracting', async () => {
    // Worker A sends vid-1, worker B sends vid-2. B then claims vid-3, which has a
    // marker, and checks the answers while vid-1 is still with Gemini.
    state.markers.set('vid-3', 1);
    let releaseVid1 = () => {};
    const vid1Wait = new Promise<void>((resolve) => {
      releaseVid1 = resolve;
    });
    let releaseCheck = () => {};
    const checkPending = new Promise<void>((resolve) => {
      releaseCheck = resolve;
    });
    h.extract.mockImplementation(async (input: ExtractInput & { id?: string }) => {
      if (input === ANSWER_CHECK_VIDEO) await checkPending;
      if (input.id === 'vid-1') {
        await vid1Wait;
        throw new UnusableAnswerError('Gemini returned an incomplete answer');
      }
      return { participantIds: ['flare'], tags: ['game'] };
    });
    let releaseInsert = () => {};
    state.insertWait = new Promise((resolve) => {
      releaseInsert = resolve;
    });
    state.insertError = new Error('connection reset');
    const ctx = makeContext({ concurrency: 2 });
    const run = processChannel(CHANNEL, 'flare', ctx);

    await vi.waitFor(() => expect(geminiCalls()).toEqual(['vid-1', 'vid-2', 'check']));
    // vid-1's answer is unusable, and its marker write starts during the check.
    releaseVid1();
    await vi.waitFor(() => expect(state.insertsStarted).toBe(1));
    // The check passes while the write is still pending: vid-3 must not be sent.
    releaseCheck();
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(geminiCalls()).not.toContain('vid-3');

    // The write fails, so the sweep stops before vid-3 is sent.
    releaseInsert();
    await run;
    expect(geminiCalls()).toEqual(['vid-1', 'vid-2', 'check']);
    expect(ctx.abortReason).toContain('could not save the failure marker for vid-1');
  });

  // Another worker's answer can be found unusable at any microtask while this one
  // wakes up after the check. Try each delay, so that one lands in every gap between
  // the last look at the gate and the call to Gemini.
  it.each(
    Array.from({ length: 25 }, (_, ticks) => ticks),
  )('starts no extraction after another worker began saving a marker (%i ticks)', async (ticks) => {
    // Worker A sends vid-1 and waits for its answer. Worker B saves vid-2, then
    // claims vid-3, which has a marker, and checks the answers.
    state.markers.set('vid-3', 1);
    let releaseCheck = () => {};
    const checkPending = new Promise<void>((resolve) => {
      releaseCheck = resolve;
    });
    const log: string[] = [];
    vi.spyOn(console, 'warn').mockImplementation((text: unknown) => {
      // Logged in the same step that starts vid-1's marker write.
      if (String(text).includes('skip vid-1')) log.push('vid-1 failed');
    });
    h.extract.mockImplementation(async (input: ExtractInput & { id?: string }) => {
      log.push(input === ANSWER_CHECK_VIDEO ? 'check' : `extract ${input.id}`);
      if (input === ANSWER_CHECK_VIDEO) await checkPending;
      if (input.id === 'vid-1') {
        await checkPending;
        for (let i = 0; i < ticks; i += 1) await null;
        throw new UnusableAnswerError('Gemini returned an incomplete answer');
      }
      return { participantIds: ['flare'], tags: ['game'] };
    });
    state.insertError = new Error('connection reset');
    const ctx = makeContext({ concurrency: 2 });
    const run = processChannel(CHANNEL, 'flare', ctx);

    await vi.waitFor(() => expect(log).toContain('check'));
    releaseCheck();
    await run;

    // vid-3 may have been sent before vid-1 failed, but never after.
    const failedAt = log.indexOf('vid-1 failed');
    expect(failedAt).toBeGreaterThan(-1);
    expect(log.slice(failedAt)).not.toContain('extract vid-3');
    expect(ctx.abortReason).toContain('could not save the failure marker for vid-1');
  });

  it('never starts a check after the sweep stopped', async () => {
    // vid-3 has a marker, so it needs a check, but vid-1's marker can't be saved first.
    state.markers.set('vid-3', 1);
    state.insertError = new Error('connection reset');
    answerWith({ 'vid-1': new UnusableAnswerError('Gemini returned an incomplete answer') });
    const ctx = makeContext({ concurrency: 2 });
    await processChannel(CHANNEL, 'flare', ctx);

    expect(geminiCalls()).not.toContain('check');
    expect(geminiCalls()).not.toContain('vid-3');
    expect(ctx.abortReason).toContain('could not save the failure marker');
  });

  it('counts a hard-cap 429 in the check as quota, and fails the run', async () => {
    state.markers.set('vid-1', 1);
    checkError = new HttpError(429, 'Gemini HTTP 429 — per_day quota', undefined, 'daily-quota');
    const ctx = makeContext();
    await processChannel(CHANNEL, 'flare', ctx);

    expect(ctx.counts).toMatchObject({ quotaExhausted: 1, hardCapReason: 'daily-quota' });
    expect(runFailures(ctx.counts, LIMITS, ctx.abortReason)).toEqual([
      expect.stringContaining('the sweep stopped early'),
      expect.stringContaining('quotaExhausted=1 (daily-quota)'),
      expect.stringContaining('1 Gemini answer check(s) failed'),
    ]);
  });
});

describe('runFailures — the same limits as the incremental ingest (#376)', () => {
  const counts = (over: Partial<Counts>): Counts => ({ ...newCounts(), upserted: 5, ...over });

  it('passes a run with nothing wrong', () => {
    expect(runFailures(counts({}), LIMITS, null)).toEqual([]);
  });

  it.each([
    ['MAX_GEMINI_FAILED', { geminiFailed: 10 }, 'geminiFailed=10 breached the threshold (10)'],
    ['MAX_QUOTA_EXHAUSTED', { quotaExhausted: 1 }, 'quotaExhausted=1 (unknown)'],
    ['MAX_DB_FAILED', { dbFailed: 1 }, 'dbFailed=1 breached the threshold (1)'],
  ])('fails at %s', (_name, over, expected) => {
    expect(runFailures(counts(over), LIMITS, null)).toEqual([expect.stringContaining(expected)]);
  });

  it('passes 9 Gemini failures when other videos were saved', () => {
    expect(runFailures(counts({ geminiFailed: 9 }), LIMITS, null)).toEqual([]);
  });

  it('fails 2 Gemini failures when no video was saved or invalid', () => {
    expect(runFailures(counts({ upserted: 0, geminiFailed: 2 }), LIMITS, null)).toEqual([
      expect.stringContaining('no video was saved or invalid, and 2 failed in Gemini'),
    ]);
    expect(runFailures(counts({ upserted: 0, geminiFailed: 1 }), LIMITS, null)).toEqual([]);
    expect(runFailures(counts({ upserted: 0, invalid: 1, geminiFailed: 2 }), LIMITS, null)).toEqual(
      [],
    );
  });

  it('reads each limit from the env', () => {
    const limits = readLimits({
      MAX_GEMINI_FAILED: '20',
      MAX_QUOTA_EXHAUSTED: '3',
      MAX_DB_FAILED: '2',
    });
    expect(limits).toEqual({ youtubeFailed: 1, geminiFailed: 20, quotaExhausted: 3, dbFailed: 2 });
    expect(
      runFailures(counts({ geminiFailed: 19, quotaExhausted: 2, dbFailed: 1 }), limits, null),
    ).toEqual([]);
  });
});
