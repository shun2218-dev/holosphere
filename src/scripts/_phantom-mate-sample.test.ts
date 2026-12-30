import { describe, expect, it } from 'vitest';

import { TALENTS } from '@/data/hololive';

import type { OwnVideo } from './_phantom-mate-overlap';
import {
  entriesOf,
  likelyReal,
  measureReport,
  mergeLabels,
  openSample,
  parseLabels,
  randomSample,
  sampleTable,
  scorePlan,
  scoreReport,
  upperBound,
} from './_phantom-mate-sample';
import type { Decision, Reason, RosterTalent, SavedStream } from './_repair-phantom-mates';

// Every title here is invented.

const ROSTER: RosterTalent[] = TALENTS.map(
  ({ id, name, nameJp, generation, youtubeChannelId }) => ({
    id,
    name,
    nameJp: nameJp ?? null,
    generation,
    channelId: youtubeChannelId ?? null,
  }),
);
const SANA = 'tsukumo-sana';
const KRONII = 'ouro-kronii';
const FAUNA = 'ceres-fauna';

const id = (n: number) => `-video${String(n).padStart(5, '0')}`;
/** 240 videos of two hosts over ten months: 480 entries. */
const STREAMS: SavedStream[] = Array.from({ length: 240 }, (_, i) => {
  const hostId = i % 4 === 0 ? FAUNA : KRONII;
  return {
    id: id(i),
    title: `Quest ${i}`,
    description: null,
    hostId,
    kind: 'collab',
    startedAt: new Date(Date.UTC(2021, 8, 1, 3, 4, 5) + i * 30 * 3_600_000).toISOString(),
    durationMin: 60,
    participantIds: [FAUNA, KRONII, SANA],
  };
});
const own = (n: number, title: string): OwnVideo => ({
  id: `own${n}`,
  hostId: SANA,
  participantIds: [SANA],
  title,
  description: null,
  startedAt: STREAMS[n].startedAt,
  durationMin: 60,
});
const WINDOW = 'tsukumo-sana 2021-09-01以降';
const named = STREAMS.map((s, i) => (i === 1 ? { ...s, title: '=Sana\tis\nhere' } : s));
const ENTRIES = entriesOf(named, ROSTER, [
  own(1, 'With Kronii'),
  own(2, 'Kronii and I'),
  own(3, 'Painting'),
  own(5, 'A collab'),
]);

