import { describe, expect, it, vi } from 'vitest';

import { TALENTS } from '@/data/hololive';
import { GeminiCallBudgetExceededError } from '@/ingestion/extract';
import { UnusableAnswerError } from '@/ingestion/quarantine';
import { HttpError } from '@/ingestion/retry';
import {
  type VideoDetails,
  YouTubeApiError,
  YouTubeCallBudgetExceededError,
} from '@/ingestion/youtube';

import type { OwnVideo } from './_phantom-mate-overlap';
import {
  decideFromList,
  fingerprint,
  type MateRepair,
  newRecord,
  parseMateRecord,
  parseVideoList,
  planMateRepairs,
  RULES_VERSION,
  recordId,
  type SavedStream,
} from './_repair-phantom-mates';
import { approvedChanges } from './_repair-phantom-mates-cli';
import {
  applyPlan,
  type DbClient,
  estimate,
  type PreviewInput,
  preview,
  readSelection,
  revertRun,
} from './_repair-phantom-mates-run';

const SANA = 'tsukumo-sana';
const KRONII = 'ouro-kronii';
const FAUNA = 'ceres-fauna';
const CHANNEL = TALENTS.find(({ id }) => id === KRONII)?.youtubeChannelId ?? '';
const ROSTER = TALENTS.map(({ id, name, nameJp, generation, youtubeChannelId }) => ({
  id,
  name,
  nameJp: nameJp ?? null,
  generation,
  channelId: youtubeChannelId ?? null,
}));

// An invented description, never a real one.
const FOOTER = [
  'Be kind',
  'Support holoCouncil:',
  'Tsukumo Sana',
  'https://twitter.com/tsukumosana',
  'See you!',
];

const saved = (n: number, change: Partial<SavedStream> = {}): SavedStream => ({
  id: `v${n}`,
  title: `【Skyrim】 Quest number ${n}`,
  description: null,
  hostId: KRONII,
  kind: 'collab',
  startedAt: new Date(Date.UTC(2023, 0, 1 + n * 7)).toISOString(),
  durationMin: 90,
  participantIds: [KRONII, SANA],
  ...change,
});
const details = (stream: SavedStream, change: Partial<VideoDetails> = {}): VideoDetails => ({
  id: stream.id,
  title: stream.title,
  description: [`Part of ${stream.id}`, ...FOOTER].join('\n'),
  channelId: CHANNEL,
  channelTitle: 'Kronii',
  startedAt: stream.startedAt,
  durationMin: 90,
  ...change,
});

const STREAMS = Array.from({ length: 8 }, (_, i) => saved(i));

/** A video on Sana's channel at the same time as video `n`. */
const own = (n: number, change: Partial<OwnVideo> = {}): OwnVideo => ({
  id: `own${n}`,
  hostId: SANA,
  participantIds: [SANA],
  title: 'Painting the stars',
  description: null,
  startedAt: saved(n).startedAt,
  durationMin: 90,
  ...change,
});

function run(change: Partial<PreviewInput> = {}, streams = STREAMS) {
  const ask = vi.fn(async (_video: VideoDetails, hostId: string) => [hostId]);
  const fetchBatch = vi.fn(async (ids: string[]) =>
    streams.filter(({ id }) => ids.includes(id)).map((stream) => details(stream)),
  );
  const input = { streams, roster: ROSTER, ownVideos: [], fetchBatch, ask, ...change };
  return { ask, fetchBatch, result: preview(input) };
}
const reasons = (decisions: Array<{ streamId: string; reason: string }>) =>
  Object.fromEntries(decisions.map(({ streamId, reason }) => [streamId, reason]));

