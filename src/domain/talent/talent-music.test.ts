import { describe, expect, it } from 'vitest';

import { searchSongKeys, videoIdsOfSongs } from '../song/song-search';
import { groupSongs } from '../song/song-tags';
import { listSongs, type MusicVideo } from '../video/music';
import { buildMusicHighlights } from './music-highlights';
import {
  activeTab,
  batchByYear,
  buildSongList,
  buildSongSteps,
  groupByYear,
  hasKindChips,
  headerArtOf,
  MAX_QUERY_LENGTH,
  MUSIC_TABS,
  musicTabOf,
  parseBatchStart,
  parseTalentMusicParams,
  ROWS_PER_LOAD,
  resolveState,
  rowBadgeOf,
  songCounts,
  splitMusicTabs,
  tabLinkState,
  talentMusicHref,
  talentMusicVideos,
  talentSongGroups,
  visibleTabs,
} from './talent-music';

const video = (id: string, date: string, over: Partial<MusicVideo> = {}): MusicVideo => ({
  id,
  title: id,
  hostId: 'me',
  participantIds: ['me'],
  startedAt: `${date}T03:00:00.000Z`,
  durationMin: 4,
  kind: 'solo',
  tags: ['cover'],
  viewCount: 100,
  likeCount: null,
  commentCount: null,
  ...over,
});
const ids = (list: readonly { id: string }[]) => list.map((v) => v.id);
const NONE = new Set<string>();

/**
 * One talent's music, with every kind of video the page has to place: hosted and
 * guest songs, originals and covers, solo and collab, hidden views, Shorts (one a
 * karaoke Short, one a dance Short), karaoke streams and dance covers.
 */
const CATALOG: MusicVideo[] = [
  video('orig-new', '2026-10-24', { tags: ['original'], viewCount: 1_437_000 }),
  video('orig-collab', '2026-02-28', {
    tags: ['original'],
    hostId: 'marine',
    participantIds: ['marine', 'me'],
    kind: 'collab',
    viewCount: 4_886_000,
  }),
  video('cover-hidden', '2025-08-09', { viewCount: null }),
  video('cover-collab', '2025-04-03', { kind: 'collab', participantIds: ['me', 'toko'] }),
  video('orig-old', '2018-11-22', { tags: ['original'], viewCount: 9_000_000 }),
  video('cover-first', '2018-04-30', { viewCount: 2_000_000 }),
  video('both-tags', '2024-03-22', { tags: ['cover', 'original'], viewCount: 190_000_000 }),
  video('short', '2026-11-01', { durationMin: 1 }),
  video('hashtag-short', '2026-11-02', { durationMin: 2, title: 'サビ #shorts' }),
  video('karaoke-short', '2026-11-03', { durationMin: 1, tags: ['cover', 'singing_stream'] }),
  video('dance-short', '2026-11-04', { durationMin: 1, title: '踊ってみた' }),
  video('karaoke', '2026-11-05', { durationMin: 120, tags: ['cover', 'singing_stream'] }),
  video('long-live', '2026-11-06', { durationMin: 90 }),
  video('dance', '2026-11-07', { title: '踊ってみた' }),
  video('dance-tag', '2026-11-08', { tags: ['dance'] }),
  video('sung-dance', '2026-11-09', { title: '歌って踊ってみた' }),
];

describe('splitMusicTabs', () => {
  const tabs = splitMusicTabs(CATALOG);

  it('puts every video in exactly one tab', () => {
    const all = MUSIC_TABS.flatMap((tab) => ids(tabs[tab]));
    expect(all.sort()).toEqual(ids(CATALOG).sort());
    for (const v of CATALOG) expect(tabs[musicTabOf(v)]).toContain(v);
  });

  it('karaoke and dance Shorts are Shorts; a sung dance is a song', () => {
    expect(ids(tabs.shorts)).toEqual(['short', 'hashtag-short', 'karaoke-short', 'dance-short']);
    expect(ids(tabs.karaoke)).toEqual(['karaoke', 'long-live']);
    expect(ids(tabs.dance)).toEqual(['dance', 'dance-tag']);
    expect(ids(tabs.songs)).toContain('sung-dance');
  });
});

