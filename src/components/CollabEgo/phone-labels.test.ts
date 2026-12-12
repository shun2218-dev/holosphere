import { describe, expect, it } from 'vitest';

import { TALENTS } from '@/data/hololive';

import { egoFixture, SUISEI_PARTNERS } from './ego-fixture';
import { labelSide, nameEm, placePhoneLabels } from './phone-labels';

const NEARLY_EQUAL = [
  ['miko', 300],
  ['fubuki', 299],
  ['towa', 298],
  ['noel', 297],
  ['oozora-subaru', 296],
  ['omaru-polka', 295],
  ['watame', 294],
  ['nekomata-okayu', 293],
] as const;

const place = (centre: string, partners: readonly (readonly [string, number])[]) => {
  const { map } = egoFixture(TALENTS, centre, partners);
  return { partners: map.partners, labels: placePhoneLabels(map.partners) };
};

describe('nameEm', () => {
  it('counts full-width characters as 1em, cut at 6em', () => {
    expect(nameEm('さくらみこ')).toBe(5);
    expect(nameEm('アキ・ローゼンタール')).toBe(6);
  });

  it('never counts Latin letters narrower than they are: capitals and M/W wider', () => {
    expect(nameEm('Miko')).toBeCloseTo(0.95 + 3 * 0.62);
    expect(nameEm('IRyS')).toBeCloseTo(3 * 0.75 + 0.62);
    // An all-capitals name is wider than the same name in lower case.
    expect(nameEm('FUWAMOCO')).toBeGreaterThan(nameEm('fuwamoco'));
    expect(nameEm('FUWA')).toBeCloseTo(3 * 0.75 + 0.95);
  });
});

describe('placePhoneLabels', () => {
  it('leaves every name centred when nothing collides (the approved look)', () => {
    const { labels } = place('hoshimachi-suisei', SUISEI_PARTNERS);
    expect(labels.map((label) => label.shift)).toEqual(Array(8).fill(0));
  });

  it('keeps each name on its side: away from the middle', () => {
    const { partners, labels } = place('hoshimachi-suisei', NEARLY_EQUAL);
    expect(labels.map((label) => label.side)).toEqual(partners.map((p) => labelSide(p.y)));
  });

  it('slides only the names that would reach over a neighbour, and outward first', () => {
    const { partners, labels } = place('hoshimachi-suisei', NEARLY_EQUAL);
    const moved = labels.filter((label) => label.shift !== 0);
    expect(moved.length).toBeGreaterThan(0);
    expect(moved.length).toBeLessThan(labels.length);
    // 白銀ノエル, on the right just below さくらみこ: to the right, away from her.
    const noel = partners.findIndex((p) => p.talentId === 'noel');
    expect(labels[noel].shift).toBeGreaterThan(0);
  });

  it('never slides a name more than half its width', () => {
    const { labels } = place('laplus', [
      ['aki-rosenthal', 300],
      ['hakos-baelz', 299],
      ['ceres-fauna', 298],
      ['ouro-kronii', 297],
      ['sakamata-chloe', 296],
      ['hakui-koyori', 295],
      ['kazama-iroha', 294],
      ['takane-lui', 293],
    ]);
    for (const label of labels) expect(Math.abs(label.shift)).toBeLessThanOrEqual(0.5);
  });

  it('places nothing with no partners', () => {
    expect(placePhoneLabels([])).toEqual([]);
  });
});