describe('preview', () => {
  it('removes someone only after two answers without them', async () => {
    const { ask, fetchBatch, result } = run();
    const { decisions, stopped } = await result;
    expect(stopped).toBeNull();
    expect(new Set(decisions.map(({ reason }) => reason))).toEqual(new Set(['removed']));
    expect(ask).toHaveBeenCalledTimes(16);
    expect(fetchBatch).toHaveBeenCalledTimes(1);
  });

  it.each([1, 2])('keeps someone whom answer %i names', async (which) => {
    let calls = 0;
    const ask = async () => {
      calls += 1;
      return calls === which ? [KRONII, SANA] : [KRONII];
    };
    const { decisions } = await run({ ask }).result;
    expect(reasons(decisions).v0).toBe('gemini-names-them');
    expect(reasons(decisions).v1).toBe('removed');
  });

  it('does not ask Gemini when the title or the description already keeps them', async () => {
    const streams = [
      saved(0, { title: 'Minecraft with Sana' }),
      saved(1, { title: 'Council collab!' }),
      ...STREAMS.slice(2),
    ];
    const fetchBatch = async () =>
      streams.map((s) =>
        details(s, s.id === 'v2' ? { description: `Joining me:\n${FOOTER.join('\n')}` } : {}),
      );
    const { ask, result } = run({ fetchBatch }, streams);
    expect(reasons((await result).decisions)).toMatchObject({
      v0: 'title-names-them',
      v1: 'title-collab-word',
      v2: 'description-collab-word',
      v3: 'removed',
    });
    expect(ask.mock.calls.map(([video]) => video.id)).not.toContain('v0');
    expect(ask).toHaveBeenCalledTimes(10);
  });

  it('also reads the title and the description saved at ingestion', async () => {
    const streams = [
      saved(0, { title: 'Minecraft with Sana' }),
      saved(1, { description: 'Sana came over to play' }),
      ...STREAMS.slice(2),
    ];
    const fetchBatch = async () => streams.map((s) => details(s, { title: 'Skyrim' }));
    const { decisions } = await run({ fetchBatch }, streams).result;
    expect(reasons(decisions)).toMatchObject({
      v0: 'title-names-them',
      v1: 'description-names-them',
    });
  });

  it('keeps someone whose own video shows it, and then everyone, without asking Gemini', async () => {
    const streams = STREAMS.map((s) => ({ ...s, participantIds: [FAUNA, KRONII, SANA] }));
    const ownVideos = [own(0, { title: 'Skyrim with Kronii' }), own(1), own(2, { hostId: FAUNA })];
    const { ask, result } = run({ ownVideos }, streams);
    const { decisions } = await result;
    const of = (id: string, talent: string) =>
      decisions.find((d) => d.streamId === id && d.talentId === talent);
    expect(of('v0', SANA)).toMatchObject({ reason: 'overlap-names-host' });
    expect(of('v0', SANA)?.note).toContain('watch?v=own0');
    expect(of('v0', FAUNA)).toMatchObject({ reason: 'overlap-unclear' });
    expect(of('v0', FAUNA)?.note).toContain('ほかの同期の動画: ');
    // About something else: it changes nothing, but the owner sees it.
    expect(of('v1', SANA)).toMatchObject({ reason: 'removed' });
    expect(of('v1', SANA)?.note).toContain('watch?v=own1「Painting the stars」');
    expect(of('v2', SANA)?.note).not.toContain('own2');
    expect(of('v2', FAUNA)?.note).toContain('own2');
    expect(ask).toHaveBeenCalledTimes(14);
  });

  it.each([
    ['the start', '開始時刻が違う', {}, { startedAt: '2023-01-01T00:05:01.000Z' }],
    ['the start by 70 days', '開始時刻が違う', {}, { startedAt: '2023-03-12T00:00:00.000Z' }],
    ['no start on YouTube', '開始時刻がどちらかにない', {}, { startedAt: '' }],
    ['a longer one on YouTube', '長さが違う', { durationMin: 30 }, { durationMin: 180 }],
    ['a longer one saved', '長さが違う', { durationMin: 96 }, {}],
    ['no saved length', '長さがどちらかにない', { durationMin: 0 }, {}],
    ['no saved length at all', '長さがどちらかにない', { durationMin: null }, {}],
  ])('leaves everyone on a video with other times: %s', async (_, detail, ours, theirs) => {
    const streams = [
      saved(0, { participantIds: [FAUNA, KRONII, SANA], ...ours }),
      ...STREAMS.slice(1),
    ];
    const fetchBatch = async () => streams.map((s) => details(s, s.id === 'v0' ? theirs : {}));
    const { ask, result } = run({ fetchBatch }, streams);
    const { decisions } = await result;
    const mine = decisions.filter(({ streamId }) => streamId === 'v0');
    expect(mine).toHaveLength(2);
    for (const decision of mine) expect(decision).toMatchObject({ reason: 'times-differ', detail });
    expect(
      planMateRepairs(streams, decisions, new Map()).map(({ streamId }) => streamId),
    ).not.toContain('v0');
    expect(ask.mock.calls.map(([video]) => video.id)).not.toContain('v0');
    expect(reasons(decisions).v1).toBe('removed');
  });

  it('allows a few minutes, because lengths are rounded', async () => {
    const fetchBatch = async () =>
      STREAMS.map((s) =>
        details(s, {
          startedAt: new Date(Date.parse(s.startedAt) + 5 * 60_000).toISOString(),
          durationMin: 85,
        }),
      );
    const { decisions } = await run({ fetchBatch }).result;
    expect(new Set(decisions.map(({ reason }) => reason))).toEqual(new Set(['removed']));
  });

  it.each([
    ['only the saved start is', '2022-07-31T15:01:00.000Z', '2022-07-31T14:59:00.000Z'],
    ['only the start on YouTube is', '2022-07-31T14:59:00.000Z', '2022-07-31T15:01:00.000Z'],
  ])('needs both dates after the graduation: %s', async (_, ours, theirs) => {
    const title = 'Birthday stream';
    const streams = [
      saved(0, { startedAt: ours, title }),
      saved(1, { title }),
      ...STREAMS.slice(2),
    ];
    const fetchBatch = async () =>
      streams.map((s) => details(s, s.id === 'v0' ? { startedAt: theirs } : {}));
    const { decisions } = await run({ fetchBatch }, streams).result;
    expect(reasons(decisions)).toMatchObject({ v0: 'title-collab-word', v1: 'removed' });
  });

  it('never removes someone because their own video was about something else', async () => {
    const ownVideos = STREAMS.map((_, i) => own(i));
    const ask = async () => [KRONII, SANA];
    const { decisions } = await run({ ask, ownVideos }).result;
    expect(new Set(decisions.map(({ reason }) => reason))).toEqual(new Set(['gemini-names-them']));
  });

  it('reads a link to her video in the description that YouTube has now', async () => {
    const fetchBatch = async () =>
      STREAMS.map((s) => details(s, s.id === 'v0' ? { description: 'See own-video-1' } : {}));
    const ownVideos = [own(0, { id: 'own-video-1' })];
    const { decisions } = await run({ fetchBatch, ownVideos }).result;
    expect(reasons(decisions)).toMatchObject({ v0: 'overlap-same-event', v1: 'removed' });
  });

  it('has the ids that the description on YouTube links to, and none of its text (#663)', async () => {
    const description = `A quiet description\nhttps://youtu.be/own-video-1\n${FOOTER.join('\n')}`;
    const fetchBatch = async () =>
      STREAMS.map((s) => details(s, s.id === 'v0' ? { description } : {}));
    const { decisions, links } = await run({ fetchBatch }).result;
    const repairs = planMateRepairs(STREAMS, decisions, links);
    expect(repairs.map(({ linkedVideoIds }) => linkedVideoIds)).toEqual([
      ['own-video-1'],
      ...STREAMS.slice(1).map(() => []),
    ]);
    expect(JSON.stringify(repairs)).not.toContain('quiet');
  });

  it('keeps Mococo when a video of both, hosted by Fuwawa, names the host (#663)', async () => {
    const [SHIORI, FUWAWA, MOCOCO] = ['shiori-novella', 'fuwawa-abyssgard', 'mococo-abyssgard'];
    const channelId = ROSTER.find(({ id }) => id === SHIORI)?.channelId ?? '';
    const streams = STREAMS.map((s) => ({
      ...s,
      hostId: SHIORI,
      participantIds: [MOCOCO, SHIORI],
    }));
    const fetchBatch = async () =>
      streams.map((s) => details(s, { channelId, description: 'Hello' }));
    const theirs = { title: 'Skyrim with Shiori', hostId: FUWAWA };
    const ownVideos = [
      own(0, { ...theirs, participantIds: [FUWAWA, MOCOCO] }),
      own(1, { ...theirs, participantIds: [FUWAWA] }),
    ];
    const { decisions } = await run({ fetchBatch, ownVideos }, streams).result;
    expect(reasons(decisions)).toMatchObject({ v0: 'overlap-names-host', v1: 'removed' });
  });

  it('decides about every generation-mate separately', async () => {
    const streams = STREAMS.map((s) => ({ ...s, participantIds: [FAUNA, KRONII, SANA] }));
    const ask = async () => [KRONII, FAUNA];
    const { decisions } = await run({ ask }, streams).result;
    const of = (id: string) => decisions.filter(({ talentId }) => talentId === id);
    expect(of(FAUNA).every(({ reason }) => reason === 'gemini-names-them')).toBe(true);
    expect(of(SANA).every(({ reason }) => reason === 'removed')).toBe(true);
    expect(planMateRepairs(streams, decisions, new Map())[0].after).toEqual({
      hostId: KRONII,
      kind: 'collab',
      participantIds: [FAUNA, KRONII],
    });
  });

  it('leaves alone what is missing, unfinished, or from another channel', async () => {
    const fetchBatch = async () =>
      STREAMS.slice(1).map((s) =>
        details(s, s.id === 'v1' ? { channelId: 'UCx' } : s.id === 'v2' ? { durationMin: 0 } : {}),
      );
    const { decisions } = await run({ fetchBatch }).result;
    expect(reasons(decisions)).toMatchObject({
      v0: 'video-missing',
      v1: 'other-channel',
      v2: 'not-finished',
      v3: 'removed',
    });
  });

  it('does not compare with a video that another channel uploaded, at no extra cost', async () => {
    // Five videos of someone else have the same block, and this host's own have another.
    const fetchBatch = vi.fn(async () =>
      STREAMS.map((s, i) =>
        details(s, i > 0 && i < 6 ? { channelId: 'UCx' } : { description: FOOTER.join('\n') }),
      ),
    );
    const { ask, result } = run({ fetchBatch });
    expect(reasons((await result).decisions)).toMatchObject({
      v0: 'too-few-to-compare',
      v1: 'other-channel',
      v7: 'too-few-to-compare',
    });
    expect(fetchBatch).toHaveBeenCalledTimes(1);
    expect(ask).not.toHaveBeenCalled();
  });

  it('says which name in the title stopped it', async () => {
    const streams = [saved(0, { title: 'Skyrim | Matsuri' }), ...STREAMS.slice(1)];
    const { decisions } = await run({}, streams).result;
    expect(decisions[0]).toMatchObject({ reason: 'title-names-other', detail: 'Matsuri' });
  });

  it('says which word in a title or a description stopped it', async () => {
    const streams = [saved(0, { title: 'A collab' }), ...STREAMS.slice(1)];
    const fetchBatch = async () =>
      streams.map((s) => details(s, s.id === 'v1' ? { description: 'Secret plans together' } : {}));
    const { decisions } = await run({ fetchBatch }, streams).result;
    expect(decisions[0]).toMatchObject({ reason: 'title-collab-word', detail: 'collab' });
    expect(decisions[1]).toMatchObject({ reason: 'description-collab-word', detail: 'together' });
    expect(JSON.stringify(decisions)).not.toContain('Secret');
  });

  it('tells the owner which title word did not count for Sana, and asks Gemini twice', async () => {
    const streams = STREAMS.map((s) => ({
      ...s,
      title: '【MINECRAFT】 Digging',
      participantIds: [FAUNA, KRONII, SANA],
    }));
    const { ask, result } = run({}, streams);
    const { decisions } = await result;
    for (const { talentId, reason, note, detail } of decisions) {
      if (talentId === SANA)
        expect([reason, note]).toEqual(['removed', expect.stringContaining('「minecraft」')]);
      else expect([reason, detail]).toEqual(['title-collab-word', 'minecraft']);
    }
    expect(ask).toHaveBeenCalledTimes(16);
    expect(estimate(streams, ROSTER, []).geminiRequests).toBe(16);
  });

  it('leaves alone a video Gemini blocks or answers badly, in either run', async () => {
    let calls = 0;
    const ask = async () => {
      calls += 1;
      if (calls === 1) throw new HttpError(422, 'Gemini blocked the prompt');
      if (calls === 3) throw new UnusableAnswerError('not valid JSON');
      return [KRONII];
    };
    const { decisions, stopped } = await run({ ask }).result;
    expect(stopped).toBeNull();
    expect(reasons(decisions)).toMatchObject({
      v0: 'gemini-blocked',
      v1: 'gemini-blocked',
      v2: 'removed',
    });
  });

  it.each([
    ['without the host', ['unknown']],
    ['without the host, but with a real person', [FAUNA]],
    ['with an unknown id', [KRONII, 'unknown']],
  ])('takes an answer %s for no answer', async (_, answer) => {
    const ask = vi.fn(async () => answer);
    const { decisions } = await run({ ask }).result;
    expect(new Set(decisions.map(({ reason }) => reason))).toEqual(new Set(['gemini-bad-answer']));
    expect(ask).toHaveBeenCalledTimes(8);
  });

  it('does not ask about a description that the prompt would cut', async () => {
    const long = `${details(STREAMS[0]).description}\n${'word '.repeat(800)}`;
    const fetchBatch = async () =>
      STREAMS.map((s) => details(s, s.id === 'v0' ? { description: long } : {}));
    const { ask, result } = run({ fetchBatch });
    expect(reasons((await result).decisions)).toMatchObject({
      v0: 'description-too-long',
      v1: 'removed',
    });
    expect(ask).toHaveBeenCalledTimes(14);
  });

  it('never repeats what a failed response said', async () => {
    const ask = async () => {
      throw new HttpError(503, 'body with a secret');
    };
    expect((await run({ ask }).result).stopped).not.toContain('secret');
  });

  it.each([
    ['its limit', new GeminiCallBudgetExceededError(3)],
    ['spent credits', new HttpError(402, 'payment required')],
    ['a spent quota', new HttpError(429, 'per day', undefined, 'daily-quota')],
  ])('stops at %s, and marks everyone it did not finish', async (_, error) => {
    let calls = 0;
    const ask = vi.fn(async () => {
      calls += 1;
      if (calls > 3) throw error;
      return [KRONII];
    });
    const { decisions, stopped } = await run({ ask }).result;
    expect(stopped).not.toBeNull();
    expect(ask).toHaveBeenCalledTimes(4);
    expect(decisions).toHaveLength(8);
    expect(reasons(decisions)).toMatchObject({ v0: 'removed', v1: 'stopped', v7: 'stopped' });
  });

  it('stops when Gemini keeps failing, but not after one failure', async () => {
    const down = vi.fn(async () => {
      throw new HttpError(503, 'down');
    });
    const { decisions, stopped } = await run({ ask: down }).result;
    expect(stopped).toContain('3 times in a row');
    expect(down).toHaveBeenCalledTimes(3);
    expect(reasons(decisions)).toMatchObject({ v2: 'gemini-failed', v3: 'stopped' });
  });

  it.each([
    ['its limit', new YouTubeCallBudgetExceededError(1)],
    ['a spent quota', new YouTubeApiError(403, 'quotaExceeded', false, 'daily-quota')],
  ])('stops at %s of YouTube, and then asks Gemini nothing', async (_, error) => {
    const streams = Array.from({ length: 60 }, (_, i) => saved(i));
    const fetchBatch = vi
      .fn(async () => streams.slice(0, 50).map((s) => details(s)))
      .mockImplementationOnce(async () => streams.slice(0, 50).map((s) => details(s)))
      .mockRejectedValueOnce(error);
    const { ask, result } = run({ fetchBatch }, streams);
    const { decisions, stopped } = await result;
    expect(stopped).not.toBeNull();
    expect(ask).not.toHaveBeenCalled();
    expect(new Set(decisions.map(({ reason }) => reason))).toEqual(new Set(['stopped']));
  });

  it('goes on after another YouTube failure, with that batch unclear', async () => {
    const streams = Array.from({ length: 58 }, (_, i) => saved(i));
    const fetchBatch = vi
      .fn(async (ids: string[]) =>
        streams.filter(({ id }) => ids.includes(id)).map((s) => details(s)),
      )
      .mockRejectedValueOnce(new YouTubeApiError(500, 'down', true));
    const { decisions, stopped } = await run({ fetchBatch }, streams).result;
    expect(stopped).toBeNull();
    expect(reasons(decisions)).toMatchObject({ v0: 'youtube-failed', v57: 'removed' });
  });
});

