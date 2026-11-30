import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { VideoDetails } from '@/ingestion/youtube';

vi.mock('server-only', () => ({}));

// Integration test for the poll endpoint: the database, the YouTube fetchers,
// and the Gemini extraction are mocked at their module boundaries so we exercise
// the full per-channel contract — auth → dedup → QUARANTINE GATE → hydrate →
// extract → failure-marker bookkeeping → upsert → revalidate — without a DB.
const h = vi.hoisted(() => {
  /** Per-test fixture rows + a log of the failure-marker writes the route makes. */
  const state = {
    hostRows: [] as Array<{ id: string }>,
    rosterRows: [] as Array<Record<string, string>>,
    existingRows: [] as Array<{ id: string }>,
    failureRows: [] as Array<{ videoId: string; attempts: number }>,
    failureUpserts: [] as Array<{ values: Record<string, unknown>; set: Record<string, unknown> }>,
    failureDeletes: 0,
  };

  // Drizzle tables expose their SQL name via the global `drizzle:Name` symbol,
  // which lets this fake dispatch fixtures by table without importing the schema
  // (hoisted mock factories run before imports).
  const tableName = (table: unknown): string =>
    (table as Record<symbol, string>)[Symbol.for('drizzle:Name')];

  // Only the selected columns, so a fixture can't supply one the route didn't ask for.
  const pick = (rows: Array<Record<string, string>>, columns: object) =>
    rows.map((row) => Object.fromEntries(Object.keys(columns).map((key) => [key, row[key]])));

  const db = {
    select: (columns: object) => ({
      from: (table: unknown) => {
        const name = tableName(table);
        if (name === 'talents') {
          // `.where().limit()` = the host lookup; a bare await = the roster.
          return {
            where: () => ({ limit: () => Promise.resolve(state.hostRows) }),
            // biome-ignore lint/suspicious/noThenProperty: deliberately thenable — Drizzle's own query builders are awaitable, and the route awaits this select directly.
            then: (onOk: (rows: unknown) => unknown, onErr: (error: unknown) => unknown) =>
              Promise.resolve(pick(state.rosterRows, columns)).then(onOk, onErr),
          };
        }
        const rows = name === 'streams' ? () => state.existingRows : () => state.failureRows;
        return { where: () => Promise.resolve(rows()) };
      },
    }),
    insert: () => ({
      values: (values: Record<string, unknown>) => ({
        onConflictDoUpdate: (config: { set: Record<string, unknown> }) => {
          state.failureUpserts.push({ values, set: config.set });
          return Promise.resolve();
        },
      }),
    }),
    delete: () => ({
      where: () => {
        state.failureDeletes += 1;
        return Promise.resolve();
      },
    }),
  };

  return {
    state,
    db,
    ingestStream: vi.fn(),
    revalidateTag: vi.fn(),
    fetchRss: vi.fn(),
    fetchDetails: vi.fn(),
    extract: vi.fn(),
  };
});

vi.mock('@/db/client', () => ({ db: h.db }));
vi.mock('@/db/ingest', () => ({ ingestStream: h.ingestStream }));
vi.mock('next/cache', () => ({ revalidateTag: h.revalidateTag }));
vi.mock('@/ingestion/youtube', () => ({
  fetchChannelRssVideoIds: h.fetchRss,
  fetchVideoDetails: h.fetchDetails,
}));
vi.mock('@/ingestion/extract', () => ({ extractStreamMetadata: h.extract }));

import { QUARANTINE_AFTER_ATTEMPTS } from '@/ingestion/quarantine';
import { HttpError } from '@/ingestion/retry';

import { POST } from './route';

const KEY = 'super-secret-ingest-key';
const CHANNEL = 'UCdn5BQ06XqgXoAxIhbqw5Rg';

const makeVideo = (id: string): VideoDetails => ({
  id,
  title: `Stream ${id}`,
  description: 'desc',
  channelTitle: 'Shiranui Flare Ch.',
  startedAt: '2026-06-10T11:00:00Z',
  durationMin: 95,
});

function makeRequest(body: unknown): Request {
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
  h.state.rosterRows = [{ id: 'flare', name: 'Shiranui Flare' }];
  h.state.existingRows = [];
  h.state.failureRows = [];
  h.state.failureUpserts = [];
  h.state.failureDeletes = 0;

  h.fetchDetails.mockImplementation(async (ids: string[]) => ids.map(makeVideo));
  h.extract.mockResolvedValue({ participantIds: ['flare'], tags: ['game'] });
  h.ingestStream.mockResolvedValue(undefined);
});

afterEach(() => {
  delete process.env.INGEST_API_KEY;
  delete process.env.YOUTUBE_API_KEY;
  delete process.env.GEMINI_API_KEY;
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
    expect(h.fetchDetails).toHaveBeenCalledWith(['vid-new'], 'yt-key');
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
    expect(h.revalidateTag).toHaveBeenCalledWith('streams', { expire: 0 });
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
    expect(h.state.failureUpserts[0].values).toMatchObject({
      videoId: 'vid-blocked',
      channelId: CHANNEL,
      reason: expect.stringContaining('PROHIBITED_CONTENT'),
    });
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

  it('leaves the marker alone when there was none and ingestion succeeds', async () => {
    h.fetchRss.mockResolvedValue(['vid-clean']);

    const summary = await (await POST(makeRequest({ channelId: CHANNEL }))).json();

    expect(summary.ingested).toBe(1);
    expect(h.state.failureDeletes).toBe(0);
  });
});

describe('POST /api/ingestion/poll — generation-mates in profile links (#336)', () => {
  it("loads each talent's Japanese name and generation, and removes them", async () => {
    h.state.hostRows = [{ id: 'host' }];
    h.state.rosterRows = [
      { id: 'host', name: 'Wendra Hollis', nameJp: 'ウェンドラ', generation: 'id_gen3' },
      { id: 'lumi', name: 'Lumira Tesk', nameJp: 'ルミラ・テスク', generation: 'id_gen3' },
      { id: 'quen', name: 'Quenby Orso', nameJp: 'クエンビー', generation: 'id_gen3' },
    ];
    const links = '\n• Twitter:   / abcxyz\n• Instagram:   / abcxyz\n';
    const description = `【ルミラ・テスク】${links}【Quenby Orso】${links}`;
    h.fetchRss.mockResolvedValue(['vid-links']);
    h.fetchDetails.mockResolvedValue([{ ...makeVideo('vid-links'), description }]);
    h.extract.mockResolvedValue({ participantIds: ['host', 'lumi', 'quen'], tags: ['game'] });

    await POST(makeRequest({ channelId: CHANNEL }));

    expect(h.ingestStream).toHaveBeenCalledWith(
      expect.objectContaining({ participantIds: ['host'], kind: 'solo' }),
    );
  });
});