/**
 * #428: the talent page, this page's header, the tabs, the chips and the list all
 * count the same songs.
 */
describe('one set of counts', () => {
  const tabs = splitMusicTabs(CATALOG);
  const header = songCounts(tabs);
  const list = buildSongList(tabs.songs, {}, [], NONE);

  it('the 歌 tab is exactly the songs the talent page picks from', () => {
    expect(ids(tabs.songs)).toEqual(ids(listSongs(CATALOG)));
    const highlights = buildMusicHighlights(CATALOG, 'me');
    for (const picked of [...highlights.top, ...highlights.originals]) {
      expect(ids(tabs.songs)).toContain(picked.id);
    }
  });

  it('the header, the tab, すべて and the list are one number', () => {
    expect(header.songs).toBe(8);
    expect(tabs.songs).toHaveLength(header.songs);
    expect(list.chips.all).toBe(header.songs);
    expect(list.items).toHaveLength(header.songs);
  });

  it('originals and covers add up to the songs, and match their chips', () => {
    expect(header).toEqual({ songs: 8, originals: 4, covers: 4 });
    expect(list.chips.type).toEqual({ original: header.originals, cover: header.covers });
  });

  it('solo and collab add up to the songs too', () => {
    expect(list.chips.mode.solo + list.chips.mode.collab).toBe(header.songs);
  });

  it('a chip shows as many videos as its count', () => {
    for (const type of ['original', 'cover'] as const) {
      expect(buildSongList(tabs.songs, { type }, [], NONE).items).toHaveLength(
        list.chips.type[type],
      );
    }
    for (const mode of ['solo', 'collab'] as const) {
      expect(buildSongList(tabs.songs, { mode }, [], NONE).items).toHaveLength(
        list.chips.mode[mode],
      );
    }
  });

  it('the year headings add up to the list', () => {
    const years = groupByYear(list.items);
    expect(years.reduce((sum, year) => sum + year.items.length, 0)).toBe(header.songs);
    expect(years.map((y) => y.year)).toEqual([2026, 2025, 2024, 2018]);
  });

  it("the talent page's most viewed songs come first here too", () => {
    const byViews = buildSongList(tabs.songs, { sort: 'views' }, [], NONE).items;
    const { top } = buildMusicHighlights(CATALOG, 'me');
    expect(ids(byViews.slice(0, top.length))).toEqual(ids(top));
    // A hidden count is last, never read as 0.
    expect(byViews.at(-1)?.id).toBe('cover-hidden');
  });

  it('every tab counts what it lists', () => {
    for (const tab of MUSIC_TABS) {
      const tabList = buildSongList(tabs[tab], {}, [], NONE);
      expect(tabList.chips.all).toBe(tabs[tab].length);
      expect(tabList.items).toHaveLength(tabs[tab].length);
    }
  });
});

