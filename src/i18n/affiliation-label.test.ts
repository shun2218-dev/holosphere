import { describe, expect, it } from 'vitest';

import { TALENTS } from '@/data/hololive';
import { GENERATIONS } from '@/domain/types';

import { affiliationLabel, affiliationParts, talentAffiliationLabel } from './affiliation-label';

describe('affiliationLabel', () => {
  it.each([
    ['gen0', 'JP Gen 0', 'JP 0期生'],
    ['gen3', 'JP Gen 3', 'JP 3期生'],
    ['gamers', 'JP Gamers', 'JP ゲーマーズ'],
    ['holox', 'JP holoX', 'JP holoX'],
    ['regloss', 'JP ReGLOSS', 'JP ReGLOSS'],
    ['flowglow', 'JP FLOW GLOW', 'JP FLOW GLOW'],
    ['asobimawaritai', 'JP ASOBI★MAWARI-TAI!', 'JP アソビ★まわり隊！'],
    ['en_myth', 'EN Myth', 'EN Myth'],
    ['en_justice', 'EN Justice', 'EN Justice'],
    ['id_gen1', 'ID Gen 1', 'ID 1期生'],
    ['id_gen3', 'ID Gen 3', 'ID 3期生'],
  ] as const)('writes %s as "%s" in English and 「%s」 in Japanese (#431)', (generation, en, ja) => {
    expect(affiliationLabel(generation, 'en')).toBe(en);
    expect(affiliationLabel(generation, 'ja')).toBe(ja);
  });

  it('tells the JP and ID generations apart (#431)', () => {
    expect(affiliationLabel('gen3', 'en')).not.toBe(affiliationLabel('id_gen3', 'en'));
    expect(affiliationLabel('gen3', 'ja')).not.toBe(affiliationLabel('id_gen3', 'ja'));
  });

  it('starts every label with its branch, once', () => {
    for (const generation of GENERATIONS) {
      for (const locale of ['en', 'ja'] as const) {
        const label = affiliationLabel(generation, locale);
        expect(label).toMatch(/^(JP|EN|ID) \S/);
        expect(label.match(/\b(JP|EN|ID)\b/g)).toHaveLength(1);
      }
    }
  });

  it('never says Gen or Gamers on a Japanese page (#399)', () => {
    for (const generation of GENERATIONS) {
      expect(affiliationLabel(generation, 'ja')).not.toMatch(/Gen|Gamers/);
    }
  });

  it('is the parts joined with a space', () => {
    for (const generation of GENERATIONS) {
      const { branch, unit } = affiliationParts(generation, 'en');
      expect(affiliationLabel(generation, 'en')).toBe(`${branch} ${unit}`);
    }
  });
});

describe('talentAffiliationLabel (#654)', () => {
  it('says both groups of someone in two, with the branch once', () => {
    const fubuki = { id: 'fubuki', generation: 'gamers' } as const;
    expect(talentAffiliationLabel(fubuki, 'ja')).toBe('JP 1期生・ゲーマーズ');
    expect(talentAffiliationLabel(fubuki, 'en')).toBe('JP Gen 1 & Gamers');
  });

  it("is the group's own label for everyone else", () => {
    for (const talent of TALENTS.filter(({ id }) => id !== 'fubuki')) {
      for (const locale of ['ja', 'en'] as const) {
        expect(talentAffiliationLabel(talent, locale)).toBe(
          affiliationLabel(talent.generation, locale),
        );
      }
    }
  });
});
