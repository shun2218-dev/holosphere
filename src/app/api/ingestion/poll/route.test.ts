import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { getTableConfig } from 'drizzle-orm/pg-core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { SHARED_CHANNEL } from '@/data/shared-channel';
import type { VideoDetails } from '@/ingestion/youtube';

vi.mock('server-only', () => ({}));

// Integration test for the poll endpoint: the database, the YouTube fetchers,
// and the Gemini extraction are mocked at their module boundaries so we exercise
// the full per-channel contract — auth → dedup → QUARANTINE GATE → hydrate →
// extract → failure-marker bookkeeping → upsert → revalidate — without a DB.
const h = vi.hoisted(() => {
  type Query = { sql: string; params: unknown[] };

  /** Per-test fixture rows + a log of the failure-marker writes the route makes. */
  const state = {
    hostRows: [] as Array<{ id: string }>,
    rosterRows: [] as Array<{ id: string; name: string; channelId?: string }>,
    existingRows: [] as Array<{ id: string }>,
    failureRows: [] as Array<{ videoId: string; attempts: number }>,
    /** The values of each saved marker write, in the order of `markerWrite` below. */
    failureUpserts: [] as unknown[][],
    /** DB calls that aren't exactly as expected. Every test fails if there are any. */
    wrongQueries: [] as Array<{ operation: string; expected: Query | null; received: Query }>,
    failureDeletes: 0,
    /** The `videoIds` in the latest request, if it listed them. */
    requestVideoIds: undefined as string[] | undefined,
    /** How many reads the latest request has made. */
    reads: 0,
    /** Errors for the next marker writes and deletes to fail with. */
    insertError: null as Error | null,
    deleteError: null as Error | null,
    /** What happened, in order: Gemini calls, marker writes and stream saves. */
    log: [] as string[],
  };

  return {
    state,
    /** Answers each statement the route sends. Set once the imports are done. */
    runQuery: async (_sql: string, _params: unknown[]): Promise<{ rows: unknown[][] }> => {
      throw new Error('runQuery is not set yet');
    },
    ingestStream: vi.fn(),
    revalidateTag: vi.fn(),
    fetchRss: vi.fn(),
    fetchDetails: vi.fn(),
    extract: vi.fn(),
  };
});

// Real Drizzle builds each whole statement, and turns the rows into objects using the
// columns the route selected. Only the connection is fake.
vi.mock('@/db/client', async () => {
  const { drizzle } = await import('drizzle-orm/pg-proxy');
  return { db: drizzle((sql, params) => h.runQuery(sql, params)) };
});
vi.mock('@/db/ingest', () => ({ ingestStream: h.ingestStream }));
vi.mock('next/cache', () => ({ revalidateTag: h.revalidateTag }));
vi.mock('@/ingestion/youtube', () => ({
  fetchChannelRssVideoIds: h.fetchRss,
  fetchVideoDetails: h.fetchDetails,
}));
vi.mock('@/ingestion/extract', () => ({ extractStreamMetadata: h.extract }));

import { ingestionFailures } from '@/db/schema';
import { ANSWER_CHECK_VIDEO } from '@/ingestion/answer-check';
import { QUARANTINE_AFTER_ATTEMPTS, UnusableAnswerError } from '@/ingestion/quarantine';
import { HttpError } from '@/ingestion/retry';

import { POST } from './route';

const KEY = 'super-secret-ingest-key';
const CHANNEL = 'UCdn5BQ06XqgXoAxIhbqw5Rg';

/** The IDs the route must look up: the ones in the request, or else the ones in the feed. */
function candidateIds(): string[] {
  if (h.state.requestVideoIds) return h.state.requestVideoIds;
  const feed = h.fetchRss.mock.settledResults.at(-1);
  return feed?.type === 'fulfilled' ? feed.value : [];
}

/** The last stream passed to `ingestStream`, if it was saved. Only its marker may be cleared. */
function savedId(): string | undefined {
  const saved = h.ingestStream.mock.settledResults.at(-1)?.type === 'fulfilled';
  return saved ? h.ingestStream.mock.lastCall?.[0].id : undefined;
}

type Operation = {
  name: string;
  /** The whole statement. `idList()` is the list of placeholders for the candidate IDs. */
  sql: () => string;
  /** Its values. They come from the test's own data, never from the route's query. */
  params?: () => unknown[];
  /** Acts out the expected statement. Rows list their values in the order selected. */
  run: (params: unknown[]) => unknown[][];
};

const idList = () =>
  candidateIds()
    .map((_, i) => `$${i + 1}`)
    .join(', ');

// Every DB call the route may make. The reads are in the order the route makes them, so
// that a wrong one can still be named. If that order changes on purpose, change it here.
const READS: Operation[] = [
  {
    name: 'host read',
    sql: () => 'select "id" from "talents" where "talents"."youtube_channel_id" = $1 limit $2',
    params: () => [CHANNEL, 1],
    run: () => h.state.hostRows.map((row) => [row.id]),
  },
  {
    name: 'roster read',
    sql: () => 'select "id", "name", "youtube_channel_id" from "talents"',
    params: () => [],
    run: () => h.state.rosterRows.map((row) => [row.id, row.name, row.channelId ?? null]),
  },
  {
    name: 'saved-stream read',
    sql: () => `select "id" from "streams" where "streams"."id" in (${idList()})`,
    params: candidateIds,
    run: () =>
      h.state.existingRows.filter((row) => candidateIds().includes(row.id)).map((row) => [row.id]),
  },
  {
    name: 'marker read',
    sql: () =>
      'select "video_id", "attempts" from "ingestion_failures" ' +
      `where "ingestion_failures"."video_id" in (${idList()})`,
    params: candidateIds,
    run: () =>
      h.state.failureRows
        .filter((row) => candidateIds().includes(row.videoId))
        .map((row) => [row.videoId, row.attempts]),
  },
];

const markerWrite: Operation = {
  name: 'marker write',
  // A wrong target, an extra column or a condition such as `setWhere` changes this text.
  // The tests check the values.
  sql: () =>
    'insert into "ingestion_failures" ' +
    '("video_id", "channel_id", "reason", "attempts", "first_seen", "last_seen") ' +
    'values ($1, $2, $3, default, default, default) ' +
    'on conflict ("video_id") do update set ' +
    '"reason" = $4, "attempts" = "ingestion_failures"."attempts" + 1, "last_seen" = now()',
  run: (params) => {
    if (h.state.insertError) throw h.state.insertError;
    h.state.failureUpserts.push(params);
    // Keep the count between polls, as the real table does.
    const videoId = String(params[0]);
    h.state.log.push(`mark:${videoId}`);
    const row = h.state.failureRows.find((r) => r.videoId === videoId);
    if (row) row.attempts += 1;
    // The insert doesn't set `attempts`, so the schema's default applies.
    else
      h.state.failureRows.push({ videoId, attempts: Number(ingestionFailures.attempts.default) });
    return [];
  },
};

