import { describe, expect, it } from 'vitest';

import en from '@/i18n/dictionaries/en.json';
import ja from '@/i18n/dictionaries/ja.json';

import { TALENTS } from './hololive';
import {
  findPenlight,
  PENLIGHT_COLORS,
  PENLIGHT_COLORS_REVIEWED_ON,
  PENLIGHT_ENTRIES,
  PENLIGHT_SOURCES,
  type PenlightColor,
  type PenlightFes,
} from './penlight-colors';

describe('PENLIGHT_ENTRIES', () => {
  it('lists each talent once, and only talents in the roster', () => {
    const ids = PENLIGHT_ENTRIES.map((entry) => entry.talentId);
    expect(new Set(ids).size).toBe(ids.length);
    const roster = new Set(TALENTS.map((talent) => talent.id));
    expect(ids.filter((id) => !roster.has(id))).toEqual([]);
  });

  it('only uses the 12 official colours, and fes. with a source', () => {
    expect(new Set(PENLIGHT_COLORS).size).toBe(12);
    const allFes = Object.keys(PENLIGHT_SOURCES);
    for (const { color, fes } of PENLIGHT_ENTRIES) {
      expect(PENLIGHT_COLORS).toContain(color);
      expect(allFes).toContain(fes);
    }
  });

  it('has the expected number of people from each list, and leaves out only six', () => {
    const from = (fes: PenlightFes) => PENLIGHT_ENTRIES.filter((entry) => entry.fes === fes);
    expect(from('7th')).toHaveLength(61);
    expect(from('6th')).toHaveLength(7);
    expect(from('5th')).toHaveLength(4);
    const missing = TALENTS.filter(({ id }) => !findPenlight(id)).map(({ id }) => id);
    // Two aren't in these lists. The other four debuted after the newest one.
    expect(missing.sort()).toEqual([
      'achichi-mela',
      'hyakuto-kyoko',
      'kiryu-coco',
      'sorashina-sopia',
      'suzuna-tsuzuri',
      'tsukumo-sana',
    ]);
  });

  // Counted by hand on the images, so a changed colour fails here.
  it('has the expected number of people for each colour', () => {
    const counts = PENLIGHT_COLORS.map((color) => [
      color,
      PENLIGHT_ENTRIES.filter((entry) => entry.color === color).length,
    ]);
    expect(Object.fromEntries(counts)).toEqual({
      RED: 11,
      BLUE: 7,
      WHITE: 5,
      ORANGE: 5,
      GREEN: 4,
      PURPLE: 6,
      PINK: 7,
      YELLOW: 6,
      'LIGHT GREEN': 5,
      'LIGHT BLUE': 6,
      'LIGHT PINK': 8,
      VIOLET: 2,
    });
  });

  it.each<[string, PenlightColor, PenlightFes]>([
    // Three people with a different colour in an older list.
    ['irys', 'PINK', '7th'],
    ['azki', 'PINK', '7th'],
    ['nanashi-mumei', 'LIGHT GREEN', '6th'],
    // Colours that are easy to mix up.
    ['nekomata-okayu', 'PURPLE', '7th'],
    ['towa', 'VIOLET', '7th'],
    ['aki-rosenthal', 'LIGHT GREEN', '7th'],
    // Everyone else from the older lists.
    ['akai-haato', 'RED', '6th'],
    ['murasaki-shion', 'PURPLE', '6th'],
    ['korone', 'YELLOW', '6th'],
    ['kanata', 'LIGHT BLUE', '6th'],
    ['gawr-gura', 'BLUE', '6th'],
    ['hiodoshi-ao', 'BLUE', '6th'],
    ['minato-aqua', 'LIGHT PINK', '5th'],
    ['sakamata-chloe', 'RED', '5th'],
    ['watson-amelia', 'YELLOW', '5th'],
    ['ceres-fauna', 'LIGHT GREEN', '5th'],
  ])('uses the newest listing for %s', (talentId, color, fes) => {
    expect(findPenlight(talentId)).toEqual({ talentId, color, fes });
  });

  it('has nothing for an unknown ID', () => {
    expect(findPenlight('unknown')).toBeNull();
  });
});

describe('the sources', () => {
  it('are different pages on the official fes. sites', () => {
    const urls = Object.values(PENLIGHT_SOURCES);
    expect(new Set(urls).size).toBe(urls.length);
    for (const url of urls) {
      expect(url).toMatch(/^https:\/\/hololivesuperexpo\d*\.hololivepro\.com\/(\d+\/)?fes\/cast$/);
    }
  });

  it('were checked on a real day', () => {
    const date = new Date(`${PENLIGHT_COLORS_REVIEWED_ON}T00:00:00Z`);
    expect(date.toISOString().slice(0, 10)).toBe(PENLIGHT_COLORS_REVIEWED_ON);
  });
});

describe.each([
  ['Japanese', ja.talent.penlight],
  ['English', en.talent.penlight],
])('the %s dictionary', (_language, { line, colors }) => {
  it('has a different name for every colour, and no other colours', () => {
    expect(Object.keys(colors).sort()).toEqual([...PENLIGHT_COLORS].sort());
    const names = Object.values(colors);
    expect(names.filter((name) => name.trim() === '')).toEqual([]);
    expect(new Set(names).size).toBe(names.length);
  });

  it('shows the colour with the hololive fes. it is from', () => {
    expect(line).toContain('{color}');
    // Non-breaking spaces, so the text in the parentheses stays together if it fits.
    expect(line).toMatch(/[(（]hololive\u00a0\{fes\}\u00a0fes\.[)）]$/);
  });
});

it('keeps the official names in English, in normal case', () => {
  for (const color of PENLIGHT_COLORS) {
    expect(en.talent.penlight.colors[color]).toBe(color[0] + color.slice(1).toLowerCase());
  }
});