describe('buildSongList', () => {
  it('equal views go oldest first, as on the talent page', () => {
    const tied = [
      video('mid', '2025-01-01', { viewCount: 500 }),
      video('new', '2026-01-01', { viewCount: 500 }),
      video('old', '2024-01-01', { viewCount: 500 }),
      video('top', '2023-01-01', { viewCount: 900 }),
      video('hidden-new', '2026-06-01', { viewCount: null }),
      video('hidden-old', '2020-06-01', { viewCount: null }),
    ];
    expect(ids(buildSongList(tied, { sort: 'views' }, [], NONE).items)).toEqual([
      'top',
      'old',
      'mid',
      'new',
      'hidden-old',
      'hidden-new',
    ]);
  });

  it('「この7日で伸びた順」: most gained first, a song with no record last (#432)', () => {
    const songs = [
      video('a', '2025-01-01', { viewCount: 500 }),
      video('b', '2025-02-01', { viewCount: 900 }),
      video('zero', '2025-03-01', { viewCount: 100 }),
      video('none-big', '2025-04-01', { viewCount: 9_000 }),
      video('none', '2025-05-01', { viewCount: 10 }),
      video('tie', '2024-01-01', { viewCount: 800 }),
    ];
    const g = (views: number) => ({ views, days: 7 });
    const gains = { a: g(300), b: g(300), zero: g(0), tie: g(50) };
    expect(ids(buildSongList(songs, { sort: 'gain' }, [], NONE, gains).items)).toEqual([
      // Equal gains go by views.
      'b',
      'a',
      'tie',
      'zero',
      // No gain known: after a 0, most viewed first.
      'none-big',
      'none',
    ]);
    // Without the rollup every song has no gain: the order is by views.
    expect(ids(buildSongList(songs, { sort: 'gain' }, [], NONE).items)).toEqual(
      ids(buildSongList(songs, { sort: 'views' }, [], NONE).items),
    );
  });

  it('a search narrows the list and its counts together', () => {
    const tabs = splitMusicTabs(CATALOG);
    const list = buildSongList(tabs.songs, { q: 'collab', type: 'cover' }, [], NONE);
    expect(ids(list.items)).toEqual(['cover-collab']);
    expect(list.chips).toEqual({
      all: 2,
      type: { original: 1, cover: 1 },
      mode: { solo: 0, collab: 1 },
    });
  });

  it('finds every video of a song the search names', () => {
    const tabs = splitMusicTabs(CATALOG);
    const list = buildSongList(tabs.songs, { q: 'comet' }, [], new Set(['orig-old']));
    expect(ids(list.items)).toEqual(['orig-old']);
  });
});

describe('tabs', () => {
  it('opens the first tab with videos, and shows only those', () => {
    const onlyShorts = splitMusicTabs([video('s', '2026-01-01', { durationMin: 1 })]);
    expect(activeTab(onlyShorts, undefined)).toBe('shorts');
    expect(visibleTabs(onlyShorts, 'shorts')).toEqual(['shorts']);
    const full = splitMusicTabs(CATALOG);
    expect(visibleTabs(full, 'songs')).toEqual(['songs', 'dance', 'shorts', 'karaoke']);
  });

  it('a link to an empty tab opens one with videos instead', () => {
    const tabs = splitMusicTabs([video('a', '2026-01-01')]);
    expect(activeTab(tabs, 'dance')).toBe('songs');
    expect(activeTab(tabs, 'karaoke')).toBe('songs');
    expect(visibleTabs(tabs, activeTab(tabs, 'dance'))).toEqual(['songs']);
    expect(activeTab(splitMusicTabs([]), 'shorts')).toBe('songs');
  });
});

describe('kind chips', () => {
  it('only the 歌 tab has them', () => {
    expect(MUSIC_TABS.filter(hasKindChips)).toEqual(['songs']);
  });

  it('a Short, a dance cover or a 歌枠 keeps its own badge, so its tags are no kind', () => {
    const tabs = splitMusicTabs(CATALOG);
    // The Shorts tab's videos carry cover tags, but each shows as a Short: a 歌って
    // みた chip there would count videos whose badge says otherwise.
    expect(buildSongList(tabs.shorts, {}, [], NONE).chips.type.cover).toBe(4);
    for (const tab of ['shorts', 'dance', 'karaoke'] as const) {
      expect(resolveState(tabs, { tab, type: 'cover' })).toEqual({ tab });
      expect(resolveState(tabs, { tab, type: 'original', mode: 'solo' })).toEqual({
        tab,
        mode: 'solo',
      });
    }
    expect(resolveState(tabs, { tab: 'songs', type: 'cover' })).toEqual({
      tab: 'songs',
      type: 'cover',
    });
  });

  it('a link to an empty tab with a kind keeps the kind only if it lands on 歌', () => {
    const onlyShorts = splitMusicTabs([video('s', '2026-01-01', { durationMin: 1 })]);
    expect(resolveState(onlyShorts, { tab: 'songs', type: 'cover' })).toEqual({ tab: 'shorts' });
  });
});

