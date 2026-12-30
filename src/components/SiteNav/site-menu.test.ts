import { describe, expect, it } from 'vitest';

import en from '@/i18n/dictionaries/en.json';
import ja from '@/i18n/dictionaries/ja.json';

import { isInSection, menuBranches, menuHrefOf, menuSections } from './site-menu';

describe('the menu’s links (#636)', () => {
  it('has the whole site in order, with the owner’s words', () => {
    const lines = menuSections('ja', ja.nav).map((it) => [
      `${it.english} ${it.label} ${it.href}`,
      ...it.under.map((link) => `${link.label} ${link.href}`),
    ]);
    expect(lines).toEqual([
      ['Music 楽曲 /ja/music', '曲の一覧 /ja/music/songs'],
      [
        'Talents タレント /ja/talents',
        'アクティビティ /ja/talents?view=activity',
        'コラボ /ja/talents?view=collab',
      ],
      ['Lives ライブ /ja/lives', 'カレンダー /ja/lives?view=calendar'],
      ['Tags タグ /ja/tags'],
    ]);
    expect(menuBranches('en')).toEqual([
      { href: '/en/branches/jp', label: 'hololive JP' },
      { href: '/en/branches/en', label: 'hololive EN' },
      { href: '/en/branches/id', label: 'hololive ID' },
    ]);
  });

  it('says each section only once in English, with the same words (#650)', () => {
    const sections = menuSections('en', en.nav);
    expect(sections.map((it) => it.english)).toEqual([undefined, undefined, undefined, undefined]);
    expect(menuSections('ja', ja.nav).map((it) => it.english)).toEqual(
      sections.map((it) => it.label),
    );
  });

  it.each([
    ['/ja/talents', '', '/ja/talents'],
    ['/ja/talents', 'view=activity', '/ja/talents?view=activity'],
    ['/ja/talents', 'talent=pekora&view=collab', '/ja/talents?view=collab'],
    ['/ja/talents', 'view=nothing', '/ja/talents'],
    ['/ja/talents', 'branch=en', '/ja/talents'],
    ['/ja/lives', 'view=calendar&year=2025', '/ja/lives?view=calendar'],
    ['/ja/lives', 'kind=solo', '/ja/lives'],
    ['/ja/music', 'q=a', '/ja/music'],
    ['/ja/music/songs', '', '/ja/music/songs'],
    // One person's page is in the section, but is not a page the menu has.
    ['/ja/talents/pekora', 'view=collab', '/ja/talents/pekora'],
  ])('%s?%s is %s', (pathname, query, href) => {
    expect(menuHrefOf('ja', pathname, query)).toBe(href);
  });

  it('knows a section from a path that only starts like it', () => {
    expect(isInSection('/ja/music', '/ja/music')).toBe(true);
    expect(isInSection('/ja/music/songs/x', '/ja/music')).toBe(true);
    expect(isInSection('/ja/musical', '/ja/music')).toBe(false);
  });
});
