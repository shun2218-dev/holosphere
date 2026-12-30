import { describe, expect, it } from 'vitest';

import { TALENTS } from '@/data/hololive';

import type { OwnVideo } from './_phantom-mate-overlap';
import {
  entriesOf,
  likelyReal,
  measureReport,
  parseLabels,
  randomSample,
  sampleTable,
  scorePlan,
  scoreReport,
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
  title,
  description: null,
  startedAt: STREAMS[n].startedAt,
  durationMin: 60,
});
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
    const table = sampleTable('overlap', likelyReal(ENTRIES), ROSTER);
    expect(parseLabels(table)).toEqual([
      { sample: 'overlap', streamId: id(1), talentId: SANA, titleNamesMate: true, label: null },
      { sample: 'overlap', streamId: id(2), talentId: SANA, titleNamesMate: false, label: null },
    ]);
    expect(table).toContain('watch?v=own1');
    // No cell can become a formula, and a title can't add a cell or a line.
    expect(table).not.toMatch(/(?:^|\t)[=+\-@]/m);
    expect(table).toContain('=Sana is here');
    const random = sampleTable('random', randomSample(ENTRIES, 480, 'a'), ROSTER);
    expect(parseLabels(random)).toHaveLength(480);
    expect(random).not.toMatch(/own\d|evidence|題名|本人/);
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

const HEADER = 'sample\tlabel\turl\tmate\ttitle_names_mate\ttitle';
const row = (n: number, label: string, { sample = 'random', isNamed = 'no', mate = SANA } = {}) =>
  `${sample}\t${label}\thttps://www.youtube.com/watch?v=${id(n)}\t${mate}\t${isNamed}\tA title`;

describe('parseLabels', () => {
  it('reads what a spreadsheet saves', () => {
    const text = `\uFEFF${HEADER}\r\n${row(1, ' Real ')}\r\n${row(2, '"wrong"')}\r\n${row(3, '')}\r\n\r\n`;
    expect(parseLabels(text).map(({ label }) => label)).toEqual(['real', 'wrong', null]);
  });

  it.each([
    ['another file', 'KEY=secret', 'no column "sample"'],
    ['nothing in it', HEADER, 'no entries'],
    ['an unknown label', `${HEADER}\n${row(1, 'secret')}`, 'Line 2 .* unknown label'],
    ['no address', `${HEADER}\nrandom\treal\tsecret\t${SANA}\tno\t`, 'Line 2 .* no address'],
    ['no talent', `${HEADER}\n${row(1, 'real', { mate: '' })}`, 'no talent'],
    ['another sample', `${HEADER}\n${row(1, 'real', { sample: 'x' })}`, 'unknown sample'],
    ['no yes or no', `${HEADER}\n${row(1, 'real', { isNamed: '' })}`, 'yes or no'],
    ['an entry twice', `${HEADER}\n${row(1, 'real')}\n${row(1, 'wrong')}`, 'Line 3 .* same person'],
  ])('refuses %s, without its text', (_, text, message) => {
    expect(() => parseLabels(text)).toThrow(new RegExp(message));
    expect(() => parseLabels(text)).toThrow(/^(?!.*secret).*$/);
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
  const plan = [
    decision(1, 'title-names-them'),
    decision(2, 'overlap-names-host'),
    decision(3, 'removed'),
    decision(4, 'gemini-names-them'),
    decision(5, 'removed'),
    decision(6, 'removed'),
    decision(7, 'block-not-links'),
    decision(8, 'removed'),
    decision(9, 'removed'),
  ];
  const labelled = (rows: string[]) => parseLabels([HEADER, ...rows].join('\n'));
  const rows = [
    row(1, 'real', { isNamed: 'yes' }),
    row(2, 'real'),
    row(3, 'real'),
    row(4, 'real'),
    row(5, 'wrong'),
    row(6, 'wrong'),
    row(7, 'wrong'),
    row(8, 'unclear'),
    row(9, ''),
    row(10, 'real'),
  ];

  it('counts what was lost and what is left, and what shows nothing apart', () => {
    const score = scorePlan(plan, labelled(rows));
    expect(score).toEqual({
      labelled: 9,
      unlabelled: 1,
      unclear: 1,
      notInPlan: 1,
      real: {
        total: 4,
        removed: 1,
        titleNamed: 1,
        keptByOverlap: 1,
        tested: 2,
        testedRemoved: 1,
      },
      wrong: { total: 3, removed: 2, left: 1 },
      random: { before: 3 / 7, after: 1 / 4, entries: 7, left: 4 },
    });
    const text = scoreReport(score).join('\n');
    expect(text).toContain('本当のコラボ: 4件。消してしまう: 1/4（25.0%）');
    expect(text).toContain('直す前 42.9%（7件中） → 直したあと 25.0%（4件中）');
  });

  it('has no rate of the window without a random sample', () => {
    const score = scorePlan(plan, labelled([row(2, 'real', { sample: 'overlap' })]));
    expect(score.random).toEqual({ before: null, after: null, entries: 0, left: 0 });
    expect(score.real).toMatchObject({ total: 1, tested: 0 });
    expect(scoreReport(score).join('\n')).toContain('無作為の見本（sample が random）でだけ');
  });

  it('can end with nothing left', () => {
    const score = scorePlan(plan, labelled([row(5, 'wrong')]));
    expect(score.random).toMatchObject({ before: 1, after: null });
    expect(scoreReport(score).join('\n')).toContain('残る件なし');
  });
});
