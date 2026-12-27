import { describe, expect, it } from 'vitest';

import { TALENTS } from '@/data/hololive';

import {
  contrastRatio,
  LIGHTEST_BACKDROP,
  pairGradientStops,
  pairNameColors,
  pairTheme,
  talentNameColor,
  talentTheme,
} from './talent-theme';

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

describe('pairTheme', () => {
  it('runs from the first one’s page colour to the second’s', () => {
    const theme = pairTheme('#FF9CB4', '#50E5F9');
    expect(theme?.from).toBe(talentTheme('#FF9CB4')?.base);
    expect(theme?.to).toBe(talentTheme('#50E5F9')?.base);
    expect(theme?.page.base).toBe(theme?.from);
    expect(theme?.page.accent).toBe(theme?.firstAccent);
  });

  it('starts and ends at the two colours, mixing smoothly between them', () => {
    const stops = pairGradientStops('#331e39', '#122157', 4);
    expect(stops).toHaveLength(5);
    expect(stops[0]).toBe('#331e39');
    expect(stops[4]).toBe('#122157');
  });

  it.each([
    ['', '#ffffff'],
    ['#ffffff', 'red'],
  ])('gives no theme for %j and %j', (one, other) => {
    expect(pairTheme(one, other)).toBeNull();
  });

  it("colours each name on its own when one colour doesn't work, never with the raw colour", () => {
    expect(pairNameColors(pairTheme('#1D3467', 'red'), '#1D3467', 'red')).toEqual({
      first: talentNameColor('#1D3467'),
      second: null,
    });
    const theme = pairTheme('#FF9CB4', '#50E5F9');
    expect(pairNameColors(theme, '#FF9CB4', '#50E5F9')).toEqual({
      first: theme?.firstAccent,
      second: theme?.secondAccent,
    });
  });

  // The chosen filter on the pair page (#522): its count is at 75% on the accent.
  it('keeps the chosen filter’s dimmed count readable for every pair of talents', () => {
    const dimmed = (text: string, background: string) =>
      `#${[1, 3, 5]
        .map((at) => {
          const [t, b] = [text, background].map((hex) =>
            Number.parseInt(hex.slice(at, at + 2), 16),
          );
          return Math.round(t * 0.75 + b * 0.25)
            .toString(16)
            .padStart(2, '0');
        })
        .join('')}`;
    const failing: string[] = [];
    for (const one of TALENTS) {
      for (const other of TALENTS) {
        if (one.id === other.id) continue;
        const page = pairTheme(one.color, other.color)?.page;
        if (!page) throw new Error(`no theme for ${one.id} and ${other.id}`);
        const ratio = contrastRatio(dimmed(page.onAccent, page.accent), page.accent);
        if (ratio < 4.5) failing.push(`${one.id}/${other.id}: ${ratio.toFixed(2)}`);
      }
    }
    expect(failing).toEqual([]);
  });

  // Every pair of talents (and the extreme colours), at both ends of the gradient and
  // along it: the text, the muted text, both names and the text on the accent pass AA.
  it('can be read everywhere on the gradient, for every pair of talents', () => {
    const colours = [
      ...new Set([...TALENTS.map((t) => t.color), '#ffffff', '#000000', '#ff0000', '#0000ff']),
    ];
    const failing: string[] = [];
    for (const one of colours) {
      for (const other of colours) {
        if (one === other) continue;
        const theme = pairTheme(one, other);
        if (!theme) throw new Error(`no theme for ${one} and ${other}`);
        for (const background of pairGradientStops(theme.from, theme.to)) {
          for (const [what, text] of [
            ['text', '#ffffff'],
            ['muted', theme.page.muted],
            ['first name', theme.firstAccent],
            ['second name', theme.secondAccent],
          ] as const) {
            const ratio = contrastRatio(text, background);
            if (ratio < 4.5) failing.push(`${what} ${one}/${other} on ${background}: ${ratio}`);
          }
        }
        if (contrastRatio(theme.page.onAccent, theme.page.accent) < 4.5) {
          failing.push(`on the accent ${one}/${other}`);
        }
      }
    }
    expect(failing).toEqual([]);
  });
});
