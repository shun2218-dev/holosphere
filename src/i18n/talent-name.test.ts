import { describe, expect, it } from 'vitest';

import { TALENTS } from '@/data/hololive';
import type { Talent } from '@/domain/types';

import {
  localizedTalentName,
  localizeTalentNames,
  sharedChannelNote,
  videoOwnerNames,
  videoPeopleNames,
} from './talent-name';

const fubuki: Talent = {
  id: 'fubuki',
  name: 'Shirakami Fubuki',
  nameJp: '白上フブキ',
  generation: 'gamers',
  debutDate: '2018-06-01',
  birthday: '10-05',
  color: '#76DFFF',
};

// No Japanese rendering — exercises the English fallback (like AZKi / IRyS).
const azki: Talent = {
  id: 'azki',
  name: 'AZKi',
  nameJp: null,
  generation: 'gen0',
  debutDate: '2018-11-15',
  birthday: '07-01',
  color: '#F4348B',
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

describe('videoPeopleNames', () => {
  const people = ['a', 'b', 'c', 'd', 'e'].map((id) => ({ id, name: id, nameJp: `${id}さん` }));
  const byId = new Map([...people, azki].map((talent) => [talent.id, talent]));
  const ja = 'JA {names} {count}';
  const names = (ids: string[], locale: 'ja' | 'en' = 'ja') =>
    videoPeopleNames({ hostId: ids[0], participantIds: ids }, byId, locale, ja);

  it('has the host first, once, in the page’s language', () => {
    const video = { hostId: 'b', participantIds: ['a', 'b', 'azki'] };
    expect(videoPeopleNames(video, byId, 'ja', ja)).toBe('bさん・aさん・AZKi');
    expect(videoPeopleNames(video, byId, 'en', ja)).toBe('b, a, AZKi');
  });

  it('counts the people after the third', () => {
    expect(names(['a', 'b', 'c'])).toBe('aさん・bさん・cさん');
    expect(names(['a', 'b', 'c', 'd', 'e'])).toBe('JA aさん・bさん・cさん 2');
  });

  it('leaves out anyone not on the roster', () => {
    expect(names(['guest', 'a'])).toBe('aさん');
    expect(names(['guest'])).toBe('');
  });
});

describe('videoOwnerNames', () => {
  const nameOf = (id: string) =>
    localizedTalentName(TALENTS.find((talent) => talent.id === id) ?? { name: id }, 'ja');

  it('names both owners of a shared channel, but never a guest (#532)', () => {
    const video = {
      hostId: 'fuwawa-abyssgard',
      participantIds: ['fuwawa-abyssgard', 'koseki-bijou', 'mococo-abyssgard'],
    };
    expect(videoOwnerNames(video, nameOf, 'ja')).toBe('フワワ・アビスガード、モココ・アビスガード');
    expect(
      videoOwnerNames({ hostId: 'miko', participantIds: ['miko', 'suisei'] }, nameOf, 'ja'),
    ).toBe('さくらみこ');
  });
});

describe('sharedChannelNote', () => {
  it('names both in the page’s language, and is null when one is missing', () => {
    expect(sharedChannelNote('{first} & {second}', TALENTS, 'en')).toBe(
      'Fuwawa Abyssgard & Mococo Abyssgard',
    );
    expect(sharedChannelNote('{first}', TALENTS.slice(0, 1), 'ja')).toBeNull();
  });
});