describe('batches', () => {
  it('a batch starts at a whole, positive number of batches', () => {
    expect(parseBatchStart(String(ROWS_PER_LOAD))).toBe(ROWS_PER_LOAD);
    expect(parseBatchStart(String(ROWS_PER_LOAD * 3))).toBe(ROWS_PER_LOAD * 3);
    for (const value of [null, '', '0', '-96', '95', '97', '1e3', ' 96', '96.0', '99999999']) {
      expect(parseBatchStart(value)).toBeNull();
    }
  });

  it('cuts a batch by year, each year with its full count, and the batches add up', () => {
    const items = [
      ...Array.from({ length: 3 }, (_, i) => video(`a${i}`, `2026-0${i + 1}-01`)),
      ...Array.from({ length: 4 }, (_, i) => video(`b${i}`, `2025-0${i + 1}-01`)),
    ].sort((x, y) => y.startedAt.localeCompare(x.startedAt));
    const first = batchByYear(items, 0, 5);
    const second = batchByYear(items, 5, 5);
    expect(first.map((g) => [g.year, g.items.length, g.total])).toEqual([
      [2026, 3, 3],
      [2025, 2, 4],
    ]);
    expect(second.map((g) => [g.year, g.items.length, g.total])).toEqual([[2025, 2, 4]]);
    expect([...first, ...second].flatMap((g) => ids(g.items))).toEqual(ids(items));
    expect(batchByYear(items, 10, 5)).toEqual([]);
  });
});

describe('karaoke streams outside the music catalog (#428)', () => {
  // Tagged `singing_stream` only, so `getMusicCatalog` (and `/music`) never has it.
  const singingOnly = video('UpEPkPg8YP4', '2026-11-10', {
    durationMin: 40,
    tags: ['singing_stream'],
  });
  const singingShort = video('sing-short', '2026-11-11', {
    durationMin: 1,
    tags: ['singing_stream'],
  });

  it('lists them in 歌枠 (or Shorts) and leaves the song counts as they were', () => {
    const before = splitMusicTabs(talentMusicVideos(CATALOG, [], 'me'));
    const videos = talentMusicVideos(CATALOG, [singingOnly, singingShort], 'me');
    const after = splitMusicTabs(videos);
    expect(ids(after.karaoke)).toContain('UpEPkPg8YP4');
    expect(ids(after.shorts)).toContain('sing-short');
    expect(songCounts(after)).toEqual(songCounts(before));
    expect(ids(after.songs)).toEqual(ids(before.songs));
    expect(ids(videos)).toEqual(
      [...ids(CATALOG), 'UpEPkPg8YP4', 'sing-short'].sort((a, b) => {
        const date = (id: string) =>
          [...CATALOG, singingOnly, singingShort].find((v) => v.id === id)?.startedAt ?? '';
        return date(b).localeCompare(date(a)) || a.localeCompare(b);
      }),
    );
  });

  it('keeps a short one in 歌枠, but a short cover with the tag is a song (#624)', () => {
    const outside = video('sing-4min', '2026-11-12', { durationMin: 4, tags: ['singing_stream'] });
    const cover = video('cover-4min', '2026-11-13', {
      durationMin: 4,
      tags: ['cover', 'singing_stream'],
    });
    const tabs = splitMusicTabs(talentMusicVideos([cover], [outside], 'me'));
    expect(ids(tabs.karaoke)).toEqual(['sing-4min']);
    expect(ids(tabs.songs)).toEqual(['cover-4min']);
  });

  it('a talent with only a karaoke stream gets the 歌枠 tab, not the empty page', () => {
    const videos = talentMusicVideos([], [singingOnly], 'me');
    const tabs = splitMusicTabs(videos);
    expect(videos).toHaveLength(1);
    expect(activeTab(tabs, undefined)).toBe('karaoke');
    expect(activeTab(tabs, parseTalentMusicParams({ karaoke: '1' }).tab)).toBe('karaoke');
  });

  it("keeps only this talent's catalog videos, and never lists a video twice", () => {
    const someoneElse = video('theirs', '2026-01-01', { hostId: 'x', participantIds: ['x'] });
    const videos = talentMusicVideos([...CATALOG, someoneElse], [CATALOG[9]], 'me');
    // CATALOG[9] is `karaoke-short`: in the catalog and karaoke both.
    expect(ids(videos)).not.toContain('theirs');
    expect(new Set(ids(videos)).size).toBe(videos.length);
  });
});

