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

import { type MateRepair, planMateRepairs, type SavedStream } from './_repair-phantom-mates';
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
const FOOTER = ['Channel links', 'Support them:', 'Tsukumo Sana', '@tsukumosana', 'See you!'];

const saved = (n: number, change: Partial<SavedStream> = {}): SavedStream => ({
  id: `v${n}`,
  title: `【Minecraft】 Building number ${n}`,
  description: null,
  hostId: KRONII,
  kind: 'collab',
  startedAt: new Date(Date.UTC(2023, 0, 1 + n * 7)).toISOString(),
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

function run(change: Partial<PreviewInput> = {}, streams = STREAMS) {
  const ask = vi.fn(async (_video: VideoDetails, hostId: string) => [hostId]);
  const fetchBatch = vi.fn(async (ids: string[]) =>
    streams.filter(({ id }) => ids.includes(id)).map((stream) => details(stream)),
  );
  const input = { streams, roster: ROSTER, fetchBatch, ask, ...change };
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
    const fetchBatch = async () => streams.map((s) => details(s, { title: 'Minecraft' }));
    const { decisions } = await run({ fetchBatch }, streams).result;
    expect(reasons(decisions)).toMatchObject({
      v0: 'title-names-them',
      v1: 'description-names-them',
    });
  });

  it('decides about every generation-mate separately', async () => {
    const streams = STREAMS.map((s) => ({ ...s, participantIds: [FAUNA, KRONII, SANA] }));
    const ask = async () => [KRONII, FAUNA];
    const { decisions } = await run({ ask }, streams).result;
    const of = (id: string) => decisions.filter(({ talentId }) => talentId === id);
    expect(of(FAUNA).every(({ reason }) => reason === 'gemini-names-them')).toBe(true);
    expect(of(SANA).every(({ reason }) => reason === 'removed')).toBe(true);
    expect(planMateRepairs(streams, decisions)[0].after).toEqual({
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
    ['its limit', new GeminiCallBudgetExceededError(3)],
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
    expect(estimate(streams, ROSTER)).toEqual({
      videos: 10,
      withMates: 9,
      people: 9,
      youtubeUnits: 1,
      geminiRequests: 16,
    });
  });
});

// ---- The database -------------------------------------------------------------------

type Row = Pick<SavedStream, 'id' | 'title' | 'hostId' | 'kind' | 'participantIds'>;

/** Just enough of Postgres: the statements the tool sends, with a rollback. */
function fakeDb(rows: Row[], fail?: RegExp) {
  let live = structuredClone(rows);
  let snapshot = structuredClone(rows);
  let readOnly = false;
  const log: string[] = [];
  const client: DbClient = {
    async query(sql, params = []) {
      log.push(sql.trim().split(/\s+/).slice(0, 2).join(' '));
      if (fail?.test(sql)) throw new Error('database failure');
      if (sql.startsWith('BEGIN')) {
        readOnly = sql.includes('READ ONLY');
        snapshot = structuredClone(live);
      } else if (sql === 'ROLLBACK') live = snapshot;
      else if (sql === 'COMMIT') snapshot = structuredClone(live);
      else if (/^\s*(UPDATE|DELETE|INSERT)/.test(sql)) {
        if (readOnly) throw new Error('cannot write in a read-only transaction');
        const row = live.find(({ id }) => id === params[0]);
        if (!row) return { rows: [], rowCount: 0 };
        const before = row.participantIds.length;
        if (sql.startsWith('UPDATE')) row.kind = params[1] as Row['kind'];
        else if (sql.startsWith('DELETE')) {
          const gone = params[1] as string[];
          row.participantIds = row.participantIds.filter((id) => !gone.includes(id));
          return { rows: [], rowCount: before - row.participantIds.length };
        } else row.participantIds = [...row.participantIds, ...(params[1] as string[])].sort();
      } else if (sql.includes('FROM streams')) {
        const ids = params[0] as string[];
        return { rows: structuredClone(live.filter(({ id }) => ids.includes(id))) };
      }
      return { rows: [], rowCount: 0 };
    },
  };
  return { client, log, now: () => live };
}

describe('applyPlan and revertRun', () => {
  const rows: Row[] = [
    { id: 'v1', title: 'A', hostId: KRONII, kind: 'collab', participantIds: [KRONII, SANA] },
    { id: 'v2', title: 'B', hostId: KRONII, kind: 'collab', participantIds: [FAUNA, KRONII, SANA] },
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
  );

  it('writes the plan, leaves its file first, and puts everything back', async () => {
    const db = fakeDb(rows);
    const files: MateRepair[][] = [];
    const applied = await applyPlan(db.client, plan, [], (repairs) => {
      expect(db.now()).toEqual(rows);
      files.push(repairs);
    });
    expect(files).toEqual([applied]);
    expect(db.now()).toMatchObject([
      { kind: 'solo', participantIds: [KRONII] },
      { kind: 'collab', participantIds: [FAUNA, KRONII] },
    ]);
    expect(db.log.indexOf('SELECT id')).toBeLessThan(db.log.indexOf('SELECT s.id,'));

    const shown = await revertRun(db.client, applied, false, () => {
      throw new Error('a dry run writes no file');
    });
    expect(shown.reverts).toHaveLength(2);
    expect(db.now()).not.toEqual(rows);

    await revertRun(db.client, applied, true, () => undefined);
    expect(db.now()).toEqual(rows);
  });

  it('leaves the vetoed ones alone', async () => {
    const db = fakeDb(rows);
    await applyPlan(db.client, plan, [{ streamId: 'v1', talentId: SANA }], () => undefined);
    expect(db.now()[0]).toEqual(rows[0]);
    expect(db.now()[1].participantIds).toEqual([FAUNA, KRONII]);
  });

  it('does nothing the second time', async () => {
    const db = fakeDb(rows);
    await applyPlan(db.client, plan, [], () => undefined);
    const save = vi.fn();
    expect(await applyPlan(db.client, plan, [], save)).toEqual([]);
    expect(save).not.toHaveBeenCalled();
  });

  it.each([
    ['a title', { title: 'New' }],
    ['the participants', { participantIds: [KRONII, SANA, 'irys'] }],
    ['the kind', { kind: 'solo' as const }],
    ['the host', { hostId: FAUNA }],
  ])('writes nothing at all when %s changed on one video', async (_, change) => {
    const now = [rows[0], { ...rows[1], ...change }];
    const db = fakeDb(now);
    const save = vi.fn();
    await expect(applyPlan(db.client, plan, [], save)).rejects.toThrow('v2');
    expect(db.now()).toEqual(now);
    expect(save).not.toHaveBeenCalled();
  });

  it('writes nothing when a video is gone, or a part was already applied', async () => {
    await expect(applyPlan(fakeDb([rows[0]]).client, plan, [], () => undefined)).rejects.toThrow(
      'v2',
    );
    const half = [{ ...rows[0], ...plan[0].after }, rows[1]];
    await expect(applyPlan(fakeDb(half).client, plan, [], () => undefined)).rejects.toThrow('v1');
  });

  it('rolls everything back when a write fails', async () => {
    const db = fakeDb(rows, /^DELETE/);
    await expect(applyPlan(db.client, plan, [], () => undefined)).rejects.toThrow('failure');
    expect(db.now()).toEqual(rows);
    expect(db.log).not.toContain('COMMIT');
  });

  it('puts back only what is still as the run left it', async () => {
    const db = fakeDb([
      { ...rows[0], ...plan[0].after },
      { ...rows[1], participantIds: [KRONII, 'irys'] },
    ]);
    const { reverts, skipped } = await revertRun(db.client, plan, true, () => undefined);
    expect(reverts.map(({ streamId }) => streamId)).toEqual(['v1']);
    expect(skipped).toEqual(['v2']);
    expect(db.now()[1].participantIds).toEqual([KRONII, 'irys']);
  });
});

describe('readSelection', () => {
  it('reads in a read-only transaction, by the day in Japan, without the shared channel', async () => {
    const calls: Array<[string, unknown[] | undefined]> = [];
    const client: DbClient = {
      async query(sql, params) {
        calls.push([sql, params]);
        if (sql.includes('FROM talents')) return { rows: ROSTER };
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
    ]);
    await expect(readSelection(client, { talentId: 'nobody', from: '2022-08-01' })).rejects.toThrow(
      'nobody',
    );
  });
});
