import { beforeEach, describe, expect, it, vi } from 'vitest';

import { getTalents } from '@/db/queries';
import { compareTalents } from '@/domain/talent/talent-directory';
import type { GenerationId, Talent } from '@/domain/types';

import { TALENTS } from './hololive';
import { ROSTER_ORDER } from './roster-order';

const findMany = vi.hoisted(() => vi.fn());
vi.mock('server-only', () => ({}));
vi.mock('next/cache', () => ({ cacheLife: vi.fn(), cacheTag: vi.fn() }));
vi.mock('@/db/client', () => ({ db: { query: { talents: { findMany } } } }));

/**
 * Everyone, in the order the site shows them, written out so that it is not a copy of
 * the code. After a |, people debuted on a later day.
 */
const EXPECTED: [GenerationId, string][] = [
  ['gen0', 'sora | roboco | hoshimachi-suisei | miko | azki'],
  ['gen1', 'aki-rosenthal natsuiro-matsuri | akai-haato'],
  ['gen2', 'minato-aqua | murasaki-shion | nakiri-ayame | yuzuki-choco | oozora-subaru'],
  ['gamers', 'fubuki | mio | nekomata-okayu | korone'],
  ['gen3', 'pekora | flare | noel | marine'],
  ['gen4', 'kanata | kiryu-coco | watame towa | himemori-luna'],
  ['gen5', 'lamy | momosuzu-nene | botan | omaru-polka'],
  ['holox', 'laplus takane-lui | hakui-koyori | sakamata-chloe | kazama-iroha'],
  ['regloss', 'otonose-kanade ichijou-ririka hiodoshi-ao | juufuutei-raden todoroki-hajime'],
  ['flowglow', 'isaki-riona koganei-niko mizumiya-su rindo-chihaya kikirara-vivi'],
  ['asobimawaritai', 'achichi-mela sorashina-sopia | suzuna-tsuzuri hyakuto-kyoko'],
  ['en_myth', 'mori-calliope takanashi-kiara | ninomae-inanis gawr-gura watson-amelia'],
  ['en_promise', 'irys | ouro-kronii hakos-baelz tsukumo-sana ceres-fauna nanashi-mumei'],
  [
    'en_advent',
    'shiori-novella koseki-bijou | nerissa-ravencroft fuwawa-abyssgard mococo-abyssgard',
  ],
  ['en_justice', 'elizabeth-rose-bloodflame gigi-murin | cecilia-immergreen raora-panthera'],
  ['id_gen1', 'ayunda-risu | moona-hoshinova | airani-iofifteen'],
  ['id_gen2', 'kureiji-ollie | anya-melfissa | pavolia-reine'],
  ['id_gen3', 'vestia-zeta | kaela-kovalskia | kobo-kanaeru'],
];

/** Each generation and its people, written as in EXPECTED. */
const written = (talents: readonly Talent[]) =>
  EXPECTED.map(([generation]) => {
    const people = talents.filter((talent) => talent.generation === generation);
    const parts = people.map(({ id, debutDate }, index) =>
      index > 0 && people[index - 1].debutDate !== debutDate ? `| ${id}` : id,
    );
    return [generation, parts.join(' ')];
  });

/** Always the same shuffle for the same seed. */
function shuffled<T>(items: readonly T[], seed: number): T[] {
  const result = [...items];
  let state = seed;
  for (let i = result.length - 1; i > 0; i -= 1) {
    state = (state * 48_271) % 2_147_483_647;
    const j = state % (i + 1);
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

const compare = (a: Talent, b: Talent) => compareTalents(a, b, ROSTER_ORDER);

/** The database can return the rows in any order. */
async function getTalentsFrom(rows: readonly Talent[]) {
  findMany.mockResolvedValue(rows);
  return getTalents();
}

beforeEach(() => {
  findMany.mockReset();
});

describe.each([
  ['as in the file', TALENTS],
  ['reversed', TALENTS.toReversed()],
  ['shuffled', shuffled(TALENTS, 1)],
  ['shuffled again', shuffled(TALENTS, 2)],
])('with the real roster %s', (_, roster) => {
  it('compareTalents orders by generation, debut, then the file', () => {
    const sorted = roster.toSorted(compare);
    expect([...new Set(sorted.map(({ generation }) => generation))]).toEqual(
      EXPECTED.map(([generation]) => generation),
    );
    expect(written(sorted)).toEqual(EXPECTED);
  });

  it('getTalents orders by debut, then the file, like compareTalents', async () => {
    const sorted = await getTalentsFrom(roster);
    expect(sorted).toHaveLength(78);
    const debuts = sorted.map(({ debutDate }) => debutDate);
    expect(debuts).toEqual(debuts.toSorted());
    expect(written(sorted)).toEqual(EXPECTED);
    // People from two generations debuted on this day.
    expect(
      sorted.filter(({ debutDate }) => debutDate === '2018-06-01').map(({ id }) => id),
    ).toEqual(['aki-rosenthal', 'natsuiro-matsuri', 'fubuki']);
  });
});

it('both put people who are not in the file last on their debut day, by ID', async () => {
  const unit = TALENTS.filter(({ generation }) => generation === 'asobimawaritai');
  const unknown = (id: string, name: string, debutDate = '2026-09-25'): Talent => ({
    ...unit[0],
    id,
    name,
    debutDate,
  });
  const people = [
    ...unit,
    unknown('before', 'Z', '2026-09-23'),
    unknown('B', 'Y'),
    unknown('a_b', 'X'),
    unknown('aab', 'W'),
    unknown('after', 'A', '2026-09-26'),
  ];
  for (const seed of [1, 2, 3, 4, 5]) {
    const input = shuffled(people, seed);
    const expected = [
      'before',
      'achichi-mela',
      'sorashina-sopia',
      'suzuna-tsuzuri',
      'hyakuto-kyoko',
      'B',
      'a_b',
      'aab',
      'after',
    ];
    expect(input.toSorted(compare).map(({ id }) => id)).toEqual(expected);
    expect((await getTalentsFrom(input)).map(({ id }) => id)).toEqual(expected);
  }
});