describe('row badges', () => {
  const tabs = splitMusicTabs(CATALOG);

  it('a row on Shorts or 歌枠 says so, whatever its tags', () => {
    for (const v of tabs.shorts) expect(rowBadgeOf('shorts', v)).toBe('shorts');
    for (const v of tabs.karaoke) expect(rowBadgeOf('karaoke', v)).toBe('karaoke');
    for (const v of tabs.dance) expect(rowBadgeOf('dance', v)).toBe('dance');
  });

  it('a row on 歌 shows its kind', () => {
    expect(rowBadgeOf('songs', CATALOG[0])).toBe('original');
    expect(rowBadgeOf('songs', CATALOG[2])).toBe('cover');
  });
});

describe('tab links', () => {
  const state = { tab: 'songs', type: 'cover', mode: 'collab', sort: 'views', q: 'a' } as const;

  it('the open tab keeps the whole view', () => {
    expect(tabLinkState(state, 'songs')).toEqual(state);
  });

  it('another tab keeps the search, solo/collab and sort, and drops a kind it has no chip for', () => {
    expect(tabLinkState(state, 'shorts')).toEqual({
      tab: 'shorts',
      mode: 'collab',
      sort: 'views',
      q: 'a',
    });
    expect(tabLinkState({ tab: 'shorts', q: 'a' }, 'songs')).toEqual({ tab: 'songs', q: 'a' });
  });

  it('the open tab link finds what the current view finds', () => {
    const tabs = splitMusicTabs(CATALOG);
    const view = { tab: 'songs', q: 'collab', type: 'cover', sort: 'views' } as const;
    const query = Object.fromEntries(
      new URL(talentMusicHref('/m', tabLinkState(view, 'songs')), 'https://x.test').searchParams,
    );
    const again = resolveState(tabs, parseTalentMusicParams(query));
    expect(ids(buildSongList(tabs.songs, again, [], NONE).items)).toEqual(['cover-collab']);
  });
});

describe('the URL', () => {
  it('reads and writes the 7-day sort, and drops an unknown one (#432)', () => {
    expect(parseTalentMusicParams({ sort: 'gain' }).sort).toBe('gain');
    expect(parseTalentMusicParams({ sort: 'nope' }).sort).toBeUndefined();
    expect(talentMusicHref('/ja/talents/suisei/music', { sort: 'gain' })).toBe(
      '/ja/talents/suisei/music?sort=gain',
    );
  });

  it('round-trips, with the defaults left out', () => {
    const state = { tab: 'shorts', type: 'original', mode: 'collab', sort: 'views', q: 'a b' };
    const href = talentMusicHref('/ja/talents/suisei/music', state as never);
    expect(href).toBe(
      '/ja/talents/suisei/music?tab=shorts&type=original&mode=collab&sort=views&q=a+b',
    );
    const query = Object.fromEntries(new URL(href, 'https://x.test').searchParams);
    expect(parseTalentMusicParams(query)).toEqual(state);
    expect(talentMusicHref('/m', { tab: 'songs', sort: 'new' })).toBe('/m');
  });

  it.each([
    [{ shorts: 'include' }, 'shorts'],
    [{ shorts: 'only' }, 'shorts'],
    [{ karaoke: '1' }, 'karaoke'],
    [{ shorts: 'include', karaoke: '1' }, 'shorts'],
    [{ shorts: 'exclude' }, undefined],
    [{ tab: 'songs', shorts: 'only' }, undefined],
    [{ tab: 'nope' }, undefined],
  ])('reads older links: %o', (params, tab) => {
    expect(parseTalentMusicParams(params).tab).toBe(tab);
  });

  it('cuts a search to 100 characters', () => {
    expect(MAX_QUERY_LENGTH).toBe(100);
    expect(parseTalentMusicParams({ q: 'あ'.repeat(500) }).q).toBe('あ'.repeat(100));
    // By character, not UTF-16 unit: an emoji is never cut in half.
    expect(parseTalentMusicParams({ q: '🎤'.repeat(150) }).q).toBe('🎤'.repeat(100));
    expect(talentMusicHref('/m', parseTalentMusicParams({ q: 'x'.repeat(300) }))).toBe(
      `/m?q=${'x'.repeat(100)}`,
    );
  });

  it('ignores what it does not know', () => {
    expect(
      parseTalentMusicParams({ type: 'x', mode: 'y', sort: 'z', q: '  ', page: '3', n: '192' }),
    ).toEqual({});
  });
});

