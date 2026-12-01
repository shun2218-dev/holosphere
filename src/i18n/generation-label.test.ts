import { describe, expect, it } from 'vitest';

import { GENERATIONS } from '@/domain/types';

import { localizedGenerationLabel } from './generation-label';

describe('localizedGenerationLabel', () => {
  it("uses each language's official name for ASOBI★MAWARI-TAI!", () => {
    expect(localizedGenerationLabel('asobimawaritai', 'ja')).toBe('アソビ★まわり隊！');
    expect(localizedGenerationLabel('asobimawaritai', 'en')).toBe('ASOBI★MAWARI-TAI!');
  });

  it('is the same in both languages for every other generation', () => {
    for (const generation of GENERATIONS.filter((id) => id !== 'asobimawaritai')) {
      expect(localizedGenerationLabel(generation, 'ja')).toBe(
        localizedGenerationLabel(generation, 'en'),
      );
    }
  });
});