describe('the samples', () => {
  it('takes the likely real ones from their own videos, by time', () => {
    expect(ENTRIES).toHaveLength(480);
    expect(likelyReal(ENTRIES).map(({ stream, mate }) => [stream.id, mate.id])).toEqual([
      [id(1), SANA],
      [id(2), SANA],
    ]);
  });

  it('gives the same random sample for the same seed, in any order of the entries', () => {
    const keys = (list: typeof ENTRIES) => list.map(({ stream, mate }) => stream.id + mate.id);
    const sample = keys(randomSample(ENTRIES, 100, 'a'));
    expect(new Set(sample).size).toBe(100);
    expect(keys(randomSample([...ENTRIES].reverse(), 100, 'a'))).toEqual(sample);
    expect(keys(randomSample(ENTRIES, 100, 'b'))).not.toEqual(sample);
    expect(randomSample(ENTRIES, 1000, 'a')).toHaveLength(480);
  });

  it('gives every host and month its share', () => {
    const sample = randomSample(ENTRIES, 100, 'a');
    expect(
      Math.abs(sample.filter(({ stream }) => stream.hostId === FAUNA).length - 25),
    ).toBeLessThan(2);
    expect(new Set(sample.map(({ stream }) => stream.startedAt.slice(0, 7))).size).toBe(
      new Set(STREAMS.map(({ startedAt }) => startedAt.slice(0, 7))).size,
    );
  });

  it('writes tables that read back, with nothing about the tool in the random one', () => {
    const table = sampleTable('overlap', likelyReal(ENTRIES), ROSTER, WINDOW);
    expect(parseLabels(table)).toEqual([
      { sample: 'overlap', streamId: id(1), talentId: SANA, window: WINDOW, line: 2, label: null },
      { sample: 'overlap', streamId: id(2), talentId: SANA, window: WINDOW, line: 3, label: null },
    ]);
    expect(table).toContain('watch?v=own1');
    // No cell can become a formula, and a title can't add a cell or a line.
    expect(table).not.toMatch(/(?:^|\t)[=+\-@]/m);
    expect(table).toContain('=Sana is here');
    expect(table.split('\n')[0]).toContain('title_names_mate');
    for (const kind of ['random', 'open'] as const) {
      const random = sampleTable(kind, randomSample(ENTRIES, 480, 'a'), ROSTER, WINDOW);
      expect(parseLabels(random)).toHaveLength(480);
      expect(random.split('\n')[0].split('\t')).toEqual([
        'sample',
        'label',
        'url',
        'mate',
        'mate_name',
        'host',
        'date',
        'window',
        'title',
      ]);
      expect(random).not.toMatch(/own\d|\tyes|\tno\t/);
    }
  });

  it('draws the third sample only from those whom the database leaves open', () => {
    const all = openSample(ENTRIES, 480, 'a');
    expect(all).toHaveLength(475);
    expect(all.every(({ open }) => open)).toBe(true);
    const keys = (list: typeof ENTRIES) => list.map(({ stream, mate }) => stream.id + mate.id);
    const sample = keys(openSample(ENTRIES, 100, 'a'));
    expect(sample).toHaveLength(100);
    expect(keys(openSample([...ENTRIES].reverse(), 100, 'a'))).toEqual(sample);
    // Any part of the list can be drawn, also two next to each other, and in any order.
    const place = keys(all.toSorted((a, b) => (a.stream.id < b.stream.id ? -1 : 1)));
    const places = sample.map((key) => place.indexOf(key));
    expect(places).not.toEqual(places.toSorted((a, b) => a - b));
    // The first rows are the smaller sample, so a half-finished table is still random.
    expect(keys(openSample(ENTRIES, 30, 'a'))).toEqual(sample.slice(0, 30));
    // Not just the other random sample again.
    expect(sample).not.toEqual(
      keys(
        randomSample(
          ENTRIES.filter(({ open }) => open),
          100,
          'a',
        ),
      ),
    );
  });

  it('counts by host and by mate', () => {
    const report = measureReport(ENTRIES, ROSTER).join('\n');
    expect(report).toContain(
      '全体: 動画 240本、480件、題名の規則で残る 2件、本人の動画から本当のコラボらしい 2件' +
        '（うち題名に名前がある 1件）、同じ企画かもしれない 3件、同じころに別の動画 1件、まだ決まらない 475件',
    );
    expect(report).toMatch(/ceres-fauna）: 動画 60本、120件/);
    expect(report).toMatch(/tsukumo-sana）: 動画 240本、240件/);
  });
});

const HEADER = 'sample\tlabel\turl\tmate\twindow\ttitle';
const row = (n: number, label: string, { sample = 'random', mate = SANA, window = WINDOW } = {}) =>
  `${sample}\t${label}\thttps://www.youtube.com/watch?v=${id(n)}\t${mate}\t${window}\tA title`;
const table = (...rows: string[]) => parseLabels([HEADER, ...rows].join('\n'));

describe('parseLabels', () => {
  it('reads what a spreadsheet saves', () => {
    const text = `\uFEFF${HEADER}\r\n${row(1, ' Real ')}\r\n${row(2, '"wrong"')}\r\n${row(3, '')}\r\n\r\n`;
    expect(parseLabels(text).map(({ label }) => label)).toEqual(['real', 'wrong', null]);
  });

  it.each([
    ['another file', 'KEY=secret', 'no column "sample"'],
    ['nothing at all', '', 'no column "sample"'],
    ['an unknown label', `${HEADER}\n${row(1, 'secret')}`, 'Line 2 .* unknown label'],
    ['no address', `${HEADER}\nrandom\treal\tsecret\t${SANA}\t\t`, 'Line 2 .* no address'],
    ['no talent', `${HEADER}\n${row(1, 'real', { mate: '' })}`, 'no talent'],
    ['another sample', `${HEADER}\n${row(1, 'real', { sample: 'x' })}`, 'unknown sample'],
    ['an entry twice', `${HEADER}\n${row(1, 'real')}\n${row(1, 'wrong')}`, 'Line 3 .* same person'],
  ])('refuses %s, without its text', (_, text, message) => {
    expect(() => parseLabels(text)).toThrow(new RegExp(message));
    expect(() => parseLabels(text)).toThrow(/^(?!.*secret).*$/);
  });
});

