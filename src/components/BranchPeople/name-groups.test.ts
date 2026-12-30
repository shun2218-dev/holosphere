import { describe, expect, it } from 'vitest';

import { TALENTS } from '@/data/hololive';
import { localizedTalentName } from '@/i18n/talent-name';

import { nameGroups } from './name-groups';

describe('nameGroups (#651)', () => {
  it.each([
    ['イオフィフティーン', ['イオ', 'フィフ', 'ティーン']],
    ['ネリッサ・', ['ネリ', 'ッサ・']],
    ['ダークネス', ['ダーク', 'ネス']],
    ['白銀ノエル', ['白銀ノ', 'エル']],
    ['アキ・', ['アキ・']],
    ['奏', ['奏']],
    ['Immergreen', ['Im', 'me', 'rg', 're', 'en']],
    ['', []],
  ])('%s', (word, groups) => {
    expect(nameGroups(word)).toEqual(groups);
  });

  it.each(['ja', 'en'] as const)('gives everyone groups of two to four letters (%s)', (locale) => {
    for (const talent of TALENTS) {
      const words = localizedTalentName(talent, locale).split(/ |(?<=・)/);
      for (const word of words) {
        const groups = nameGroups(word);
        expect(groups.join('')).toBe(word);
        if ([...word].length < 2) continue;
        for (const group of groups) {
          const count = [...group.replace('・', '')].length;
          expect(count, `${word}: ${group}`).toBeGreaterThanOrEqual(2);
          expect(count, `${word}: ${group}`).toBeLessThanOrEqual(4);
        }
      }
    }
  });
});
