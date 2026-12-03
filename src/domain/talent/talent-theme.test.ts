import { describe, expect, it } from 'vitest';

import { TALENTS } from '@/data/hololive';

import { contrastRatio, LIGHTEST_BACKDROP, talentNameColor, talentTheme } from './talent-theme';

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

describe('talentNameColor', () => {
  it('keeps a colour that can already be read', () => {
    expect(talentNameColor('#FEE039')).toBe('#fee039');
  });

  // The approved design's values.
  it('lightens a colour only as far as text needs', () => {
    expect(talentNameColor('#266AFF')).toBe('#90b6fe');
    expect(talentNameColor('#351E3B')).toBe('#cbaed3');
  });

  it.each(['#000000', '#ffffff', '#ff0000', '#0000ff'])('can be read for %s', (color) => {
    expect(contrastRatio(talentNameColor(color) ?? '', LIGHTEST_BACKDROP)).toBeGreaterThanOrEqual(
      4.5,
    );
  });

  // A collaborator's name on another talent's page (#388): every partner on every
  // talent's page background.
  it('can be read for every talent on every talent’s page', () => {
    const failing: string[] = [];
    for (const partner of TALENTS) {
      const name = talentNameColor(partner.color);
      if (!name) throw new Error(`no name colour for ${partner.id}`);
      for (const host of TALENTS) {
        const base = talentTheme(host.color)?.base;
        if (!base) throw new Error(`no theme for ${host.id}`);
        const ratio = contrastRatio(name, base);
        if (ratio < 4.5) failing.push(`${partner.id} on ${host.id}: ${ratio.toFixed(2)}`);
      }
    }
    expect(failing).toEqual([]);
  });

  it.each(['', 'red', '#fff', 'url(x)'])('gives no colour for %j', (color) => {
    expect(talentNameColor(color)).toBeNull();
  });
});