it('takes a table with only its header for an empty sample', () => {
  const empty = parseLabels(sampleTable('overlap', [], ROSTER, WINDOW));
  expect(empty).toEqual([]);
  const plan = { window: WINDOW, decisions: [] };
  expect(scoreReport(scorePlan(plan, mergeLabels([empty])))).toEqual(['見本に1件も入っていない']);
  const labels = mergeLabels([empty, table(row(1, 'real'))]);
  expect(scorePlan(plan, labels).samples.map(({ sample }) => sample)).toEqual(['random']);
});

describe('mergeLabels', () => {
  const inOpen = { sample: 'open' };

  it('counts an entry once in each sample, and a table given twice only once', () => {
    const random = table(row(1, 'real'), row(2, ''));
    const open = table(row(1, 'real', inOpen), row(2, 'wrong', inOpen));
    const merged = mergeLabels([random, open, random]);
    expect(merged.map(({ sample, streamId, label }) => [sample, streamId, label])).toEqual([
      ['random', id(1), 'real'],
      // Nobody labelled it for this sample, so it stays open there.
      ['random', id(2), null],
      ['open', id(1), 'real'],
      ['open', id(2), 'wrong'],
    ]);
    // The labelled one of two copies counts, in any order.
    const done = table(row(2, 'wrong'));
    for (const tables of [
      [random, done],
      [done, random],
    ]) {
      expect(mergeLabels(tables).find(({ streamId }) => streamId === id(2))?.label).toBe('wrong');
    }
  });

  it('refuses two different labels for one entry', () => {
    for (const other of ['wrong', 'unclear']) {
      expect(() =>
        mergeLabels([table(row(3, ''), row(1, 'real')), table(row(1, other, inOpen))]),
      ).toThrow('line 2 of labelled file 2 has another label than line 3 of labelled file 1');
    }
  });
});

describe('upperBound', () => {
  it.each([
    [0, 30, 0.095034],
    [0, 100, 0.029513],
    [1, 10, 0.394163],
    [5, 50, 0.198833],
    [3, 3, 1],
    // Where the chance of nothing lost is far below the smallest number there is.
    [1000, 2000, 0.518631],
    [1, 2000, 0.00237],
    [1990, 2000, 0.997285],
    [0, 0, 1],
  ])('is right for %i of %i', (lost, n, expected) => {
    expect(upperBound(lost, n)).toBeCloseTo(expected, 4);
  });
});

