import { describe, expect, it } from 'vitest';

import type { Talent } from '@/domain/types';

import { localizedTalentName, localizeTalentNames } from './talent-name';

const fubuki: Talent = {
  id: 'fubuki',
  name: 'Shirakami Fubuki',
  nameJp: '白上フブキ',
  generation: 'gamers',
  debutDate: '2018-06-01',
  birthday: '10-05',
  color: '#43BFEF',
};

// No Japanese rendering — exercises the English fallback (like AZKi / IRyS).
const azki: Talent = {
  id: 'azki',
  name: 'AZKi',
  nameJp: null,
  generation: 'gen0',
  debutDate: '2018-11-15',
  birthday: '07-01',
  color: '#FC3488',
};

describe('localizedTalentName', () => {
  it('returns the Japanese name in the ja locale when present', () => {
    expect(localizedTalentName(fubuki, 'ja')).toBe('白上フブキ');
  });

  it('falls back to the English name in ja when nameJp is null', () => {
    expect(localizedTalentName(azki, 'ja')).toBe('AZKi');
  });

  it('falls back to the English name in ja when nameJp is undefined', () => {
    const { nameJp: _omit, ...withoutJp } = fubuki;
    expect(localizedTalentName(withoutJp, 'ja')).toBe('Shirakami Fubuki');
  });

  it('always returns the English name in the en locale, even when nameJp exists', () => {
    expect(localizedTalentName(fubuki, 'en')).toBe('Shirakami Fubuki');
  });
});

describe('localizeTalentNames', () => {
  it('rebinds name to the Japanese rendering for ja, falling back where absent', () => {
    const result = localizeTalentNames([fubuki, azki], 'ja');
    expect(result.map((t) => t.name)).toEqual(['白上フブキ', 'AZKi']);
  });

  it('leaves names untouched for the en locale', () => {
    const result = localizeTalentNames([fubuki, azki], 'en');
    expect(result.map((t) => t.name)).toEqual(['Shirakami Fubuki', 'AZKi']);
  });

  it('does not mutate the input talents', () => {
    localizeTalentNames([fubuki], 'ja');
    expect(fubuki.name).toBe('Shirakami Fubuki');
  });
});