describe('buildSongSteps', () => {
  const songs = splitMusicTabs(CATALOG).songs;

  it('is the first song, first original, most viewed and latest original, oldest first', () => {
    expect(buildSongSteps(songs).map((s) => [s.video.id, s.kinds])).toEqual([
      ['cover-first', ['debut']],
      ['orig-old', ['first_original']],
      ['both-tags', ['most_viewed']],
      ['orig-new', ['latest_original']],
    ]);
  });

  it('one song can be several steps', () => {
    const only = [video('one', '2020-01-01', { tags: ['original'] })];
    expect(buildSongSteps(only)).toEqual([
      { video: only[0], kinds: ['debut', 'first_original', 'most_viewed'] },
    ]);
    expect(buildSongSteps([])).toEqual([]);
  });

  it('a hidden view count is never the most viewed', () => {
    const steps = buildSongSteps([video('a', '2020-01-01', { viewCount: null })]);
    expect(steps[0].kinds).toEqual(['debut']);
  });
});

describe('headerArtOf', () => {
  it('newest originals first, then other songs, four at most', () => {
    expect(ids(headerArtOf(splitMusicTabs(CATALOG).songs))).toEqual([
      'orig-new',
      'orig-collab',
      'both-tags',
      'orig-old',
    ]);
  });

  it('two or one, never three', () => {
    const three = ['a', 'b', 'c'].map((id, i) => video(id, `2020-01-0${i + 1}`));
    expect(headerArtOf(three)).toHaveLength(2);
    expect(headerArtOf(three.slice(0, 1))).toHaveLength(1);
    expect(headerArtOf([])).toEqual([]);
  });
});

describe('groupByYear', () => {
  it('cuts years in Japan time', () => {
    // 2025-12-31 16:00 UTC is already 2026 in Japan.
    const items = [
      { startedAt: '2025-12-31T16:00:00.000Z' },
      { startedAt: '2025-12-31T14:00:00.000Z' },
    ];
    expect(groupByYear(items).map((g) => g.year)).toEqual([2026, 2025]);
  });
});

describe('talentSongGroups (#697)', () => {
  const same = (tag: string) => (tag === 'phony' ? 'フォニイ' : tag);
  const all = [
    video('mine-1', '2026-03-01', { tags: ['cover', 'フォニイ'] }),
    video('mine-2', '2026-02-01', { tags: ['cover', 'アイドル', 'メドレー'] }),
    video('other-1', '2026-01-03', { tags: ['cover', 'phony'], participantIds: ['toko'] }),
    video('other-2', '2026-01-02', { tags: ['cover', 'アイドル'], participantIds: ['toko'] }),
    video('other-3', '2026-01-01', { tags: ['cover', '王道アイドル'], participantIds: ['toko'] }),
  ];
  const groups = groupSongs(all, new Set(['cover']), same);
  const mine = talentMusicVideos(all, [], 'me');
  const songs = talentSongGroups(groups, mine);

  it('keeps only the songs they have a video of, with everyone’s count', () => {
    expect(new Map([...songs].map(([key, song]) => [key, song.total]))).toEqual(
      new Map([
        ['フォニイ', 2],
        ['アイドル', 2],
        ['メドレー', 1],
      ]),
    );
  });

  // `phony` is a spelling only someone else's video uses, and 王道 is a song they don't have.
  it.each([
    'フォニイ',
    'phony',
    'アイドル',
    'アイ',
    'メド',
    '王道',
    'x',
  ])('a search for %s finds the same videos of theirs as in the whole catalog', (q) => {
    const ownIds = new Set(ids(mine));
    const whole = videoIdsOfSongs(groups, searchSongKeys(q, groups, same));
    const own = videoIdsOfSongs(songs, searchSongKeys(q, songs, same));
    expect(own).toEqual(new Set([...whole].filter((id) => ownIds.has(id))));
  });
});
