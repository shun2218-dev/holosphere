import { describe, expect, it } from 'vitest';

import { TALENTS } from '@/data/hololive';

import { contrastRatio, talentTheme } from './talent-theme';

describe('talentTheme', () => {
  it('keeps a colour that already reads well', () => {
    expect(talentTheme('#FF8FDF')).toMatchObject({ base: '#331e39', accent: '#ff8fdf' });
  });

  it('lightens a dark colour only as far as text needs', () => {
    expect(talentTheme('#BA2C2B')).toMatchObject({ base: '#391e26', accent: '#ff7f75' });
    expect(talentTheme('#2233FB')).toMatchObject({ base: '#122157', accent: '#80a3fc' });
  });

  it.each([
    '#000000',
    '#ffffff',
    '#ff0000',
    '#00ff00',
    '#0000ff',
    '#ffff00',
  ])('stays readable for the extreme colour %s', (color) => {
    const theme = talentTheme(color);
    if (!theme) throw new Error('no theme');
    expect(contrastRatio(theme.accent, theme.base)).toBeGreaterThanOrEqual(6.1);
  });

  it.each(
    TALENTS.map((talent) => [talent.id, talent.color] as const),
  )('reads well for %s (%s)', (_, color) => {
    const theme = talentTheme(color);
    if (!theme) throw new Error('no theme');
    expect(contrastRatio(theme.accent, theme.base)).toBeGreaterThanOrEqual(6.1);
    expect(contrastRatio(theme.onAccent, theme.accent)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio('#ffffff', theme.base)).toBeGreaterThanOrEqual(7);
    expect(contrastRatio(theme.muted, theme.base)).toBeGreaterThanOrEqual(7);
  });

  it.each(['', 'red', '#fff', '#12345g', 'url(x)'])('gives no theme for %j', (color) => {
    expect(talentTheme(color)).toBeNull();
  });
});
