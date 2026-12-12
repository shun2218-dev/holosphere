import { drizzle } from 'drizzle-orm/pg-proxy';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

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
  unexpected: [] as string[],
};

/** Answers the statements `processChannel` sends. Anything else is recorded. */
async function runQuery(sql: string, params: unknown[]): Promise<{ rows: unknown[][] }> {
  if (sql.startsWith('select "id" from "streams" where "streams"."id" in (')) {
    return { rows: params.filter((id) => state.savedIds.has(String(id))).map((id) => [id]) };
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
    aborted: false,
  };
}

const LIMITS: Limits = readLimits({});

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
  state.savedIds = new Set();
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

describe('processChannel — videos.list failures (#324)', () => {
  it('counts nothing as failed when every batch succeeds, and the run passes', async () => {
    const ctx = makeContext();
    await processChannel(CHANNEL, 'flare', ctx);

    expect(ctx.counts).toMatchObject({ fetched: 3, upserted: 3, youtubeFailed: 0 });
    expect(runFailures(ctx.counts, LIMITS)).toEqual([]);
  });

  it('fails the run when every batch failed', async () => {
    h.fetchDetails.mockResolvedValue({ videos: [], failedCount: 3 });
    const ctx = makeContext();
    await processChannel(CHANNEL, 'flare', ctx);

    expect(ctx.counts).toMatchObject({ fetched: 0, upserted: 0, youtubeFailed: 3 });
    expect(h.extract).not.toHaveBeenCalled();
    expect(runFailures(ctx.counts, LIMITS)).toEqual([
      expect.stringContaining('youtubeFailed=3 breached the threshold (1)'),
    ]);
  });

  it('saves the videos it got when only some batches failed, and still fails the run', async () => {
    h.fetchDetails.mockResolvedValue({ videos: [makeVideo('vid-1')], failedCount: 2 });
    const ctx = makeContext();
    await processChannel(CHANNEL, 'flare', ctx);

    expect(savedIds()).toEqual(['vid-1']);
    expect(ctx.counts).toMatchObject({ fetched: 1, upserted: 1, youtubeFailed: 2 });
    expect(runFailures(ctx.counts, LIMITS)).toEqual([
      expect.stringContaining('youtubeFailed=2 breached the threshold (1)'),
    ]);
  });

  it("doesn't count videos missing from a successful response", async () => {
    // Deleted or private videos are just left out of `items`.
    h.fetchDetails.mockResolvedValue({ videos: [makeVideo('vid-1')], failedCount: 0 });
    const ctx = makeContext();
    await processChannel(CHANNEL, 'flare', ctx);

    expect(ctx.counts).toMatchObject({ fetched: 1, upserted: 1, youtubeFailed: 0 });
    expect(runFailures(ctx.counts, LIMITS)).toEqual([]);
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
    expect(summaryLine(ctx.counts)).toContain('youtubeFailed=5');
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
    expect(runFailures(ctx.counts, LIMITS)).toEqual([
      expect.stringContaining('1 channel(s) failed'),
    ]);
  });
});

describe('readLimits', () => {
  it('uses the same default as the incremental ingest', () => {
    expect(readLimits({})).toEqual({ youtubeFailed: 1 });
  });

  it('reads MAX_YOUTUBE_FAILED', () => {
    expect(readLimits({ MAX_YOUTUBE_FAILED: '5' })).toEqual({ youtubeFailed: 5 });
    const counts = { ...newCounts(), youtubeFailed: 4 };
    expect(runFailures(counts, readLimits({ MAX_YOUTUBE_FAILED: '5' }))).toEqual([]);
  });

  it.each(['-1', '1.5', 'one', '01', ' 1'])('rejects %j', (value) => {
    expect(() => readLimits({ MAX_YOUTUBE_FAILED: value })).toThrow(
      'MAX_YOUTUBE_FAILED must be a whole number',
    );
  });
});