describe('estimate', () => {
  it('counts without asking anyone, and leaves out what the title already decides', () => {
    const streams = [...STREAMS, saved(8, { title: 'Collab' }), saved(9, { hostId: 'gawr-gura' })];
    expect(estimate(streams, ROSTER, [])).toEqual({
      videos: 10,
      withMates: 9,
      people: 9,
      youtubeUnits: 1,
      geminiRequests: 16,
    });
  });

  it('leaves out a video that her own one already decides', () => {
    expect(estimate(STREAMS, ROSTER, [own(0, { title: 'Skyrim with Kronii' })])).toMatchObject({
      people: 8,
      geminiRequests: 14,
    });
    // One about something else saves nothing.
    expect(estimate(STREAMS, ROSTER, [own(0)]).geminiRequests).toBe(16);
  });
});

// ---- The database -------------------------------------------------------------------

type Row = SavedStream;

type DbRow = Row & { xmin: string };

/**
 * Just enough of Postgres: the statements the tool sends, transaction numbers and a
 * rollback. `onSql` runs before each statement, to act as someone else or to fail.
 */
function fakeDb(
  rows: Row[],
  onSql: (sql: string, live: DbRow[]) => void = () => undefined,
  ownVideos: OwnVideo[] = [],
) {
  let live: DbRow[] = rows.map((row) => ({ ...structuredClone(row), xmin: '7' }));
  let snapshot = structuredClone(live);
  let readOnly = false;
  // Past 32 bits, because `xmin` only has the low ones.
  let transaction = BigInt(2 ** 32 + 100);
  const log: string[] = [];
  const client: DbClient = {
    async query(sql, params = []) {
      log.push(sql.replace(/\s+/g, ' ').trim());
      onSql(sql, live);
      if (sql.startsWith('BEGIN')) {
        readOnly = sql.includes('READ ONLY');
        transaction += BigInt(1);
        snapshot = structuredClone(live);
      } else if (sql === 'ROLLBACK') live = structuredClone(snapshot);
      else if (sql === 'COMMIT') snapshot = structuredClone(live);
      else if (sql.includes('current_database')) {
        return { rows: [{ db: 'app', streams: '1', participants: '2' }] };
      } else if (sql.includes('pg_current_xact_id')) {
        return { rows: [{ id: String(transaction) }] };
      } else if (/^\s*(UPDATE|DELETE|INSERT)/.test(sql)) {
        if (readOnly) throw new Error('cannot write in a read-only transaction');
        const row = live.find(({ id }) => id === params[0]);
        if (!row) return { rows: [], rowCount: 0 };
        const before = row.participantIds.length;
        if (sql.startsWith('UPDATE')) {
          row.kind = params[1] as Row['kind'];
          row.xmin = String(BigInt.asUintN(32, transaction));
        } else if (sql.startsWith('DELETE')) {
          const gone = params[1] as string[];
          row.participantIds = row.participantIds.filter((id) => !gone.includes(id));
          return { rows: [], rowCount: before - row.participantIds.length };
        } else row.participantIds = [...row.participantIds, ...(params[1] as string[])].sort();
      } else if (sql.includes('FROM talents')) {
        return { rows: ROSTER };
      } else if (sql.includes('FROM streams o')) {
        const [mates, , , owners] = params as string[][];
        const isRead = ({ hostId, participantIds }: OwnVideo) =>
          mates.includes(hostId) ||
          (owners.includes(hostId) &&
            participantIds.some((id) => mates.includes(id) && owners.includes(id)));
        return { rows: ownVideos.filter(isRead) };
      } else if (sql.includes('FROM streams s')) {
        const ids = params[0] as string[];
        const found = structuredClone(live.filter(({ id }) => ids.includes(id)));
        // pg gives a Date.
        return { rows: found.map((row) => ({ ...row, startedAt: new Date(row.startedAt) })) };
      }
      return { rows: [], rowCount: 0 };
    },
  };
  const now = (): Row[] => live.map(({ xmin: _, ...row }) => row);
  return { client, log, now, live: () => live };
}