const markerDelete: Operation = {
  name: 'marker delete',
  sql: () => 'delete from "ingestion_failures" where "ingestion_failures"."video_id" = $1',
  params: () => [savedId()],
  run: () => {
    if (h.state.deleteError) throw h.state.deleteError;
    const videoId = savedId();
    h.state.log.push(`clear:${videoId}`);
    h.state.failureRows = h.state.failureRows.filter((row) => row.videoId !== videoId);
    h.state.failureDeletes += 1;
    return [];
  },
};

h.runQuery = async (sql, params) => {
  const received = { sql, params };
  const verb = sql.split(' ')[0];
  let operation: Operation | undefined;
  if (verb === 'select') {
    operation = READS[h.state.reads];
    h.state.reads += 1;
  } else if (verb === 'insert') operation = markerWrite;
  else if (verb === 'delete') operation = markerDelete;

  if (!operation) {
    h.state.wrongQueries.push({ operation: `unexpected ${verb}`, expected: null, received });
    return { rows: [] };
  }
  const expected = { sql: operation.sql(), params: operation.params?.() ?? params };
  // Record it before any simulated error, and where the route's `catch` can't hide it.
  if (JSON.stringify(received) !== JSON.stringify(expected)) {
    h.state.wrongQueries.push({ operation: operation.name, expected, received });
  }
  return { rows: operation.run(params) };
};

const makeVideo = (id: string): VideoDetails => ({
  id,
  title: `Stream ${id}`,
  description: 'desc',
  channelId: CHANNEL,
  channelTitle: 'Shiranui Flare Ch.',
  startedAt: '2026-06-10T11:00:00Z',
  durationMin: 95,
});

