import { describe, expect, it } from 'vitest';

import { GENERATION_LABELS, GENERATIONS } from '@/domain/types';

import { localizedGenerationLabel } from './generation-label';

describe('localizedGenerationLabel', () => {
  it("uses each language's official name for ASOBI★MAWARI-TAI!", () => {
    expect(localizedGenerationLabel('asobimawaritai', 'ja')).toBe('アソビ★まわり隊！');
    expect(localizedGenerationLabel('asobimawaritai', 'en')).toBe('ASOBI★MAWARI-TAI!');
  });

  it.each([
    ['gen0', '0期生'],
    ['gen1', '1期生'],
    ['gen2', '2期生'],
    ['gamers', 'ゲーマーズ'],
    ['gen3', '3期生'],
    ['gen4', '4期生'],
    ['gen5', '5期生'],
    ['id_gen1', 'ID 1期生'],
    ['id_gen2', 'ID 2期生'],
    ['id_gen3', 'ID 3期生'],
  ] as const)('writes %s as 「%s」 in Japanese (#399)', (generation, label) => {
    expect(localizedGenerationLabel(generation, 'ja')).toBe(label);
  });

  it.each([
    'holox',
    'regloss',
    'flowglow',
    'en_myth',
    'en_promise',
    'en_advent',
    'en_justice',
  ] as const)('keeps %s in Latin letters in Japanese, as the official site does', (generation) => {
    expect(localizedGenerationLabel(generation, 'ja')).toBe(GENERATION_LABELS[generation]);
  });

  it('never says Gen or Gamers on a Japanese page', () => {
    for (const generation of GENERATIONS) {
      expect(localizedGenerationLabel(generation, 'ja')).not.toMatch(/Gen|Gamers/);
    }
  });

  it('leaves every English label as it was', () => {
    for (const generation of GENERATIONS) {
      expect(localizedGenerationLabel(generation, 'en')).toBe(GENERATION_LABELS[generation]);
    }
    expect(localizedGenerationLabel('gen0', 'en')).toBe('Gen 0');
    expect(localizedGenerationLabel('id_gen1', 'en')).toBe('ID Gen 1');
  });
});