const CHECK = { checkOverlap: true };

describe('applyPlan and revertRun', () => {
  const TABLES = fingerprint('app|1|2');
  const rows: Row[] = [
    {
      id: 'v1',
      title: 'A',
      description: 'An invented text',
      startedAt: '2022-08-01T03:00:00.000Z',
      durationMin: 90,
      hostId: KRONII,
      kind: 'collab',
      participantIds: [KRONII, SANA],
    },
    {
      id: 'v2',
      title: 'B',
      description: null,
      startedAt: '2022-08-02T03:00:00.000Z',
      durationMin: 90,
      hostId: KRONII,
      kind: 'collab',
      participantIds: [FAUNA, KRONII, SANA],
    },
  ];
  const plan = planMateRepairs(
    rows.map((row) => ({ ...saved(0), ...row })),
    rows.map(({ id }) => ({
      streamId: id,
      title: '',
      startedAt: '',
      hostId: KRONII,
      talentId: SANA,
      reason: 'removed' as const,
      note: '',
    })),
    new Map(rows.map(({ id }) => [id, []])),
  );
  const nothing = () => undefined;
  /** Apply, and return what the run's file would have. */
  async function apply(db: ReturnType<typeof fakeDb>) {
    let transaction = '';
    const repairs = await applyPlan(
      db.client,
      plan,
      TABLES,
      (_, id) => {
        transaction = id;
      },
      CHECK,
    );
    return { repairs, transaction, tables: TABLES };
  }

  it('writes the plan, leaves its file first, and puts everything back', async () => {
    const db = fakeDb(rows);
    const files: MateRepair[][] = [];
    let transaction = '';
    const repairs = await applyPlan(
      db.client,
      plan,
      TABLES,
      (written, id) => {
        expect(db.now()).toEqual(rows);
        files.push(written);
        transaction = id;
      },
      CHECK,
    );
    expect(files).toEqual([repairs]);
    expect(db.now()).toMatchObject([
      { kind: 'solo', participantIds: [KRONII] },
      { kind: 'collab', participantIds: [FAUNA, KRONII] },
    ]);

    const run = { repairs, transaction, tables: TABLES };
    const shown = await revertRun(db.client, run, false, () => {
      throw new Error('a dry run writes no file');
    });
    expect(shown.reverts).toHaveLength(2);
    expect(db.now()).not.toEqual(rows);

    await revertRun(db.client, run, true, nothing);
    expect(db.now()).toEqual(rows);
    // The way back works once: what came after it isn't this run's any more.
    expect((await revertRun(db.client, run, true, nothing)).reverts).toEqual([]);
  });

  it('locks the videos and their participants, fully, before it reads them', async () => {
    const db = fakeDb(rows);
    await apply(db);
    const at = (part: string) => db.log.findIndex((sql) => sql.includes(part));
    expect(db.log.some((sql) => sql.includes('NO KEY UPDATE'))).toBe(false);
    expect(at('FROM streams WHERE id = ANY($1::text[]) ORDER BY id FOR UPDATE')).toBeGreaterThan(0);
    expect(db.log[at('FROM stream_participants WHERE')]).toContain('FOR UPDATE');
    expect(at('FROM stream_participants WHERE')).toBeLessThan(at('FROM streams s'));
  });

  it('does nothing the second time', async () => {
    const db = fakeDb(rows);
    await apply(db);
    const save = vi.fn();
    expect(await applyPlan(db.client, plan, TABLES, save, CHECK)).toEqual([]);
    expect(save).not.toHaveBeenCalled();
  });

  it.each([
    ['a title', { title: 'New' }],
    ['the saved description', { description: 'Sana joined me' }],
    ['the participants', { participantIds: [KRONII, SANA, 'irys'] }],
    ['the kind', { kind: 'solo' as const }],
    ['the host', { hostId: FAUNA }],
    ['the start', { startedAt: '2022-07-31T03:00:00.000Z' }],
    ['the length (#663)', { durationMin: 91 }],
  ])('writes nothing at all when %s changed on one video', async (_, change) => {
    const now = [rows[0], { ...rows[1], ...change }];
    const db = fakeDb(now);
    const save = vi.fn();
    await expect(applyPlan(db.client, plan, TABLES, save, CHECK)).rejects.toThrow('v2');
    expect(db.now()).toEqual(now);
    expect(save).not.toHaveBeenCalled();
  });

  describe("the mates' own videos, read again before the first write", () => {
    const START = Date.parse(rows[1].startedAt);
    const hers = (minutes: number, change: Partial<OwnVideo> = {}): OwnVideo => ({
      id: 'hers-video1',
      hostId: SANA,
      participantIds: [SANA],
      title: 'Painting with Kronii',
      description: null,
      startedAt: new Date(START + minutes * 60_000 + 7000).toISOString(),
      durationMin: 60,
      ...change,
    });
    // 03:00 sharp would be read as an uncertain start.
    const at = (durationMin: number) =>
      rows.map((row) => ({
        ...row,
        startedAt: row.startedAt.replace(':00.000Z', ':05.000Z'),
        durationMin,
      }));
    const planned = plan.map((repair, i) => ({
      ...repair,
      startedAt: at(60)[i].startedAt,
      durationMin: 60,
    }));
    const run = (
      db: ReturnType<typeof fakeDb>,
      save = vi.fn(),
      checkOverlap = true,
      repairs: MateRepair[] = planned,
    ) => applyPlan(db.client, repairs, TABLES, save, { checkOverlap });

    it('refuses everything when hers was saved since', async () => {
      expect(await run(fakeDb(at(60)))).toHaveLength(2);

      const db = fakeDb(at(60), undefined, [hers(10)]);
      const save = vi.fn();
      await expect(run(db, save)).rejects.toThrow(/On 1 video.*v2.*another preview/);
      expect(save).not.toHaveBeenCalled();
      expect(db.now()).toEqual(at(60));
      expect(db.log.some((sql) => /^(UPDATE|DELETE)/.test(sql))).toBe(false);
      // Read after the lock, or it could still change.
      const first = (part: string) => db.log.findIndex((sql) => sql.includes(part));
      expect(first('FROM streams o')).toBeGreaterThan(first('FOR UPDATE'));
    });

    it('also refuses when nobody can tell, or when it is about another mate', async () => {
      const unclear = hers(10, { title: 'A secret collab' });
      await expect(run(fakeDb(at(60), undefined, [unclear]))).rejects.toThrow('v2');
      const other = hers(10, { hostId: FAUNA });
      await expect(run(fakeDb(at(60), undefined, [other]))).rejects.toThrow('v2');
      const unrelated = hers(10, { title: 'Painting' });
      expect(await run(fakeDb(at(60), undefined, [unrelated]))).toHaveLength(2);
    });

    it('looks once more before the commit, and rolls everything back', async () => {
      const ownVideos: OwnVideo[] = [];
      // Another job saves her video after the first look.
      const db = fakeDb(
        at(60),
        (sql) => {
          if (sql.startsWith('DELETE') && ownVideos.length === 0) ownVideos.push(hers(10));
        },
        ownVideos,
      );
      await expect(run(db)).rejects.toThrow(/v2.*another preview/);
      expect(db.now()).toEqual(at(60));
      expect(db.log).not.toContain('COMMIT');
      expect(db.log.at(-1)).toBe('ROLLBACK');
    });

    it("refuses one that only YouTube's description linked to, at the preview (#663)", async () => {
      const video = hers(10, { title: 'Painting' });
      const linked = planned.map((repair) =>
        repair.streamId === 'v2' ? { ...repair, linkedVideoIds: [video.id] } : repair,
      );
      // Without the link it is about something else.
      expect(await run(fakeDb(at(60), undefined, [video]))).toHaveLength(2);

      const db = fakeDb(at(60), undefined, [video]);
      const save = vi.fn();
      await expect(run(db, save, true, linked)).rejects.toThrow(/On 1 video.*v2/);
      expect(save).not.toHaveBeenCalled();
      expect(db.now()).toEqual(at(60));
    });

    it('refuses to take Mococo off when a video of both names the host (#663)', async () => {
      const [SHIORI, FUWAWA, MOCOCO] = ['shiori-novella', 'fuwawa-abyssgard', 'mococo-abyssgard'];
      // Mococo is the only mate on it, and the video of both has Fuwawa as its host.
      const row: Row = { ...at(60)[1], hostId: SHIORI, participantIds: [MOCOCO, SHIORI] };
      const about = { streamId: row.id, title: row.title, startedAt: row.startedAt };
      const repairs = planMateRepairs(
        [row],
        [{ ...about, hostId: SHIORI, talentId: MOCOCO, reason: 'removed', note: '' }],
        new Map([[row.id, []]]),
      );
      const joint = hers(10, {
        title: 'Painting with Shiori',
        hostId: FUWAWA,
        participantIds: [FUWAWA, MOCOCO],
      });
      const db = fakeDb([row], undefined, [joint]);
      await expect(run(db, vi.fn(), true, repairs)).rejects.toThrow(/On 1 video.*v2/);
      expect(db.now()).toEqual([row]);
      // Fuwawa alone says nothing about Mococo.
      const solo = fakeDb([row], undefined, [{ ...joint, participantIds: [FUWAWA] }]);
      expect(await run(solo, vi.fn(), true, repairs)).toHaveLength(1);
    });

    it("does not ask for a plan from the owner's list", async () => {
      const db = fakeDb(at(60), undefined, [hers(10)]);
      expect(await run(db, vi.fn(), false)).toHaveLength(2);
      expect(db.log.some((sql) => sql.includes('FROM streams o'))).toBe(false);
    });
  });

  it('writes nothing when a video is gone, or a part was already applied', async () => {
    await expect(apply(fakeDb([rows[0]]))).rejects.toThrow('v2');
    await expect(apply(fakeDb([{ ...rows[0], ...plan[0].after }, rows[1]]))).rejects.toThrow('v1');
  });

  it('writes nothing to other tables with the same rows', async () => {
    const db = fakeDb(rows);
    await expect(applyPlan(db.client, plan, 'other', nothing, CHECK)).rejects.toThrow(
      'other tables',
    );
    const run = { repairs: plan, transaction: '1', tables: 'other' };
    await expect(revertRun(db.client, run, true, nothing)).rejects.toThrow('other tables');
    expect(db.now()).toEqual(rows);
  });

  it('rolls everything back when a write fails, or the result is not as planned', async () => {
    const failing = fakeDb(rows, (sql) => {
      if (sql.startsWith('DELETE')) throw new Error('database failure');
    });
    await expect(apply(failing)).rejects.toThrow('failure');
    expect(failing.now()).toEqual(rows);

    // Someone joins a video between the read and the write.
    const joined = fakeDb(rows, (sql, live) => {
      if (sql.startsWith('DELETE')) live[0].participantIds = [FAUNA, KRONII, SANA];
    });
    await expect(apply(joined)).rejects.toThrow('not what was planned');
    expect(joined.log).not.toContain('COMMIT');
  });

  it('does not revert a run that was never committed, even if the videos look the same', async () => {
    let transaction = '';
    const db = fakeDb(rows, (sql) => {
      if (sql === 'COMMIT' && transaction !== '') throw new Error('lost');
    });
    const failed = applyPlan(
      db.client,
      plan,
      TABLES,
      (_, id) => {
        transaction = id;
      },
      CHECK,
    );
    await expect(failed).rejects.toThrow('lost');
    // Later, someone else corrects both videos in the same way.
    for (const row of db.live()) {
      row.participantIds = row.participantIds.filter((id) => id !== SANA);
      row.kind = row.participantIds.length > 1 ? 'collab' : 'solo';
      row.xmin = '999';
    }
    const run = { repairs: plan, transaction, tables: TABLES };
    const { reverts, skipped } = await revertRun(db.client, run, false, nothing);
    expect(reverts).toEqual([]);
    expect(skipped).toEqual(['v1', 'v2']);
  });

  it('puts back a run whose file has no start of the videos yet', async () => {
    const db = fakeDb(rows);
    const run = await apply(db);
    const repairs = run.repairs.map(({ startedAt: _, ...old }) => old);
    expect((await revertRun(db.client, { ...run, repairs }, true, nothing)).reverts).toHaveLength(
      2,
    );
    expect(db.now()).toEqual(rows);
  });

  // As the runs before this wrote them, key for key: with and without the start (#663).
  it.each([
    ['rules 4', 4, {}],
    ['rules 7', 7, { startedAt: '2022-08-01T03:00:00.000Z' }],
  ])('puts back a run from its old file, %s', async (_, rules, start) => {
    const after = { hostId: KRONII, kind: 'solo' as const, participantIds: [KRONII] };
    const db = fakeDb([{ ...rows[0], ...after }]);
    db.live()[0].xmin = '42';
    const old = {
      tool: 'repair-phantom-mates' as const,
      rules,
      id: '',
      mode: 'apply' as const,
      complete: true,
      target: 'here',
      tables: TABLES,
      createdAt: '2026-12-28T00:00:00.000Z',
      transaction: '42',
      source: 'plan.json',
      repairs: [
        {
          streamId: 'v1',
          title: 'A',
          ...start,
          before: { hostId: KRONII, kind: 'collab' as const, participantIds: [KRONII, SANA] },
          after,
          added: [],
          removed: [SANA],
          descriptionHash: '0123456789abcdef',
        },
      ],
      decisions: [],
    };
    const text = JSON.stringify({ ...old, id: recordId(old) });
    const applied = parseMateRecord(text, 'apply', 'here');
    const run = { ...applied, transaction: applied.transaction as string };
    const { reverts, skipped } = await revertRun(db.client, run, true, nothing);
    expect([reverts.length, skipped]).toEqual([1, []]);
    expect(db.now()).toEqual([rows[0]]);
    // The same change as a plan is refused.
    const plan = { ...old, mode: 'preview' as const };
    const asPlan = JSON.stringify({ ...plan, id: recordId(plan) });
    expect(() => parseMateRecord(asPlan, 'preview', 'here')).toThrow(
      'made with other rules. Do another preview',
    );
  });

  it('puts back only what nobody wrote since', async () => {
    const db = fakeDb(rows);
    const run = await apply(db);
    db.live()[1].xmin = '999';
    const { reverts, skipped } = await revertRun(db.client, run, true, nothing);
    expect(reverts.map(({ streamId }) => streamId)).toEqual(['v1']);
    expect(skipped).toEqual(['v2']);
    expect(db.now()[1].participantIds).toEqual([FAUNA, KRONII]);
  });
});