function makeRequest(body: { channelId?: string; videoIds?: string[] }): Request {
  h.state.requestVideoIds = body.videoIds;
  h.state.reads = 0;
  return new Request('http://localhost/api/ingestion/poll', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${KEY}`,
    },
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  process.env.INGEST_API_KEY = KEY;
  process.env.YOUTUBE_API_KEY = 'yt-key';
  process.env.GEMINI_API_KEY = 'gm-key';

  h.state.hostRows = [{ id: 'flare' }];
  h.state.rosterRows = [{ id: 'flare', name: 'Shiranui Flare', channelId: CHANNEL }];
  h.state.existingRows = [];
  h.state.failureRows = [];
  h.state.failureUpserts = [];
  h.state.wrongQueries = [];
  h.state.requestVideoIds = undefined;
  h.state.reads = 0;
  h.state.failureDeletes = 0;
  h.state.insertError = null;
  h.state.deleteError = null;
  h.state.log = [];

  h.fetchDetails.mockImplementation(async (ids: string[]) => ({
    videos: ids.map(makeVideo),
    failedCount: 0,
  }));
  h.extract.mockResolvedValue({ participantIds: ['flare'], tags: ['game'] });
  h.ingestStream.mockResolvedValue(undefined);
});

afterEach(() => {
  delete process.env.INGEST_API_KEY;
  delete process.env.YOUTUBE_API_KEY;
  delete process.env.GEMINI_API_KEY;
  // Puts back any value a test replaced with `vi.stubEnv`.
  vi.unstubAllEnvs();
  expect(h.state.wrongQueries).toEqual([]);
});

describe('POST /api/ingestion/poll — Gemini model', () => {
  it.each([
    ['set', 'some-model'],
    ['not set', undefined],
  ])('passes GEMINI_MODEL to the extractor when it is %s', async (_case, model) => {
    vi.stubEnv('GEMINI_MODEL', model);
    h.fetchRss.mockResolvedValue(['vid-new']);

    await POST(makeRequest({ channelId: CHANNEL }));

    expect(h.extract).toHaveBeenCalledTimes(1);
    expect(h.extract.mock.calls[0]?.[3]).toEqual({ apiKey: 'gm-key', model });
  });
});

describe('POST /api/ingestion/poll — database reads', () => {
  // `afterEach` checks the statements. This checks that the ids and names aren't swapped:
  // that would leave the SQL the same.
  it('passes the host and the roster (id → name) to the extractor', async () => {
    h.fetchRss.mockResolvedValue(['vid-new']);

    await POST(makeRequest({ channelId: CHANNEL }));

    expect(h.extract.mock.calls[0]?.[1]).toBe('flare');
    expect(h.extract.mock.calls[0]?.[2]).toEqual(new Map([['flare', 'Shiranui Flare']]));
  });
});

// A channel's feed can list a collab that another channel uploaded.
describe('POST /api/ingestion/poll — videos from other channels (#583)', () => {
  const NOEL_CHANNEL = 'UCdyqAaZDKHXg4Ahi7VENThQ';
  const [FUWAWA, MOCOCO] = SHARED_CHANNEL.owners;
  const from = (id: string, channelId: string, title = `Stream ${id}`): VideoDetails => ({
    ...makeVideo(id),
    channelId,
    title,
  });
  const pollFeed = async (videos: VideoDetails[]) => {
    h.fetchRss.mockResolvedValue(videos.map(({ id }) => id));
    h.fetchDetails.mockResolvedValue({ videos, failedCount: 0 });
    const res = await POST(makeRequest({ channelId: CHANNEL }));
    expect(res.status).toBe(200);
    return res.json();
  };
  const saved = () => h.ingestStream.mock.calls.map(([stream]) => stream);

  beforeEach(() => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    h.state.rosterRows.push(
      { id: 'noel', name: 'Shirogane Noel', channelId: NOEL_CHANNEL },
      { id: FUWAWA, name: 'Fuwawa Abyssgard', channelId: SHARED_CHANNEL.channelId },
      { id: MOCOCO, name: 'Mococo Abyssgard' },
    );
    h.extract.mockResolvedValue({ participantIds: ['flare'], tags: [] });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('saves a collab as the uploader’s, and tells Gemini so', async () => {
    const summary = await pollFeed([from('collab', NOEL_CHANNEL), makeVideo('own')]);

    expect(summary).toMatchObject({ hostId: 'flare', ingested: 2, skippedOtherChannel: 0 });
    expect(saved()).toMatchObject([
      { id: 'collab', hostId: 'noel', participantIds: ['noel', 'flare'], kind: 'collab' },
      { id: 'own', hostId: 'flare', participantIds: ['flare'], kind: 'solo' },
    ]);
    expect(h.extract.mock.calls.map((call) => call[1])).toEqual(['noel', 'flare']);
  });

  it('skips and counts a video from a channel outside the roster, without Gemini', async () => {
    const summary = await pollFeed([from('outside', 'UC-outside'), makeVideo('own')]);

    // None of the counts that fail the ingest job go up.
    expect(summary).toMatchObject({
      candidates: 2,
      processed: 2,
      ingested: 1,
      ingestedIds: ['own'],
      skippedOtherChannel: 1,
      skippedNotFinished: 0,
      deferred: 0,
      youtubeFailed: 0,
      geminiFailed: 0,
      invalid: 0,
      dbFailed: 0,
    });
    expect(h.extract).toHaveBeenCalledTimes(1);
    expect(h.state.failureUpserts).toEqual([]);
  });

  it('lets the shared-channel rule decide who is on a video of the two', async () => {
    await pollFeed([
      from('both', SHARED_CHANNEL.channelId),
      from('solo', SHARED_CHANNEL.channelId, 'Song - MOCOCO ver.'),
    ]);

    expect(saved()).toMatchObject([
      { id: 'both', hostId: FUWAWA, participantIds: [FUWAWA, MOCOCO, 'flare'] },
      { id: 'solo', hostId: MOCOCO, participantIds: [MOCOCO, 'flare'] },
    ]);
  });

  it('skips a video of the two while the roster lacks one, instead of crashing', async () => {
    h.state.rosterRows.pop();
    const summary = await pollFeed([from('both', SHARED_CHANNEL.channelId), makeVideo('own')]);

    expect(summary).toMatchObject({ ingestedIds: ['own'], skippedOtherChannel: 1 });
  });

  it("saves the uploader's channel in the failure marker", async () => {
    h.extract.mockRejectedValue(new HttpError(422, 'blocked'));
    await pollFeed([from('collab', NOEL_CHANNEL)]);

    expect(h.state.failureUpserts.map((params) => params[1])).toEqual([NOEL_CHANNEL]);
  });
});

describe('POST /api/ingestion/poll — quarantine gate', () => {
  it('skips a quarantined id but still processes the rest', async () => {
    h.fetchRss.mockResolvedValue(['vid-doomed', 'vid-new']);
    h.state.failureRows = [{ videoId: 'vid-doomed', attempts: QUARANTINE_AFTER_ATTEMPTS }];

    const res = await POST(makeRequest({ channelId: CHANNEL }));
    const summary = await res.json();

    expect(res.status).toBe(200);
    expect(summary.skippedQuarantined).toBe(1);
    expect(summary.ingested).toBe(1);
    // The quarantined id never reaches hydration, extraction, or the DB.
    expect(h.fetchDetails).toHaveBeenCalledWith(['vid-new'], 'yt-key', { timeoutMs: 30_000 });
    expect(h.extract).toHaveBeenCalledTimes(1);
    expect(h.ingestStream).toHaveBeenCalledTimes(1);
  });

  it('still retries a video whose failure count is below the threshold', async () => {
    h.fetchRss.mockResolvedValue(['vid-flaky']);
    h.state.failureRows = [{ videoId: 'vid-flaky', attempts: QUARANTINE_AFTER_ATTEMPTS - 1 }];

    const res = await POST(makeRequest({ channelId: CHANNEL }));
    const summary = await res.json();

    expect(summary.skippedQuarantined).toBe(0);
    expect(summary.ingested).toBe(1);
    // …and a success retires the stale marker.
    expect(h.state.failureDeletes).toBe(1);
    expect(h.revalidateTag).toHaveBeenCalledWith('streams', 'max');
  });

  it('a video that is both ingested and marked counts as existing, not quarantined', async () => {
    h.fetchRss.mockResolvedValue(['vid-landed']);
    h.state.existingRows = [{ id: 'vid-landed' }];
    h.state.failureRows = [{ videoId: 'vid-landed', attempts: QUARANTINE_AFTER_ATTEMPTS }];

    const summary = await (await POST(makeRequest({ channelId: CHANNEL }))).json();

    expect(summary.skippedExisting).toBe(1);
    expect(summary.skippedQuarantined).toBe(0);
    expect(h.extract).not.toHaveBeenCalled();
  });
});

describe('POST /api/ingestion/poll — YouTube failures (#323)', () => {
  it('reports the videos it could not get details for, and changes nothing', async () => {
    h.fetchRss.mockResolvedValue(['vid-1', 'vid-2']);
    h.fetchDetails.mockResolvedValue({ videos: [], failedCount: 2 });

    const res = await POST(makeRequest({ channelId: CHANNEL }));
    const summary = await res.json();

    expect(res.status).toBe(200);
    expect(summary).toMatchObject({ youtubeFailed: 2, processed: 0, ingested: 0 });
    // This is YouTube's failure, not Gemini's, and says nothing about the videos.
    expect(summary).toMatchObject({ geminiFailed: 0, quotaExhausted: 0, quotaReason: null });
    expect(h.extract).not.toHaveBeenCalled();
    expect(h.state.failureUpserts).toHaveLength(0);
    expect(h.revalidateTag).not.toHaveBeenCalled();
    expect(h.fetchDetails).toHaveBeenCalledTimes(1);
  });

  it('still ingests the videos it did get when others failed', async () => {
    h.fetchRss.mockResolvedValue(['vid-1', 'vid-2', 'vid-3']);
    h.fetchDetails.mockResolvedValue({ videos: [makeVideo('vid-1')], failedCount: 2 });

    const summary = await (await POST(makeRequest({ channelId: CHANNEL }))).json();

    expect(summary).toMatchObject({ youtubeFailed: 2, processed: 1, ingested: 1 });
    expect(h.revalidateTag).toHaveBeenCalledWith('streams', 'max');
  });

  it('reports 0 when a video is only missing from a successful response', async () => {
    h.fetchRss.mockResolvedValue(['vid-1', 'vid-deleted']);
    h.fetchDetails.mockResolvedValue({ videos: [makeVideo('vid-1')], failedCount: 0 });

    const summary = await (await POST(makeRequest({ channelId: CHANNEL }))).json();

    expect(summary).toMatchObject({ youtubeFailed: 0, processed: 1, ingested: 1 });
  });

  it('stops waiting for a videos.list that hangs after 30 seconds, and answers with the count', async () => {
    const { fetchVideoDetails } =
      await vi.importActual<typeof import('@/ingestion/youtube')>('@/ingestion/youtube');
    h.fetchRss.mockResolvedValue(['vid-1', 'vid-2']);
    h.fetchDetails.mockImplementation(fetchVideoDetails);
    const fetchMock = vi.fn(() => new Promise<never>(() => {}));
    vi.stubGlobal('fetch', fetchMock);
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.useFakeTimers();
    try {
      const done = vi.fn();
      POST(makeRequest({ channelId: CHANNEL })).then(done);
      await vi.advanceTimersByTimeAsync(30_000);

      expect(done).toHaveBeenCalledTimes(1);
      const res: Response = done.mock.calls[0][0];
      expect(res.status).toBe(200);
      expect(await res.json()).toMatchObject({ youtubeFailed: 2, processed: 0, ingested: 0 });
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(h.extract).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
      vi.unstubAllGlobals();
      vi.restoreAllMocks();
    }
  });

  // The ingest script trusts this marker: it means videos.list was never called.
  it.each<[number, string, () => Request]>([
    [
      401,
      'Unauthorized',
      () => new Request('http://localhost/api/ingestion/poll', { method: 'POST' }),
    ],
    [
      503,
      'Server is not configured for polling',
      () => {
        delete process.env.GEMINI_API_KEY;
        return makeRequest({ channelId: CHANNEL });
      },
    ],
    [
      400,
      'Invalid JSON body',
      () =>
        new Request('http://localhost/api/ingestion/poll', {
          method: 'POST',
          headers: { authorization: `Bearer ${KEY}` },
          body: '{',
        }),
    ],
    [400, 'Body must be { channelId: string, videoIds?: string[] }', () => makeRequest({})],
    [
      404,
      `No talent is registered for channel "${CHANNEL}"`,
      () => {
        h.state.hostRows = [];
        return makeRequest({ channelId: CHANNEL });
      },
    ],
    [
      503,
      'The talents table lacks mococo-abyssgard, who share a channel (#532).',
      () => {
        h.state.hostRows = [{ id: 'fuwawa-abyssgard' }];
        h.state.rosterRows = [{ id: 'fuwawa-abyssgard', name: 'Fuwawa Abyssgard' }];
        return makeRequest({ channelId: CHANNEL });
      },
    ],
    [
      502,
      'Could not read the channel feed: RSS HTTP 500',
      () => {
        h.fetchRss.mockRejectedValue(new Error('RSS HTTP 500'));
        return makeRequest({ channelId: CHANNEL });
      },
    ],
  ])('marks its own %i error (%s) as before videos.list', async (status, error, request) => {
    const res = await POST(request());

    expect(res.status).toBe(status);
    expect(await res.json()).toEqual({
      error,
      failedBefore: 'videos.list',
      feed: status === 502 ? 'unreadable' : 'not-read',
    });
    expect(h.fetchDetails).not.toHaveBeenCalled();
  });

  it('never marks a summary, or turns an unexpected error into a marked response', async () => {
    h.fetchRss.mockResolvedValue(['vid-1']);
    h.fetchDetails.mockResolvedValueOnce({ videos: [], failedCount: 1 });
    const res = await POST(makeRequest({ channelId: CHANNEL }));
    expect(await res.json()).not.toHaveProperty('failedBefore');

    // Uncaught, so Next.js answers without the marker.
    h.fetchDetails.mockRejectedValueOnce(new Error('unexpected'));
    await expect(POST(makeRequest({ channelId: CHANNEL }))).rejects.toThrow('unexpected');
  });

  // The ingest script needs both fields (#325). Older versions of the site don't send
  // `feed`, and sent 0 candidates for a feed they couldn't understand.
  it.each([
    ['already saved videos only', ['vid-landed'], 1],
    ['no videos', [], 0],
  ])('says that it read the feed, and how many videos it had: %s', async (_, ids, candidates) => {
    h.fetchRss.mockResolvedValue(ids);
    h.state.existingRows = [{ id: 'vid-landed' }];

    const res = await POST(makeRequest({ channelId: CHANNEL }));

    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ feed: 'ok', candidates, ingested: 0 });
  });

  it('says that it did not read the feed when the request lists the videos', async () => {
    const res = await POST(makeRequest({ channelId: CHANNEL, videoIds: ['vid-1'] }));

    expect(await res.json()).toMatchObject({ feed: 'not-read', candidates: 1, ingested: 1 });
    expect(h.fetchRss).not.toHaveBeenCalled();
  });

  it('logs why it could not read a feed', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    h.fetchRss.mockRejectedValue(new Error('RSS HTTP 404'));
    await POST(makeRequest({ channelId: CHANNEL }));
    expect(warn).toHaveBeenCalledWith(
      expect.stringMatching(new RegExp(`${CHANNEL}.*RSS HTTP 404`)),
    );
    warn.mockRestore();
  });

  it('includes the count even when there is nothing new to fetch', async () => {
    h.fetchRss.mockResolvedValue(['vid-landed']);
    h.state.existingRows = [{ id: 'vid-landed' }];

    const summary = await (await POST(makeRequest({ channelId: CHANNEL }))).json();

    // The ingest script rejects a response without this count.
    expect(summary.youtubeFailed).toBe(0);
    expect(h.fetchDetails).not.toHaveBeenCalled();
    expect(summary).not.toHaveProperty('failedBefore');
  });
});

describe('POST /api/ingestion/poll — failure-marker bookkeeping', () => {
  it('records a content-level extraction failure (upsert keyed on video_id)', async () => {
    h.fetchRss.mockResolvedValue(['vid-blocked']);
    h.extract.mockRejectedValue(
      new HttpError(422, 'Gemini blocked the prompt (finishReason: PROHIBITED_CONTENT)'),
    );

    const summary = await (await POST(makeRequest({ channelId: CHANNEL }))).json();

    expect(summary.geminiFailed).toBe(1);
    expect(summary.quotaExhausted).toBe(0);
    expect(summary.ingested).toBe(0);
    expect(h.state.failureUpserts).toHaveLength(1);
    const reason = expect.stringContaining('PROHIBITED_CONTENT');
    expect(h.state.failureUpserts[0]).toEqual(['vid-blocked', CHANNEL, reason, reason]);
    expect(h.ingestStream).not.toHaveBeenCalled();
    expect(h.revalidateTag).not.toHaveBeenCalled();
  });

  it('does NOT record a marker for a quota hard cap, but reports it in the summary', async () => {
    h.fetchRss.mockResolvedValue(['vid-unlucky']);
    h.extract.mockRejectedValue(
      new HttpError(429, 'Gemini HTTP 429 — per_day quota', undefined, 'daily-quota'),
    );

    const summary = await (await POST(makeRequest({ channelId: CHANNEL }))).json();

    expect(summary.geminiFailed).toBe(1);
    expect(summary.quotaExhausted).toBe(1);
    // The scheduler's failure line needs WHY, not just how many (#276).
    expect(summary.quotaReason).toBe('daily-quota');
    // Environmental failure: the video must not drift toward quarantine.
    expect(h.state.failureUpserts).toHaveLength(0);
  });

  it('reports depleted credits as such — not as a quota that will reset (#276)', async () => {
    h.fetchRss.mockResolvedValue(['vid-unlucky']);
    h.extract.mockRejectedValue(
      new HttpError(429, 'Gemini HTTP 429 — {"message":"Your prepayment credits are depleted."}'),
    );

    const summary = await (await POST(makeRequest({ channelId: CHANNEL }))).json();

    expect(summary.quotaExhausted).toBe(1);
    expect(summary.quotaReason).toBe('billing-depleted');
  });

  it('does NOT record a marker for a transient transport error', async () => {
    h.fetchRss.mockResolvedValue(['vid-unlucky']);
    h.extract.mockRejectedValue(new HttpError(503, 'Gemini HTTP 503'));

    const summary = await (await POST(makeRequest({ channelId: CHANNEL }))).json();

    expect(summary.geminiFailed).toBe(1);
    expect(summary.quotaExhausted).toBe(0);
    expect(h.state.failureUpserts).toHaveLength(0);
  });

  it('records a marker for an unusable answer (#355)', async () => {
    h.fetchRss.mockResolvedValue(['vid-unusable']);
    h.extract.mockRejectedValue(new UnusableAnswerError('Gemini\'s answer has no usable "tags"'));

    const summary = await (await POST(makeRequest({ channelId: CHANNEL }))).json();

    expect(summary).toMatchObject({ geminiFailed: 1, quotaExhausted: 0, ingested: 0 });
    expect(h.state.failureUpserts).toHaveLength(1);
    const reason = 'Gemini\'s answer has no usable "tags"';
    expect(h.state.failureUpserts[0]).toEqual(['vid-unusable', CHANNEL, reason, reason]);
    expect(h.ingestStream).not.toHaveBeenCalled();
  });

  // It may be a bug in our own code.
  it('counts any other error, but does NOT record a marker for it or run the check', async () => {
    h.fetchRss.mockResolvedValue(['vid-1']);
    h.extract.mockRejectedValue(new TypeError('our own bug'));

    const summary = await (await POST(makeRequest({ channelId: CHANNEL }))).json();

    expect(summary).toMatchObject({ geminiFailed: 1, answerCheck: 'not-needed' });
    expect(h.state.failureUpserts).toHaveLength(0);
    expect(h.extract).toHaveBeenCalledTimes(1);
  });

  // Counting these could quarantine good videos, such as when the API key or model
  // name is wrong.
  it.each([400, 401, 403, 404])('does NOT record a marker for a Gemini %i', async (status) => {
    h.fetchRss.mockResolvedValue(['vid-1']);
    h.extract.mockRejectedValue(new HttpError(status, `Gemini HTTP ${status}`));

    const summary = await (await POST(makeRequest({ channelId: CHANNEL }))).json();

    expect(summary).toMatchObject({ geminiFailed: 1, answerCheck: 'not-needed' });
    expect(h.state.failureUpserts).toHaveLength(0);
    expect(h.extract).toHaveBeenCalledTimes(1);
  });

  it('writes exactly the marker that the 5-try limit needs (#355)', async () => {
    h.fetchRss.mockResolvedValue(['vid-bad']);
    h.extract.mockRejectedValue(new HttpError(422, 'Gemini returned no text content'));

    await POST(makeRequest({ channelId: CHANNEL }));

    expect(h.state.failureUpserts).toHaveLength(1);
    // `afterEach` compares the whole statement with `markerWrite`. These are its values.
    const reason = 'Gemini returned no text content';
    expect(h.state.failureUpserts[0]).toEqual(['vid-bad', CHANNEL, reason, reason]);
  });

  it('starts each marker at 1, in the schema and the migrations (#355)', () => {
    const columns = getTableConfig(ingestionFailures).columns;
    expect(columns.find((column) => column.name === 'attempts')).toMatchObject({
      default: 1,
      notNull: true,
    });
    expect(ingestionFailures.videoId.primary).toBe(true);

    const dir = path.resolve(process.cwd(), 'drizzle');
    const migrations = readdirSync(dir)
      .filter((name) => name.endsWith('.sql'))
      .map((name) => readFileSync(path.join(dir, name), 'utf8'))
      .join('\n');
    const [, created] = migrations.split('CREATE TABLE "ingestion_failures" (');
    expect(created.split(');')[0]).toContain('"attempts" integer DEFAULT 1 NOT NULL');
    // Nothing changes it later.
    expect(migrations).not.toMatch(/ALTER TABLE "ingestion_failures"[^;]*"attempts"/);
  });

  it('leaves the marker alone when there was none and ingestion succeeds', async () => {
    h.fetchRss.mockResolvedValue(['vid-clean']);

    const summary = await (await POST(makeRequest({ channelId: CHANNEL }))).json();

    expect(summary.ingested).toBe(1);
    expect(h.state.failureDeletes).toBe(0);
  });
});

describe('POST /api/ingestion/poll — answer check (#355)', () => {
  const EMPTY = () => new HttpError(422, 'Gemini returned no text content');
  const UNUSABLE = () => new UnusableAnswerError("Gemini's answer is not valid JSON");
  const CHECK = 'check';

  /** Answer each call with the error for that video (or the check), if there is one. */
  function setGemini(errorFor: (id: string) => Error | undefined): void {
    h.extract.mockImplementation(async (input: VideoDetails) => {
      const id = (input as unknown) === ANSWER_CHECK_VIDEO ? CHECK : input.id;
      h.state.log.push(`gemini:${id}`);
      const error = errorFor(id);
      if (error) throw error;
      return { participantIds: ['flare'], tags: ['game'] };
    });
  }

  const poll = async () => {
    const res = await POST(makeRequest({ channelId: CHANNEL }));
    expect(res.status).toBe(200);
    return res.json();
  };
  const ids = (prefix: string, count: number) =>
    Array.from({ length: count }, (_, i) => `${prefix}-${i + 1}`);
  const mark = (videoIds: string[], attempts = 1) => {
    h.state.failureRows = videoIds.map((videoId) => ({ videoId, attempts }));
  };
  /** Which videos (or the check) were sent to Gemini, in order. */
  const sent = () =>
    h.state.log.filter((entry) => entry.startsWith('gemini:')).map((entry) => entry.slice(7));
  const countOf = (entry: string) => h.state.log.filter((logged) => logged === entry).length;

  beforeEach(() => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
    // Saved streams stay saved between polls.
    h.ingestStream.mockImplementation(async (stream: { id: string }) => {
      h.state.log.push(`save:${stream.id}`);
      h.state.existingRows.push({ id: stream.id });
    });
    setGemini(() => undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('the limit for one video', () => {
    it.each<[string, (poll: number) => Error]>([
      ['unusable answers', UNUSABLE],
      ['a mix of empty and unusable answers', (n) => (n % 2 === 0 ? EMPTY() : UNUSABLE())],
    ])('tries a bad video in 5 polls at most, with %s', async (_case, errorOn) => {
      h.fetchRss.mockResolvedValue(['vid-bad']);
      for (let n = 1; n <= 5; n += 1) {
        setGemini((id) => (id === CHECK ? undefined : errorOn(n)));
        expect(await poll()).toMatchObject({ geminiFailed: 1, answerCheck: 'ok' });
        expect(h.state.failureRows).toEqual([{ videoId: 'vid-bad', attempts: n }]);
      }
      expect(countOf('gemini:vid-bad')).toBe(5);
      expect(countOf('gemini:check')).toBeLessThanOrEqual(5);

      h.extract.mockClear();
      h.fetchDetails.mockClear();
      expect(await poll()).toMatchObject({
        skippedQuarantined: 1,
        geminiFailed: 0,
        answerCheck: 'not-needed',
      });
      expect(h.extract).not.toHaveBeenCalled();
      expect(h.fetchDetails).not.toHaveBeenCalled();
    });

    it('includes markers from before #355', async () => {
      h.fetchRss.mockResolvedValue(['vid-bad']);
      mark(['vid-bad'], 4);
      setGemini((id) => (id === CHECK ? undefined : UNUSABLE()));

      await poll();
      expect(await poll()).toMatchObject({ skippedQuarantined: 1 });
      expect(countOf('gemini:vid-bad')).toBe(1);
    });
  });

  it.each([
    ['empty', EMPTY],
    ['unusable', UNUSABLE],
  ])('keeps a good video while every answer is %s, then saves it', async (_case, error) => {
    h.fetchRss.mockResolvedValue(['vid-good']);
    setGemini(error);
    for (let n = 0; n < 85; n += 1) {
      expect(await poll()).toMatchObject({ answerCheck: 'failed', skippedQuarantined: 0 });
    }
    expect(countOf('gemini:vid-good')).toBe(1);
    expect(countOf('gemini:check')).toBe(85);
    expect(h.state.failureRows).toEqual([{ videoId: 'vid-good', attempts: 1 }]);

    setGemini(() => undefined);
    expect(await poll()).toMatchObject({ answerCheck: 'ok', ingested: 1, deferred: 0 });
    expect(h.state.failureRows).toEqual([]);
  });

  it('stops at one new bad video if the check fails, and leaves the rest', async () => {
    h.fetchRss.mockResolvedValue(['vid-1', 'vid-2', 'vid-marked']);
    mark(['vid-marked']);
    setGemini(UNUSABLE);

    expect(await poll()).toMatchObject({
      answerCheck: 'failed',
      geminiFailed: 1,
      processed: 3,
      deferred: 2,
    });
    expect(sent()).toEqual(['vid-1', CHECK]);
  });

  it('keeps going after a bad video if the check passes', async () => {
    h.fetchRss.mockResolvedValue(['vid-bad', 'vid-2', 'vid-3']);
    setGemini((id) => (id === 'vid-bad' ? UNUSABLE() : undefined));

    expect(await poll()).toMatchObject({
      answerCheck: 'ok',
      geminiFailed: 1,
      ingested: 2,
      deferred: 0,
    });
  });

  it('retries nothing if the check fails, whatever the reason, and still refreshes the cache', async () => {
    h.fetchRss.mockResolvedValue(['vid-marked-1', 'vid-marked-2', 'vid-new']);
    mark(['vid-marked-1', 'vid-marked-2']);
    setGemini((id) => (id === CHECK ? new TypeError('fetch failed') : undefined));

    expect(await poll()).toMatchObject({
      answerCheck: 'failed',
      geminiFailed: 0,
      ingestedIds: ['vid-new'],
      deferred: 2,
    });
    expect(sent()).toEqual(['vid-new', CHECK]);
    expect(h.state.failureUpserts).toHaveLength(0);
    expect(h.revalidateTag).toHaveBeenCalledTimes(1);
  });

  it('adds what it left to the videos over the cap', async () => {
    h.fetchRss.mockResolvedValue(ids('vid', 15));
    setGemini(UNUSABLE);

    // 3 over the cap, and 11 after the first video.
    expect(await poll()).toMatchObject({ deferred: 14, geminiFailed: 1 });
  });

  it('saves the marker before the check, and reuses the result of one check', async () => {
    h.fetchRss.mockResolvedValue(['vid-bad-1', 'vid-bad-2', 'vid-marked-1', 'vid-marked-2']);
    mark(['vid-marked-1', 'vid-marked-2']);
    setGemini((id) =>
      id === 'vid-bad-1' || id === 'vid-bad-2' || id === 'vid-marked-1' ? UNUSABLE() : undefined,
    );

    expect(await poll()).toMatchObject({ answerCheck: 'ok', geminiFailed: 3, ingested: 1 });
    expect(h.state.log).toEqual([
      'gemini:vid-bad-1',
      'mark:vid-bad-1',
      'gemini:check',
      'gemini:vid-bad-2',
      'mark:vid-bad-2',
      'gemini:vid-marked-1',
      'mark:vid-marked-1',
      'gemini:vid-marked-2',
      'save:vid-marked-2',
      'clear:vid-marked-2',
    ]);
  });

  it('gives the check the same host, roster, key and model as real videos', async () => {
    vi.stubEnv('GEMINI_MODEL', 'some-model');
    h.fetchRss.mockResolvedValue(['vid-marked']);
    mark(['vid-marked']);

    await poll();

    const [check, video] = h.extract.mock.calls;
    expect(check[0]).toBe(ANSWER_CHECK_VIDEO);
    expect(check.slice(1)).toEqual(video.slice(1));
    expect(check[3]).toEqual({ apiKey: 'gm-key', model: 'some-model' });
  });

  it('needs no check for new videos that succeed', async () => {
    h.fetchRss.mockResolvedValue(['vid-1', 'vid-2']);
    expect(await poll()).toMatchObject({ answerCheck: 'not-needed', ingested: 2 });
    expect(sent()).toEqual(['vid-1', 'vid-2']);
  });

  it('needs no check for unfinished videos, even if they have markers', async () => {
    h.fetchRss.mockResolvedValue(['vid-live', 'vid-upcoming']);
    mark(['vid-live', 'vid-upcoming']);
    h.fetchDetails.mockResolvedValue({
      videos: [
        { ...makeVideo('vid-live'), durationMin: 0 },
        { ...makeVideo('vid-upcoming'), startedAt: '' },
      ],
      failedCount: 0,
    });

    expect(await poll()).toMatchObject({
      answerCheck: 'not-needed',
      skippedNotFinished: 2,
      deferred: 0,
    });
    expect(h.extract).not.toHaveBeenCalled();
  });

  it('counts unfinished videos as unfinished, not deferred, when it stops', async () => {
    h.fetchRss.mockResolvedValue(['vid-bad', 'vid-live', 'vid-3']);
    h.fetchDetails.mockResolvedValue({
      videos: [
        makeVideo('vid-bad'),
        { ...makeVideo('vid-live'), durationMin: 0 },
        makeVideo('vid-3'),
      ],
      failedCount: 0,
    });
    setGemini(UNUSABLE);

    expect(await poll()).toMatchObject({ skippedNotFinished: 1, deferred: 1 });
  });

  it('needs no check after a transport failure on a first try, and keeps going', async () => {
    h.fetchRss.mockResolvedValue(['vid-1', 'vid-2']);
    setGemini((id) => (id === 'vid-1' ? new HttpError(503, 'Gemini HTTP 503') : undefined));

    expect(await poll()).toMatchObject({
      answerCheck: 'not-needed',
      geminiFailed: 1,
      ingested: 1,
      deferred: 0,
    });
    expect(sent()).toEqual(['vid-1', 'vid-2']);
    expect(h.state.failureUpserts).toHaveLength(0);
  });

  it('stops without a check if a marker cannot be saved', async () => {
    h.fetchRss.mockResolvedValue(['vid-bad', 'vid-2', 'vid-3']);
    h.state.insertError = new Error('connection lost');
    setGemini((id) => (id === 'vid-bad' ? UNUSABLE() : undefined));

    expect(await poll()).toMatchObject({
      dbFailed: 1,
      geminiFailed: 1,
      answerCheck: 'not-needed',
      deferred: 2,
    });
    expect(sent()).toEqual(['vid-bad']);
  });

  it('also stops if the marker of a retried video cannot be saved, though the check passed', async () => {
    h.fetchRss.mockResolvedValue(['vid-marked-1', 'vid-marked-2']);
    mark(['vid-marked-1', 'vid-marked-2']);
    h.state.insertError = new Error('connection lost');
    setGemini((id) => (id === CHECK ? undefined : UNUSABLE()));

    expect(await poll()).toMatchObject({ dbFailed: 1, answerCheck: 'ok', deferred: 1 });
    expect(sent()).toEqual([CHECK, 'vid-marked-1']);
  });

  it('removes NUL from the saved reason', async () => {
    h.fetchRss.mockResolvedValue(['vid-bad']);
    setGemini((id) => (id === CHECK ? undefined : new HttpError(422, 'Gemini \0HTTP 422 \0body')));

    await poll();

    const reason = 'Gemini HTTP 422 body';
    expect(h.state.failureUpserts[0]).toEqual(['vid-bad', CHANNEL, reason, reason]);
  });

  it('saves the same values on a later failure of a video that has a marker (#358)', async () => {
    h.fetchRss.mockResolvedValue(['vid-marked']);
    mark(['vid-marked'], 2);
    setGemini((id) => (id === CHECK ? undefined : new HttpError(422, 'Gemini \0HTTP 422 \0body')));

    expect(await poll()).toMatchObject({ geminiFailed: 1, answerCheck: 'ok', dbFailed: 0 });

    // The video, the request's channel, and the reason without NUL for both the
    // insert and the update. `afterEach` checks the statement itself.
    const reason = 'Gemini HTTP 422 body';
    expect(h.state.failureUpserts).toEqual([['vid-marked', CHANNEL, reason, reason]]);
    expect(h.state.failureRows).toEqual([{ videoId: 'vid-marked', attempts: 3 }]);
  });

  it.each([
    ['the check fails', null, 'failed'],
    ['a marker cannot be saved', new Error('connection lost'), 'not-needed'],
  ])('still refreshes the cache for saved videos when it stops early because %s', async (_case, insertError, answerCheck) => {
    h.fetchRss.mockResolvedValue(['vid-good', 'vid-bad', 'vid-3']);
    h.state.insertError = insertError;
    setGemini((id) => (id === 'vid-good' ? undefined : UNUSABLE()));

    expect(await poll()).toMatchObject({
      ingestedIds: ['vid-good'],
      geminiFailed: 1,
      answerCheck,
      deferred: 1,
    });
    expect(h.revalidateTag.mock.calls).toEqual([['streams', 'max']]);
  });

  it.each([
    ['after a failure', [], { geminiFailed: 1, deferred: 1 }],
    ['before a retry', ['vid-1', 'vid-2'], { geminiFailed: 0, deferred: 2 }],
  ])('keeps processed and youtubeFailed when it stops early %s', async (_case, marked, counts) => {
    h.fetchRss.mockResolvedValue(['vid-1', 'vid-live', 'vid-2', 'vid-lost-1', 'vid-lost-2']);
    mark(marked);
    h.fetchDetails.mockResolvedValue({
      videos: [
        makeVideo('vid-1'),
        { ...makeVideo('vid-live'), durationMin: 0 },
        makeVideo('vid-2'),
      ],
      failedCount: 2,
    });
    setGemini(UNUSABLE);

    expect(await poll()).toMatchObject({
      answerCheck: 'failed',
      processed: 3,
      youtubeFailed: 2,
      skippedNotFinished: 1,
      ...counts,
    });
  });

  it('keeps the first quota reason, and counts the check too', async () => {
    h.fetchRss.mockResolvedValue(['vid-1', 'vid-2', 'vid-marked']);
    mark(['vid-marked']);
    setGemini((id) =>
      id === 'vid-1'
        ? new HttpError(429, 'Gemini HTTP 429', undefined, 'daily-quota')
        : new HttpError(429, 'Gemini HTTP 429', undefined, 'billing-depleted'),
    );

    expect(await poll()).toMatchObject({
      answerCheck: 'failed',
      geminiFailed: 2,
      quotaExhausted: 3,
      quotaReason: 'daily-quota',
    });
  });

  it('counts an invalid video, keeps its marker and continues', async () => {
    h.fetchRss.mockResolvedValue(['vid-invalid', 'vid-2']);
    mark(['vid-invalid', 'vid-2'], 2);
    h.fetchDetails.mockResolvedValue({
      // The longest title that can be saved has 512 characters.
      videos: [{ ...makeVideo('vid-invalid'), title: 'x'.repeat(513) }, makeVideo('vid-2')],
      failedCount: 0,
    });

    expect(await poll()).toMatchObject({
      invalid: 1,
      ingestedIds: ['vid-2'],
      geminiFailed: 0,
      dbFailed: 0,
      deferred: 0,
    });
    expect(h.state.failureRows).toEqual([{ videoId: 'vid-invalid', attempts: 2 }]);
    expect(h.state.failureUpserts).toHaveLength(0);
  });

  it('continues after a stream cannot be saved', async () => {
    h.fetchRss.mockResolvedValue(['vid-1', 'vid-2']);
    h.ingestStream.mockRejectedValueOnce(new Error('connection lost'));

    expect(await poll()).toMatchObject({
      dbFailed: 1,
      ingested: 1,
      ingestedIds: ['vid-2'],
      answerCheck: 'not-needed',
      deferred: 0,
    });
    expect(sent()).toEqual(['vid-1', 'vid-2']);
    expect(h.state.failureUpserts).toHaveLength(0);
  });

  it('puts new videos first when it picks 12, and again after videos.list', async () => {
    const marked = ids('marked', 12);
    const fresh = ids('new', 3);
    h.fetchRss.mockResolvedValue([...marked, ...fresh]);
    mark(marked);
    h.fetchDetails.mockImplementation(async (wanted: string[]) => ({
      videos: [...wanted].reverse().map(makeVideo),
      failedCount: 0,
    }));

    expect(await poll()).toMatchObject({ ingested: 12, deferred: 3 });

    expect(h.fetchDetails.mock.calls[0]?.[0]).toEqual([...fresh, ...marked.slice(0, 9)]);
    expect(sent()).toEqual([...fresh.toReversed(), CHECK, ...marked.slice(0, 9).toReversed()]);
  });

  it('says that the credits are gone after a 402, and marks no video (#645)', async () => {
    h.fetchRss.mockResolvedValue(['vid-1']);
    setGemini(() => new HttpError(402, 'Gemini HTTP 402'));

    expect(await poll()).toMatchObject({
      geminiFailed: 1,
      quotaExhausted: 1,
      quotaReason: 'billing-depleted',
      answerCheck: 'not-needed',
    });
    expect(h.state.failureUpserts).toEqual([]);
  });

  it('reports a hard quota limit in the check, but not as a failed video', async () => {
    h.fetchRss.mockResolvedValue(['vid-marked']);
    mark(['vid-marked'], 2);
    setGemini(() => new HttpError(429, 'Gemini HTTP 429', undefined, 'billing-depleted'));

    expect(await poll()).toMatchObject({
      answerCheck: 'failed',
      quotaExhausted: 1,
      quotaReason: 'billing-depleted',
      geminiFailed: 0,
      deferred: 1,
    });
    expect(h.state.failureRows).toEqual([{ videoId: 'vid-marked', attempts: 2 }]);
    expect(h.state.failureUpserts).toHaveLength(0);
  });

  it('keeps the marker if the stream cannot be saved', async () => {
    h.fetchRss.mockResolvedValue(['vid-marked']);
    mark(['vid-marked'], 2);
    h.ingestStream.mockRejectedValue(new Error('connection lost'));

    expect(await poll()).toMatchObject({ dbFailed: 1, ingested: 0, answerCheck: 'ok' });
    expect(h.state.failureRows).toEqual([{ videoId: 'vid-marked', attempts: 2 }]);
    expect(h.state.failureDeletes).toBe(0);
  });

  it('skips a saved video even if its marker could not be cleared', async () => {
    h.fetchRss.mockResolvedValue(['vid-marked']);
    mark(['vid-marked'], 4);
    h.state.deleteError = new Error('connection lost');

    expect(await poll()).toMatchObject({ ingested: 1 });
    expect(h.state.failureRows).toHaveLength(1);

    h.extract.mockClear();
    expect(await poll()).toMatchObject({
      skippedExisting: 1,
      skippedQuarantined: 0,
      answerCheck: 'not-needed',
    });
    expect(h.extract).not.toHaveBeenCalled();
  });

  it.each<[string, string[]]>([
    ['an empty feed', []],
    ['only saved videos', ['vid-saved']],
    ['only quarantined videos', ['vid-quarantined']],
    ['videos whose details could not be fetched', ['vid-unknown']],
  ])('includes answerCheck in the response for %s', async (_case, feed) => {
    h.fetchRss.mockResolvedValue(feed);
    h.state.existingRows = [{ id: 'vid-saved' }];
    mark(['vid-quarantined'], 5);
    h.fetchDetails.mockResolvedValue({ videos: [], failedCount: 1 });

    expect((await poll()).answerCheck).toBe('not-needed');
    expect(h.extract).not.toHaveBeenCalled();
  });
});
