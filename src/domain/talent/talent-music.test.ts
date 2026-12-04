import { describe, expect, it } from 'vitest';

import { listSongs, type MusicVideo } from '../video/music';
import { buildMusicHighlights } from './music-highlights';
import {
  activeTab,
  buildSongList,
  buildSongSteps,
  groupByYear,
  hasKindChips,
  headerArtOf,
  MUSIC_TABS,
  musicTabOf,
  parseTalentMusicParams,
  ROWS_PER_LOAD,
  resolveState,
  rowsToSend,
  songCounts,
  splitMusicTabs,
  talentMusicHref,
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
  it('sends whole batches, at least one', () => {
    expect(rowsToSend({})).toBe(ROWS_PER_LOAD);
    expect(rowsToSend({ n: 1 })).toBe(ROWS_PER_LOAD);
    expect(rowsToSend({ n: ROWS_PER_LOAD + 1 })).toBe(ROWS_PER_LOAD * 2);
    expect(rowsToSend({ n: ROWS_PER_LOAD * 3 })).toBe(ROWS_PER_LOAD * 3);
  });

  it('?n= round-trips, rounded up to a batch, and the first batch is left out', () => {
    const base = '/ja/talents/suisei/music';
    const href = talentMusicHref(base, { tab: 'shorts', n: ROWS_PER_LOAD * 2 });
    expect(href).toBe(`${base}?tab=shorts&n=${ROWS_PER_LOAD * 2}`);
    expect(parseTalentMusicParams({ tab: 'shorts', n: String(ROWS_PER_LOAD * 2) })).toEqual({
      tab: 'shorts',
      n: ROWS_PER_LOAD * 2,
    });
    expect(parseTalentMusicParams({ n: String(ROWS_PER_LOAD + 5) }).n).toBe(ROWS_PER_LOAD * 2);
    expect(talentMusicHref(base, { n: ROWS_PER_LOAD })).toBe(base);
    for (const n of ['0', '-5', 'x', '1.5', String(ROWS_PER_LOAD)]) {
      expect(parseTalentMusicParams({ n }).n).toBeUndefined();
    }
  });
});

describe('the URL', () => {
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

  it('ignores what it does not know', () => {
    expect(parseTalentMusicParams({ type: 'x', mode: 'y', sort: 'z', q: '  ', page: '3' })).toEqual(
      {},
    );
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