describe("a plan from the owner's list", () => {
  const TABLES = fingerprint('app|1|2');
  const ids = ['aaaaaaaaaa1', 'aaaaaaaaaa2', 'aaaaaaaaaa3'];
  const rows: Row[] = [
    saved(0, { id: ids[0] }),
    saved(1, { id: ids[1], hostId: 'gigi-murin', participantIds: [FAUNA, 'gigi-murin', SANA] }),
    saved(2, { id: ids[2] }),
  ];
  const { decisions } = decideFromList(parseVideoList(ids.join('\n')), rows);
  const content = {
    complete: true,
    target: 'here',
    tables: TABLES,
    createdAt: '',
    transaction: null,
    source: 'list.txt',
  };
  const plan = JSON.stringify(
    newRecord({
      ...content,
      mode: 'preview',
      repairs: planMateRepairs(rows, decisions, new Map()),
      decisions,
    }),
  );
  const approved = (veto?: string) =>
    approvedChanges(
      { apply: 'plan', veto: veto && 'veto', number: JSON.parse(plan).id },
      'here',
      (path) => (path === 'plan' ? plan : (veto ?? '')),
    ).repairs;

  // A run with older rules can always be undone.
  it.each([
    RULES_VERSION,
    5,
    4,
  ])('is applied and undone through its files, rules %i', async (rules) => {
    const db = fakeDb(rows);
    let file = '';
    await applyPlan(
      db.client,
      approved(`${ids[2]} # stays`),
      TABLES,
      (repairs, transaction) => {
        const run = { ...content, mode: 'apply' as const, repairs, transaction, decisions: [] };
        file = JSON.stringify(newRecord({ ...run, ...{ rules } }));
      },
      { checkOverlap: false },
    );
    expect(db.now()).toEqual([
      { ...rows[0], kind: 'solo', participantIds: [KRONII] },
      { ...rows[1], participantIds: [FAUNA, 'gigi-murin'] },
      rows[2],
    ]);

    const applied = parseMateRecord(file, 'apply', 'here');
    expect(applied.rules).toBe(rules);
    const run = { ...applied, transaction: applied.transaction as string };
    const { reverts, skipped } = await revertRun(db.client, run, true, () => undefined);
    expect([reverts.length, skipped]).toEqual([2, []]);
    expect(db.now()).toEqual(rows);
  });

  it.each([
    ['its start', { startedAt: '2022-07-01T00:00:00.000Z' }],
    ['its length (#663)', { durationMin: 91 }],
  ])('writes nothing when a video changed since: %s', async (_, change) => {
    const now = [rows[0], { ...rows[1], ...change }, rows[2]];
    const db = fakeDb(now);
    await expect(
      applyPlan(db.client, approved(), TABLES, () => undefined, { checkOverlap: false }),
    ).rejects.toThrow(ids[1]);
    expect(db.now()).toEqual(now);
  });
});