describe('scorePlan', () => {
  const decision = (n: number, reason: Reason): Decision => ({
    streamId: id(n),
    title: '',
    startedAt: STREAMS[n].startedAt,
    hostId: KRONII,
    talentId: SANA,
    reason,
    note: '',
  });
  const planOf = (...reasons: Reason[]) => ({
    window: WINDOW,
    decisions: reasons.map((reason, i) => decision(i + 1, reason)),
  });
  const plan = planOf(
    'title-names-them',
    'overlap-names-host',
    'removed',
    'gemini-names-them',
    'removed',
    'removed',
    'block-not-links',
    'removed',
    'removed',
  );
  const report = (score: ReturnType<typeof scorePlan>) => scoreReport(score).join('\n');

  it('counts what was lost and what is left, and by how far each got', () => {
    const labels = [
      ...['real', 'real', 'real', 'real', 'wrong', 'wrong', 'wrong', 'unclear', ''],
      'real',
    ];
    const score = scorePlan(plan, table(...labels.map((label, i) => row(i + 1, label))));
    expect(score.warnings).toEqual([]);
    expect(score.samples).toEqual([
      {
        sample: 'random',
        labelled: 9,
        unlabelled: 1,
        unclear: { total: 1, removed: 1 },
        notInPlan: 1,
        real: {
          total: 4,
          lost: 1,
          rulesLost: 1,
          stages: { 'title-name': 1, title: 0, overlap: 1, unavailable: 0, rules: 2, other: 0 },
        },
        wrong: { total: 3, removed: 2, left: 1 },
        before: { wrong: 3, entries: 8 },
        after: { wrong: 1, entries: 5, missing: 1 },
      },
    ]);
    const text = report(score);
    expect(text).toContain('「unclear」で、計画が外すもの: 1件');
    expect(text).toContain('本当のコラボを消す割合: 1/2 = 50.0%（参考');
    expect(text).toContain(
      '直す前 37.5%（3/8） → 直したあと 20.0%（1/5）。計画にない1件は、変わらない',
    );
  });

  it('does not take an unavailable video for a test of the rules', () => {
    const missing: Reason[] = ['video-missing', 'youtube-failed', 'other-channel', 'not-finished'];
    const other: Reason[] = ['title-collab-word', 'title-names-other', 'no-nicknames'];
    const reasons: Reason[] = ['removed', ...missing, ...other];
    const score = scorePlan(
      planOf(...reasons),
      table(...reasons.map((_, i) => row(i + 1, 'real'))),
    );
    expect(score.samples[0].real.stages).toMatchObject({
      unavailable: 4,
      title: 2,
      other: 1,
      rules: 1,
    });
    expect(report(score)).toContain('1/1 = 100.0%');
    expect(report(score)).toContain('動画を調べられず残る: 4件');
  });

  it('takes the rate before from every labelled row, also those not in the plan', () => {
    const score = scorePlan(planOf('gemini-names-them'), table(row(1, 'real'), row(20, 'wrong')));
    expect(report(score)).toContain('直す前 50.0%（1/2） → 直したあと 50.0%（1/2）。計画にない1件');
  });

  it('never pools the samples, and gives no rate for the overlap one', () => {
    const labels = mergeLabels([
      table(row(3, 'real', { sample: 'open' }), row(4, 'real', { sample: 'open' })),
      table(row(4, 'real')),
      table(row(2, 'real', { sample: 'overlap' }), row(3, 'real', { sample: 'overlap' })),
    ]);
    const score = scorePlan(plan, labels);
    expect(
      score.samples.map(({ sample, real }) => [sample, real.rulesLost, real.stages.rules]),
    ).toEqual([
      ['open', 1, 2],
      ['random', 0, 1],
      ['overlap', 1, 1],
    ]);
    const [, open, random, overlap] = report(score).split('■');
    expect(open).toContain('1/2 = 50.0%（n=2、95%の上限 97.5%）');
    expect(open).not.toContain('誤りの割合');
    expect(random).toContain('0/1 = 0.0%（参考。上限は open');
    expect(overlap).toContain('割合を出さない');
    expect(overlap).not.toContain('%');
  });

  it('says when there are too few real collabs to prove anything', () => {
    const scoreOf = (n: number) => {
      const all = Array.from({ length: n }, (_, i) => i + 1);
      const reasons = all.map((): Reason => 'gemini-names-them');
      return report(
        scorePlan(planOf(...reasons), table(...all.map((i) => row(i, 'real', { sample: 'open' })))),
      );
    };
    expect(scoreOf(29)).toContain('証拠として足りない');
    expect(scoreOf(30)).toContain('0/30 = 0.0%（n=30、95%の上限 9.5%）');
    expect(scoreOf(30)).not.toContain('証拠として足りない');
    expect(report(scorePlan(plan, table(row(5, 'wrong'))))).toContain('何も言えない');
  });

  it('warns first when the tables are not about this plan', () => {
    const far = scorePlan(plan, table(row(1, 'real'), row(20, 'real'), row(21, 'wrong')));
    expect(scoreReport(far)[0]).toMatch(/^※※ 注意: .*3件のうち2件が、この計画にない/);
    const days = scorePlan(plan, table(row(1, 'real', { window: 'other days' })));
    expect(scoreReport(days)[0]).toContain('期間が違う');
    const unknown = scorePlan({ decisions: plan.decisions }, table(row(1, 'real')));
    expect(scoreReport(unknown)[0]).toContain('期間がない');
  });

  it('can end with nothing left', () => {
    expect(report(scorePlan(plan, table(row(5, 'wrong'))))).toContain('直したあと 残る件なし');
  });
});