describe('readSelection', () => {
  it('reads in a read-only transaction, by the day in Japan, without the shared channel', async () => {
    const calls: Array<[string, unknown[] | undefined]> = [];
    const client: DbClient = {
      async query(sql, params) {
        calls.push([sql, params]);
        if (sql.includes('FROM talents')) return { rows: ROSTER };
        if (sql.includes('current_database')) return { rows: [{ db: 'app' }] };
        if (sql.includes('FROM streams')) {
          return { rows: [{ ...saved(1), startedAt: new Date(saved(1).startedAt) }] };
        }
        return { rows: [] };
      },
    };
    const { streams } = await readSelection(client, { talentId: SANA, from: '2022-08-01' });
    expect(streams).toEqual([saved(1)]);
    expect(calls[0][0]).toContain('READ ONLY');
    expect(calls.at(-1)?.[0]).toBe('ROLLBACK');
    expect(calls[2][1]).toEqual([
      SANA,
      ['fuwawa-abyssgard', 'mococo-abyssgard'],
      '2022-08-01T00:00:00+09:00',
      [],
      null,
    ]);
    // With the owner's list: those videos too, and the shared channel's.
    calls.length = 0;
    await readSelection(client, { talentId: SANA, from: '2022-07-31', listed: ['v1'] });
    expect(calls[0][0]).toContain('READ ONLY');
    expect(calls[2][1]).toEqual([SANA, [], '2022-07-31T00:00:00+09:00', ['v1'], null]);
    expect(calls.some(([sql]) => sql.includes('FROM streams o'))).toBe(false);
    await expect(readSelection(client, { talentId: 'nobody', from: '2022-08-01' })).rejects.toThrow(
      'nobody',
    );
  });

  it('ends after the last day in Japan, and reads all their own videos in one query', async () => {
    const calls: Array<[string, unknown[]]> = [];
    const streams = STREAMS.map((s) => ({ ...s, participantIds: [FAUNA, KRONII, SANA] }));
    const client: DbClient = {
      async query(sql, params = []) {
        calls.push([sql, params]);
        if (sql.includes('FROM talents')) return { rows: ROSTER };
        if (sql.includes('current_database')) return { rows: [{ db: 'app' }] };
        if (sql.includes('FROM streams o')) {
          return { rows: [{ ...own(0), startedAt: new Date(own(0).startedAt) }] };
        }
        if (sql.includes('FROM streams s')) return { rows: streams };
        return { rows: [] };
      },
    };
    const window = { talentId: SANA, from: '2021-08-22', to: '2022-07-31' };
    const found = await readSelection(client, window);
    expect(found.ownVideos).toEqual([own(0)]);
    const main = calls.find(([sql]) => sql.includes('FROM streams s'));
    expect(main?.[0]).toContain('s.started_at < $5');
    expect(main?.[1][2]).toBe('2021-08-22T00:00:00+09:00');
    expect(main?.[1][4]).toBe('2022-07-31T15:00:00.000Z');
    const theirs = calls.filter(([sql]) => sql.includes('FROM streams o'));
    expect(theirs).toHaveLength(1);
    // Only those who can be removed, 65 days around the first and the last video.
    expect(theirs[0][1]).toEqual([
      [FAUNA, SANA],
      '2022-10-28T00:00:00.000Z',
      '2023-04-25T00:00:00.000Z',
      ['fuwawa-abyssgard', 'mococo-abyssgard'],
    ]);
    // A video of both owners of the shared channel, when only its second one is a mate.
    expect(theirs[0][0].replace(/\s+/g, ' ')).toContain(
      'OR (o.host_id = ANY($4::text[]) AND EXISTS (',
    );
    expect(calls[0][0]).toContain('READ ONLY');
    expect(calls.at(-1)?.[0]).toBe('ROLLBACK');
  });
});
