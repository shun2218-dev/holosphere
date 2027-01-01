import { describe, expect, it } from 'vitest';
import type { Talent } from '../types';
import {
  applyMusicCategoryGuards,
  buildFacetCounts,
  buildSongTagStoplist,
  DANCE_FORMAT_TAGS,
  filterMusicItems,
  HASHTAG_SHORTS_MAX_DURATION_MIN,
  isDance,
  isKaraoke,
  isShorts,
  KARAOKE_MIN_DURATION_MIN,
  listBranchSongs,
  MUSIC_CATEGORIES,
  MUSIC_PAGE_SIZE,
  MUSIC_SLICE_CATEGORIES,
  type MusicFilter,
  type MusicVideo,
  musicKindOf,
  normalizeForSearch,
  paginate,
  SHORTS_MAX_DURATION_MIN,
  SONG_RELEASE_MAX_DURATION_MIN,
  songDisplayKindOf,
  songTagsOf,
  stripFragmentMusicCategories,
  stripImplausibleMusicCategories,
} from './music';

const makeTalent = (overrides: Partial<Talent> & Pick<Talent, 'id'>): Talent => ({
  name: overrides.id,
  nameJp: null,
  generation: 'gen0',
  debutDate: '2018-01-01',
  birthday: null,
  color: '#ffffff',
  youtubeChannelId: null,
  ...overrides,
});

const suisei = makeTalent({
  id: 'hoshimachi-suisei',
  name: 'Hoshimachi Suisei',
  nameJp: '星街すいせい',
  generation: 'gen0',
});
const gura = makeTalent({ id: 'gawr-gura', name: 'Gawr Gura', generation: 'en_myth' });
const moona = makeTalent({ id: 'moona', name: 'Moona Hoshinova', generation: 'id_gen1' });
const roster = [suisei, gura, moona];
const NO_IDS: ReadonlySet<string> = new Set();

let nextId = 0;
const makeVideo = (overrides: Partial<MusicVideo> = {}): MusicVideo => ({
  id: `video-${(++nextId).toString().padStart(3, '0')}`,
  title: 'Some Song / Cover',
  hostId: suisei.id,
  participantIds: [suisei.id],
  startedAt: '2024-01-01T12:00:00.000Z',
  durationMin: 4,
  kind: 'solo',
  tags: ['cover', 'フォニイ'],
  viewCount: 1000,
  likeCount: 100,
  commentCount: 10,
  ...overrides,
});

describe('musicKindOf', () => {
  it('classifies cover and original', () => {
    expect(musicKindOf(['cover', 'フォニイ'])).toBe('cover');
    expect(musicKindOf(['original'])).toBe('original');
  });

  it('counts a cover∩original double-tag once, as original (ruling D8)', () => {
    expect(musicKindOf(['cover', 'original'])).toBe('original');
  });

  it('returns null for non-music tag sets', () => {
    expect(musicKindOf(['game', 'chatting'])).toBeNull();
    expect(musicKindOf([])).toBeNull();
  });
});

// #218 — the deterministic backstop for the classifier's 楽曲配信リンク failure
// class: a long stream whose description carries a song streaming-service link
// gets tagged cover/original even by the hardened prompt. Corpus-measured
// boundary: genuine single-song releases top out at 13 minutes; every legit
// 15+-minute cover/original is a karaoke live with a title release signal.
describe('stripImplausibleMusicCategories (#218)', () => {
  const longNoSignal = { title: '【#生スバル】沈黙のスバおか', durationMin: 57 };

  it('strips cover/original from a long stream without a title release signal', () => {
    expect(stripImplausibleMusicCategories(['cover'], longNoSignal)).toEqual(['other']);
    expect(stripImplausibleMusicCategories(['original'], longNoSignal)).toEqual(['other']);
  });

  it('keeps the non-music remainder and only falls back to other when none is left', () => {
    expect(
      stripImplausibleMusicCategories(['cover', 'chatting', 'スバおか'], longNoSignal),
    ).toEqual(['chatting', 'スバおか']);
    expect(stripImplausibleMusicCategories(['cover', 'スバおか'], longNoSignal)).toEqual([
      'スバおか',
      'other',
    ]);
  });

  it('never touches a release-length video', () => {
    expect(
      stripImplausibleMusicCategories(['cover', 'フォニイ'], { title: 'フォニイ', durationMin: 4 }),
    ).toEqual(['cover', 'フォニイ']);
    expect(
      stripImplausibleMusicCategories(['original'], {
        title: 'MV',
        durationMin: SONG_RELEASE_MAX_DURATION_MIN,
      }),
    ).toEqual(['original']);
  });

  it('never touches a long video whose title announces the release (karaoke 歌ってみた)', () => {
    expect(
      stripImplausibleMusicCategories(['cover', 'singing_stream'], {
        title: '【歌ってみた】アニソンメドレー',
        durationMin: 180,
      }),
    ).toEqual(['cover', 'singing_stream']);
  });

  it('passes non-music tag sets through unchanged', () => {
    expect(stripImplausibleMusicCategories(['game', 'Minecraft'], longNoSignal)).toEqual([
      'game',
      'Minecraft',
    ]);
  });
});

describe('stripImplausibleMusicCategories — dance (#189)', () => {
  it('strips `dance` from a long video with no release declaration', () => {
    const stripped = stripImplausibleMusicCategories(['dance', 'ビビデバ'], {
      title: '【雑談】ダンス練習しながら喋る',
      durationMin: SONG_RELEASE_MAX_DURATION_MIN + 1,
    });
    expect(stripped).not.toContain('dance');
    expect(stripped).toContain('other');
    expect(stripped).toContain('ビビデバ');
  });

  it('keeps `dance` on a long video whose title declares 踊ってみた', () => {
    const kept = stripImplausibleMusicCategories(['dance', 'ビビデバ'], {
      title: '【踊ってみた】ビビデバ',
      durationMin: SONG_RELEASE_MAX_DURATION_MIN + 30,
    });
    expect(kept).toEqual(['dance', 'ビビデバ']);
  });

  it('keeps `dance` on a normal-length dance cover', () => {
    const kept = stripImplausibleMusicCategories(['dance', 'ビビデバ'], {
      title: 'ビビデバ',
      durationMin: SONG_RELEASE_MAX_DURATION_MIN,
    });
    expect(kept).toEqual(['dance', 'ビビデバ']);
  });
});

describe('stripFragmentMusicCategories (#280)', () => {
  it('strips the music categories from a declared chorus-only fragment', () => {
    expect(
      stripFragmentMusicCategories(['cover', '3d', 'SUPER DUPER'], {
        title: '#SUPER DUPER サビだけ歌ってみた！ #shorts',
      }),
    ).toEqual(['3d', 'SUPER DUPER']);
    expect(stripFragmentMusicCategories(['dance'], { title: 'サビのみ踊ってみた' })).toEqual([
      'other',
    ]);
  });

  it('lets the fragment declaration outrank a release declaration', () => {
    // The title claims BOTH 歌ってみた and サビだけ; the fragment is the more
    // specific fact, so it wins — otherwise every fragment escapes via 歌ってみた.
    const stripped = stripFragmentMusicCategories(['cover'], {
      title: '#bvdiz サビだけ歌ってみた！ #shorts',
    });
    expect(stripped).toEqual(['other']);
  });

  // The ruling: the line is "did they perform the WHOLE song", not "is it a
  // polished release". These ~150 production videos are real performances.
  it('keeps releases whose audio or camera is merely unusual', () => {
    const keeps: string[] = [
      '【一発撮りで歌ってみた】MIXなし!!シンメトリー #Shorts',
      '【40日後に3D化の夢を叶えたい🎶】マリーゴールド 生歌で歌ってみた',
      '「My Soul, Your Beats!」歌って踊ってみた🪽推しカメラver',
      '【公式切り抜き】POLKATIC FINALE／Live Cover Clip Ver.【ねぽらぼ】',
      'Vtuberの生歌⁉️#オーバーライド MIX前晒してみた😇#shorts',
    ];
    for (const title of keeps) {
      expect(stripFragmentMusicCategories(['cover', 'シンメトリー'], { title })).toEqual([
        'cover',
        'シンメトリー',
      ]);
    }
  });

  it('passes non-music tag sets through unchanged', () => {
    expect(stripFragmentMusicCategories(['chatting'], { title: 'サビだけ歌う雑談' })).toEqual([
      'chatting',
    ]);
  });
});

describe('applyMusicCategoryGuards (#280)', () => {
  it('applies both deterministic guards at the single choke point', () => {
    // Long + no release signal → the #218 guard fires.
    expect(
      applyMusicCategoryGuards(['cover', 'chatting'], { title: '【雑談】', durationMin: 60 }),
    ).toEqual(['chatting']);
    // Short + fragment declaration → the #280 guard fires.
    expect(
      applyMusicCategoryGuards(['cover', 'shorts'], {
        title: 'サビだけ歌ってみた',
        durationMin: 1,
      }),
    ).toEqual(['shorts']);
    // Neither → untouched.
    expect(
      applyMusicCategoryGuards(['cover', 'フォニイ'], { title: 'フォニイ', durationMin: 4 }),
    ).toEqual(['cover', 'フォニイ']);
  });

  it('matches music categories whatever their case, as normalizeTags will store them (#356)', () => {
    // A 95-minute video with no release signal: `Cover` must not slip past and become `cover`.
    expect(applyMusicCategoryGuards(['Cover'], { title: '【雑談】', durationMin: 95 })).toEqual([
      'other',
    ]);
    expect(
      applyMusicCategoryGuards([' ORIGINAL ', 'Dance', 'Chatting', 'SUPER DUPER'], {
        title: '【雑談】',
        durationMin: 95,
      }),
    ).toEqual(['Chatting', 'SUPER DUPER']);
    // The fragment guard too.
    expect(
      applyMusicCategoryGuards(['COVER', 'Shorts'], {
        title: 'サビだけ歌ってみた',
        durationMin: 1,
      }),
    ).toEqual(['Shorts']);
    // A kept release keeps its tags exactly as given.
    expect(
      applyMusicCategoryGuards(['Cover', 'フォニイ'], { title: 'フォニイ', durationMin: 4 }),
    ).toEqual(['Cover', 'フォニイ']);
  });
});

describe('MUSIC_SLICE_CATEGORIES (#189)', () => {
  it('is the sung categories plus dance — the population every music surface reads', () => {
    expect([...MUSIC_SLICE_CATEGORIES]).toEqual(['cover', 'original', 'dance']);
    // The sung vocabulary stays two-valued: counts and facets are about singing.
    expect([...MUSIC_CATEGORIES]).toEqual(['cover', 'original']);
  });

  it('keeps dance out of the sung type facet, so /music?type=cover never lists a 踊ってみた', () => {
    const danced = makeVideo({ id: 'd', tags: ['dance', 'フォニイ'], title: 'フォニイ' });
    const sung = makeVideo({ id: 's', tags: ['cover', 'フォニイ'], title: 'フォニイ' });
    const kept = filterMusicItems([danced, sung], { types: ['cover'] }, []);
    expect(kept.map((v) => v.id)).toEqual(['s']);
  });
});

describe('songDisplayKindOf (badge display kind, issue #187)', () => {
  it('reads a sung cover as cover and an original as original', () => {
    expect(songDisplayKindOf({ tags: ['cover', 'フォニイ'], title: 'フォニイ / cover' })).toBe(
      'cover',
    );
    expect(songDisplayKindOf({ tags: ['original'], title: 'Stellar Stellar' })).toBe('original');
  });

  it('reads a dance cover as dance, overriding the ambiguous cover tag', () => {
    expect(
      songDisplayKindOf({
        tags: ['cover', 'モニタリング'],
        title: '【踊ってみた】モニタリング / DECO*27',
      }),
    ).toBe('dance');
    expect(songDisplayKindOf({ tags: ['dance', 'UNDEAD'], title: 'UNDEAD' })).toBe('dance');
  });

  it('keeps a sung-and-danced cover as cover (singing wins over dance)', () => {
    // Both by the vocabulary (cover + dance) and by the legacy title marker.
    expect(songDisplayKindOf({ tags: ['cover', 'dance'], title: 'ray' })).toBe('cover');
    expect(songDisplayKindOf({ tags: ['cover'], title: 'ray 歌って踊ってみた💖' })).toBe('cover');
  });

  it('defaults a tag-less row to cover', () => {
    expect(songDisplayKindOf({ tags: [], title: 'x' })).toBe('cover');
  });
});

describe('isShorts (composite, ruling D6 as amended)', () => {
  const plain = 'Some Song / Cover';

  it('is true via the tag even for a long video', () => {
    expect(isShorts({ tags: ['cover', 'shorts'], durationMin: 5, title: plain })).toBe(true);
  });

  it('is true via duration even without the tag (measured under-coverage)', () => {
    expect(isShorts({ tags: ['cover'], durationMin: SHORTS_MAX_DURATION_MIN, title: plain })).toBe(
      true,
    );
    expect(isShorts({ tags: ['cover'], durationMin: 0, title: plain })).toBe(true);
  });

  it('is false just above the duration boundary with no tag or hashtag', () => {
    expect(
      isShorts({ tags: ['cover'], durationMin: SHORTS_MAX_DURATION_MIN + 1, title: plain }),
    ).toBe(false);
  });

  it('honors an uploader #shorts hashtag on 2–3 minute videos (platform ceiling)', () => {
    expect(isShorts({ tags: ['original'], durationMin: 2, title: '新曲紹介 #shorts' })).toBe(true);
    expect(
      isShorts({
        tags: ['original'],
        durationMin: HASHTAG_SHORTS_MAX_DURATION_MIN,
        title: 'MV #Shorts #dance',
      }),
    ).toBe(true);
  });

  it('does NOT trust the hashtag on videos longer than the Shorts ceiling', () => {
    // Measured in production: 85–218-minute vertical karaoke lives carry
    // #shorts for feed reach — a live stream is never a Short.
    expect(
      isShorts({ tags: ['singing_stream', 'cover'], durationMin: 132, title: '歌枠 #shorts' }),
    ).toBe(false);
    expect(
      isShorts({
        tags: ['original'],
        durationMin: HASHTAG_SHORTS_MAX_DURATION_MIN + 1,
        title: 'MV #shorts',
      }),
    ).toBe(false);
  });

  it('matches the hashtag case-insensitively, but not bare "shorts" text', () => {
    expect(isShorts({ tags: ['original'], durationMin: 2, title: 'clip #SHORTS' })).toBe(true);
    expect(isShorts({ tags: ['original'], durationMin: 2, title: 'shorts collection' })).toBe(
      false,
    );
  });
});

describe('isKaraoke (composite, ruling D5)', () => {
  const karaoke = (tags: string[], durationMin: number, title = 'アイドル / 天音かなた(cover)') =>
    isKaraoke({ tags, durationMin, title });

  it.each([
    'cover',
    'original',
    'dance',
  ])('needs more than the tag on a %s short enough to be a release (#624)', (category) => {
    const tags = [category, 'singing_stream'];
    expect(karaoke(tags, 4)).toBe(false);
    expect(karaoke(tags, SONG_RELEASE_MAX_DURATION_MIN)).toBe(false);
    expect(karaoke(tags, SONG_RELEASE_MAX_DURATION_MIN + 1)).toBe(true);
  });

  it.each([
    '【歌枠】ちょっとだけ歌う',
    '【歌枠切り抜き】アイドル',
    'Karaoke clip: KING',
    'Short SINGING STREAM',
    '【UNARCHIVED】sing a song',
    'KARAOKE, very short',
    '【カラオケ配信】アイドル',
    '【カラオケ枠】アイドル',
    '【ｶﾗｵｹ配信】アイドル',
    '【ＫＡＲＡＯＫＥ】アイドル',
  ])('believes the tag on a short cover when the title says so too: %s', (title) => {
    expect(karaoke(['cover', 'singing_stream'], 4, title)).toBe(true);
    // The title alone never makes one.
    expect(karaoke(['cover'], 4, title)).toBe(false);
  });

  it.each([
    '【KARAOKE ON-VOCAL】Sweetest Scarlet -- Nerissa Ravencroft',
    'Song (Off Vocal / Karaoke Ver.)',
    'Song karaoke version',
    'Song【カラオケver】',
    'Song（カラオケ音源）',
    'Song【ＫＡＲＡＯＫＥ Ｖｅｒ．】',
    '【オリジナル曲】ChocoLove/癒月ちょこ【３周年記念配信】',
    '【Original Song】Singing in the rain',
    '【歌ってみた】KING',
  ])('takes a short release for a release: %s', (title) => {
    expect(karaoke(['original', 'singing_stream'], 3, title)).toBe(false);
  });

  // `getTalentKaraokeVideos` reads exactly these in SQL, so the 歌枠 tab must agree.
  it('believes the tag at any length without a music category (#428)', () => {
    expect(karaoke(['singing_stream'], 1)).toBe(true);
    expect(karaoke(['singing_stream', 'chatting'], SONG_RELEASE_MAX_DURATION_MIN)).toBe(true);
  });

  it('is true strictly above the duration threshold, false at it', () => {
    expect(karaoke(['cover'], KARAOKE_MIN_DURATION_MIN + 1)).toBe(true);
    expect(karaoke(['cover'], KARAOKE_MIN_DURATION_MIN)).toBe(false);
  });
});

describe('isDance (踊ってみた exclusion, issues #185 / #189)', () => {
  // Since #189 `dance` is a CATEGORY: on its own it means "danced, not sung".
  it('is true via the dance category alone', () => {
    expect(isDance({ tags: ['dance', 'モニタリング'], title: 'モニタリング' })).toBe(true);
  });

  // …and alongside a sung category it means 歌って踊ってみた, which belongs in the catalog —
  // the vocabulary now states this, so the title no longer has to prove it.
  it('is false for the dance category alongside cover/original (sung AND danced)', () => {
    expect(isDance({ tags: ['cover', 'dance', 'モニタリング'], title: 'モニタリング' })).toBe(
      false,
    );
    expect(isDance({ tags: ['original', 'dance', 'ray'], title: 'ray' })).toBe(false);
  });

  it('is true for a not-yet-normalized raw 踊ってみた or "dance cover" tag', () => {
    expect(isDance({ tags: ['cover', '踊ってみた'], title: 'x' })).toBe(true);
    expect(isDance({ tags: ['cover', 'dance cover'], title: 'x' })).toBe(true);
  });

  it('matches a legacy dance spelling case/width-insensitively (normalizeForSearch)', () => {
    expect(isDance({ tags: ['cover', 'Dance'], title: 'x' })).toBe(true);
  });

  // The tag is present on only ~31% of dance covers; the title 踊ってみた phrase is the
  // reliable signal for the rest (tagged only `cover`).
  it('is true via a 踊ってみた title even when only the cover tag is present', () => {
    expect(
      isDance({ tags: ['cover', 'モニタリング'], title: '【踊ってみた】モニタリング / DECO*27' }),
    ).toBe(true);
    expect(isDance({ tags: ['cover', 'UNDEAD'], title: 'UNDEAD 踊ってみた😸 #dance' })).toBe(true);
  });

  it('keeps a sung-and-danced cover (歌って踊ってみた) — singing makes it a 歌ってみた', () => {
    expect(isDance({ tags: ['cover', 'ray'], title: 'ray 歌って踊ってみた💖' })).toBe(false);
    expect(
      isDance({ tags: ['cover'], title: 'アイドル - Dance Song Cover 【踊って歌ってみた】' }),
    ).toBe(false);
  });

  it('does not catch a 踊ってみてね promo for an original song (no 踊ってみた phrase)', () => {
    expect(
      isDance({ tags: ['original'], title: 'サビを一緒に踊ってみてね【風真いろはオリジナル曲】' }),
    ).toBe(false);
  });

  it('is false for a plain song cover or original (no dance marker)', () => {
    expect(isDance({ tags: ['cover', 'フォニイ'], title: 'フォニイ / cover' })).toBe(false);
    expect(isDance({ tags: ['original', 'Stellar Stellar'], title: 'Stellar Stellar' })).toBe(
      false,
    );
    expect(isDance({ tags: [], title: 'x' })).toBe(false);
  });

  it('exposes the dance markers it keys on', () => {
    expect(DANCE_FORMAT_TAGS).toContain('dance');
    expect(DANCE_FORMAT_TAGS).toContain('踊ってみた');
  });
});

describe('normalizeForSearch', () => {
  it('folds NFKC width, case, and katakana → hiragana', () => {
    expect(normalizeForSearch('ＫＩＮＧ')).toBe('king');
    expect(normalizeForSearch('フォニイ')).toBe('ふぉにい');
    expect(normalizeForSearch('  Stellar   Stellar  ')).toBe('stellar stellar');
  });
});

describe('filterMusicItems', () => {
  const cover = makeVideo({ tags: ['cover', 'フォニイ'] });
  const original = makeVideo({ tags: ['original', 'Stellar Stellar'] });
  const short = makeVideo({ tags: ['cover', 'shorts'], durationMin: 1 });
  const karaoke = makeVideo({ tags: ['cover', 'singing_stream'], durationMin: 90 });
  const collab = makeVideo({
    tags: ['cover', 'KING'],
    kind: 'collab',
    hostId: gura.id,
    participantIds: [gura.id, moona.id],
  });
  const all = [cover, original, short, karaoke, collab];

  it('excludes shorts and karaoke by default (rulings D5/D6)', () => {
    expect(filterMusicItems(all, {}, roster)).toEqual([cover, original, collab]);
  });

  it('shows Shorts alone or with the regular videos', () => {
    expect(filterMusicItems(all, { formats: ['shorts'] }, roster)).toEqual([short]);
    expect(filterMusicItems(all, { formats: ['video', 'shorts'] }, roster)).toEqual([
      cover,
      original,
      short,
      collab,
    ]);
  });

  it('includes karaoke lives only when asked', () => {
    expect(filterMusicItems(all, { formats: ['video', 'karaoke'] }, roster)).toContain(karaoke);
  });

  it('filters by type and mode', () => {
    expect(filterMusicItems(all, { types: ['original'] }, roster)).toEqual([original]);
    expect(filterMusicItems(all, { modes: ['collab'] }, roster)).toEqual([collab]);
  });

  it('shows a video that is any of the values in a group, and passes every group (#708)', () => {
    expect(filterMusicItems(all, { types: ['cover', 'original'] }, roster)).toEqual([
      cover,
      original,
      collab,
    ]);
    expect(filterMusicItems(all, { branches: ['JP', 'EN'], types: ['cover'] }, roster)).toEqual([
      cover,
      collab,
    ]);
    expect(filterMusicItems(all, { formats: ['shorts', 'karaoke'] }, roster)).toEqual([
      short,
      karaoke,
    ]);
  });

  it('lets everything through a group with nothing chosen (#708)', () => {
    const none: MusicFilter = { formats: [], types: [], modes: [], branches: [] };
    expect(filterMusicItems(all, none, roster, NO_IDS)).toEqual(all);
  });

  it('filters by host branch via the roster', () => {
    expect(filterMusicItems(all, { branches: ['EN'] }, roster)).toEqual([collab]);
    expect(filterMusicItems(all, { branches: ['JP'] }, roster)).toEqual([cover, original]);
  });

  it('does not leak unknown hosts through a branch filter', () => {
    const stray = makeVideo({ hostId: 'not-in-roster', participantIds: ['not-in-roster'] });
    expect(filterMusicItems([stray], { branches: ['JP'] }, roster)).toEqual([]);
  });

  it('matches search against title, tags, and talent names in either language', () => {
    expect(filterMusicItems(all, { q: 'KING' }, roster, NO_IDS)).toEqual([collab]);
    expect(filterMusicItems(all, { q: '星街' }, roster, NO_IDS)).toEqual([cover, original]);
    expect(filterMusicItems(all, { q: 'moona' }, roster, NO_IDS)).toEqual([collab]);
  });

  it('matches hiragana queries against katakana tags (kana folding)', () => {
    expect(filterMusicItems(all, { q: 'ふぉにい' }, roster, NO_IDS)).toEqual([cover]);
  });

  it('matches full-width queries via NFKC', () => {
    expect(filterMusicItems(all, { q: 'ＫＩＮＧ' }, roster, NO_IDS)).toEqual([collab]);
  });
});

describe('listBranchSongs (#651)', () => {
  it('is what /music?branch= lists by default, in the same order', () => {
    const videos = [
      makeVideo({ id: 'newest', hostId: gura.id }),
      makeVideo({ id: 'other-branch' }),
      makeVideo({ id: 'short', hostId: gura.id, durationMin: 1 }),
      makeVideo({ id: 'karaoke', hostId: gura.id, durationMin: 90 }),
      makeVideo({ id: 'dance', hostId: gura.id, title: '踊ってみた', tags: ['dance'] }),
      makeVideo({ id: 'older', hostId: gura.id }),
    ];
    expect(listBranchSongs(videos, 'EN', roster).map(({ id }) => id)).toEqual(['newest', 'older']);
  });
});

describe('paginate', () => {
  const videos = Array.from({ length: 25 }, () => makeVideo());

  it('slices pages of MUSIC_PAGE_SIZE by default', () => {
    const page1 = paginate(videos, 1);
    expect(page1.items).toHaveLength(MUSIC_PAGE_SIZE);
    expect(page1.totalPages).toBe(2);
    expect(page1.totalCount).toBe(25);
    expect(paginate(videos, 2).items).toHaveLength(1);
  });

  it('clamps out-of-range and malformed page numbers (GWT 10)', () => {
    expect(paginate(videos, 9999).page).toBe(2);
    expect(paginate(videos, 0).page).toBe(1);
    expect(paginate(videos, -3).page).toBe(1);
    expect(paginate(videos, Number.NaN).page).toBe(1);
    expect(paginate(videos, 1.7).page).toBe(1);
  });

  it('treats an empty list as one empty page', () => {
    expect(paginate([], 5)).toEqual({ items: [], page: 1, totalPages: 1, totalCount: 0 });
  });

  it('guards degenerate perPage values instead of dividing by zero', () => {
    expect(paginate(videos, 1, 0).items).toHaveLength(1);
    expect(paginate(videos, 1, -5).totalPages).toBe(25);
    expect(paginate(videos, 1, Number.NaN).items).toHaveLength(MUSIC_PAGE_SIZE);
  });

  it('shows exactly one page at the boundary count', () => {
    expect(paginate(videos.slice(0, MUSIC_PAGE_SIZE), 1).totalPages).toBe(1);
  });
});

describe('buildFacetCounts', () => {
  const cover = makeVideo({ tags: ['cover', 'フォニイ'] });
  const original = makeVideo({ tags: ['original', 'Stellar Stellar'] });
  const short = makeVideo({ tags: ['cover', 'shorts'], durationMin: 1 });
  const karaoke = makeVideo({ tags: ['cover', 'singing_stream'], durationMin: 90 });
  const all = [cover, original, short, karaoke];

  it('counts each format by itself, whatever is chosen', () => {
    for (const formats of [undefined, [], ['shorts'], ['video', 'karaoke']] as const) {
      expect(buildFacetCounts(all, { formats }, roster).format).toEqual({
        video: 2,
        shorts: 1,
        karaoke: 1,
      });
    }
  });

  it('takes a karaoke Short for a Short only (#708)', () => {
    const both = makeVideo({
      title: '歌枠の切り抜き',
      tags: ['cover', 'singing_stream', 'shorts'],
      durationMin: 1,
    });
    const videos = [cover, both];
    expect(buildFacetCounts(videos, {}, roster).format).toEqual({
      video: 1,
      shorts: 1,
      karaoke: 0,
    });
    expect(filterMusicItems(videos, { formats: ['video', 'shorts'] }, roster)).toEqual(videos);
    expect(filterMusicItems(videos, { formats: ['karaoke'] }, roster)).toEqual([]);
  });

  it('lists and counts a short cover tagged singing_stream like any other (#624)', () => {
    const tagged = makeVideo({ tags: ['cover', 'singing_stream'], durationMin: 4 });
    const taggedShort = makeVideo({ tags: ['cover', 'singing_stream'], durationMin: 1 });
    const videos = [tagged, taggedShort];
    expect(filterMusicItems(videos, {}, roster)).toEqual([tagged]);
    const counts = buildFacetCounts(videos, {}, roster);
    expect(counts.type.cover).toBe(1);
    expect(counts.format).toEqual({ video: 1, shorts: 1, karaoke: 0 });
  });

  it('keeps the other active facets applied while counting one dimension', () => {
    const counts = buildFacetCounts(all, { types: ['cover'] }, roster);
    // With type=cover held, the original video never enters any count.
    expect(counts.mode.solo).toBe(1);
    expect(counts.type.original).toBe(1); // ...except when re-counting `type` itself.
  });

  // Fixed expectations: the oracle below shares its text match with the counts,
  // so it cannot catch a regression in how a blank query behaves.
  it('treats a blank query as no query, and counts repeated rows', () => {
    expect(filterMusicItems(all, { q: '  ' }, roster, NO_IDS)).toEqual([cover, original]);
    const counts = buildFacetCounts([...all, cover], { q: '  ' }, roster, NO_IDS);
    expect(counts.type).toEqual({ cover: 2, original: 1 });
    expect(counts.format).toEqual({ video: 3, shorts: 1, karaoke: 1 });
  });

  it('adds the given song videos to the title, tag and name matches', () => {
    const titled = makeVideo({ title: 'zzz', tags: ['cover'] });
    const videos = [...all, titled];
    const ids = new Set([original.id]);
    for (const [q, found] of [
      ['zzz', [original, titled]],
      ['フォニイ', [cover, original]],
      ['no such song', [original]],
    ] as const) {
      expect(filterMusicItems(videos, { q }, roster, ids)).toEqual(found);
      const { type } = buildFacetCounts(videos, { q }, roster, ids);
      expect(type.cover + type.original).toBe(found.length);
    }
  });

  it('needs the song videos for a filter that can hold a search (type check)', () => {
    const filter: MusicFilter = {};
    // @ts-expect-error The ids are missing.
    expect(filterMusicItems(all, filter, roster)).toEqual([cover, original]);
    // @ts-expect-error The ids are missing.
    expect(buildFacetCounts(all, filter, roster).type.cover).toBe(1);
  });

  // A count is the list with only that value chosen in its group, so the one-pass tally
  // must equal re-running the filter for every choice (#289). It also proves that the
  // chosen values of a group add up to the list.
  it('matches re-running filterMusicItems for every choice, in every state', () => {
    const videos: MusicVideo[] = [];
    for (const hostId of [suisei.id, gura.id, moona.id, 'not-on-the-roster']) {
      for (const kind of ['solo', 'collab'] as const) {
        for (const tags of [
          ['cover', 'フォニイ'],
          ['original'],
          ['cover', 'original'],
          ['dance'],
          ['cover', 'singing_stream'],
        ]) {
          for (const durationMin of [1, 4, 90]) {
            videos.push(
              makeVideo({ hostId, participantIds: [hostId, moona.id], kind, tags, durationMin }),
            );
          }
        }
      }
    }

    const count = (filter: MusicFilter) => filterMusicItems(videos, filter, roster, NO_IDS).length;
    const sum = (numbers: number[]) => numbers.reduce((total, n) => total + n, 0);

    for (const q of [undefined, '  ', 'ふぉにい', '星街', 'moona', 'no such song']) {
      for (const types of [undefined, ['cover'], ['cover', 'original']] as const) {
        for (const modes of [undefined, ['solo'], ['solo', 'collab']] as const) {
          for (const formats of [undefined, [], ['shorts'], ['video', 'karaoke']] as const) {
            for (const branches of [undefined, ['JP'], ['JP', 'EN']] as const) {
              const filter: MusicFilter = { q, types, modes, formats, branches };
              const counts = buildFacetCounts(videos, filter, roster, NO_IDS);
              expect(counts, JSON.stringify(filter)).toEqual({
                format: {
                  video: count({ ...filter, formats: ['video'] }),
                  shorts: count({ ...filter, formats: ['shorts'] }),
                  karaoke: count({ ...filter, formats: ['karaoke'] }),
                },
                type: {
                  cover: count({ ...filter, types: ['cover'] }),
                  original: count({ ...filter, types: ['original'] }),
                },
                mode: {
                  solo: count({ ...filter, modes: ['solo'] }),
                  collab: count({ ...filter, modes: ['collab'] }),
                },
                branch: {
                  JP: count({ ...filter, branches: ['JP'] }),
                  EN: count({ ...filter, branches: ['EN'] }),
                  ID: count({ ...filter, branches: ['ID'] }),
                },
              });
              const total = count(filter);
              const chosen = formats ?? ['video'];
              if (chosen.length > 0) {
                expect(sum(chosen.map((format) => counts.format[format]))).toBe(total);
              }
              if (types) expect(sum(types.map((type) => counts.type[type]))).toBe(total);
              if (modes) expect(sum(modes.map((mode) => counts.mode[mode]))).toBe(total);
              if (branches) expect(sum(branches.map((b) => counts.branch[b]))).toBe(total);
            }
          }
        }
      }
    }
  });
});

describe('song-tag stoplist', () => {
  const stoplist = buildSongTagStoplist({
    categories: ['cover', 'original', 'singing_stream', 'shorts', '3d', 'chatting'],
    roster,
    seriesTags: ['わためぇ Night Fever!!'],
  });

  it('stops categories, format tags, series tags, and talent names', () => {
    const video = makeVideo({
      tags: ['cover', '踊ってみた', 'MV', '星街すいせい', 'わためぇ Night Fever!!'],
    });
    expect(songTagsOf(video, stoplist)).toEqual([]);
  });

  it('is case- and width-insensitive (Dance ≡ dance, ＭＶ ≡ mv)', () => {
    expect(songTagsOf(makeVideo({ tags: ['Dance', 'ＭＶ'] }), stoplist)).toEqual([]);
  });

  it('lets real song names through', () => {
    const video = makeVideo({ tags: ['cover', 'ビビデバ'] });
    expect(songTagsOf(video, stoplist)).toEqual(['ビビデバ']);
  });

  it('stops romanized and JP talent names alike', () => {
    expect(songTagsOf(makeVideo({ tags: ['Gawr Gura', '星街すいせい'] }), stoplist)).toEqual([]);
  });

  // #199 — the fake "animation" hub: format words in the song-name slot must
  // be stopped so the sibling tag (the real title) wins the grouping.
  it('stops release-format markers, leaving the sibling song title (#199)', () => {
    expect(
      songTagsOf(makeVideo({ tags: ['original', 'animation', 'Smol Adventures'] }), stoplist),
    ).toEqual(['Smol Adventures']);
    expect(
      songTagsOf(makeVideo({ tags: ['original', 'ファッションビート', 'Animation MV'] }), stoplist),
    ).toEqual(['ファッションビート']);
    expect(
      songTagsOf(makeVideo({ tags: ['original', 'Way 2 U', 'Original Song MV'] }), stoplist),
    ).toEqual(['Way 2 U']);
  });

  it('stops occasion words and unit names that are not in the roster (#199)', () => {
    // A video whose only non-category tags are format words becomes songless —
    // catalog-listed, no hub link — rather than grouping under a fake title.
    expect(
      songTagsOf(makeVideo({ tags: ['original', 'animation', 'Outfit Reveal'] }), stoplist),
    ).toEqual([]);
    expect(songTagsOf(makeVideo({ tags: ['original', 'anniversary'] }), stoplist)).toEqual([]);
    // Announcement shorts: "【新MV公開中！】…『LOAD』" — with the unit name and
    // the announcement word both stopped, the real title survives alone.
    expect(
      songTagsOf(makeVideo({ tags: ['original', 'FLOW GLOW', 'LOAD', '新MV公開中!'] }), stoplist),
    ).toEqual(['LOAD']);
    // FUWAMOCO is a duo name — the roster only carries Fuwawa/Mococo, so the
    // stoplist itself must stop it. The sibling tag is the real title.
    expect(
      songTagsOf(makeVideo({ tags: ['original', 'Lifetime Showtime', 'FUWAMOCO'] }), stoplist),
    ).toEqual(['Lifetime Showtime']);
  });

  it('does not stop real titles that resemble format words (exact match only)', () => {
    expect(songTagsOf(makeVideo({ tags: ['cover', 'ANIMA'] }), stoplist)).toEqual(['ANIMA']);
    expect(songTagsOf(makeVideo({ tags: ['cover', 'Animal'] }), stoplist)).toEqual(['Animal']);
  });

  // #209 — the fake "手書き" hub: bracket-series strings appended by
  // normalize-tags (【手書き】, 【Official MV】…) reach the song-name slot on
  // music-category videos; the format-word population must be stopped.
  it('stops normalization-added format markers, leaving the sibling title (#209)', () => {
    expect(
      songTagsOf(makeVideo({ tags: ['original', 'さよならを言わなきゃ', '手書き'] }), stoplist),
    ).toEqual(['さよならを言わなきゃ']);
    expect(
      songTagsOf(makeVideo({ tags: ['original', 'Ring my name', 'Official MV'] }), stoplist),
    ).toEqual(['Ring my name']);
    expect(
      songTagsOf(makeVideo({ tags: ['cover', 'Suki Suki Daisuki', 'Cover MV'] }), stoplist),
    ).toEqual(['Suki Suki Daisuki']);
    expect(
      songTagsOf(makeVideo({ tags: ['original', 'ブタサンダー', 'アニメMV'] }), stoplist),
    ).toEqual(['ブタサンダー']);
    expect(songTagsOf(makeVideo({ tags: ['cover', 'プロポーズ', 'アカペラ'] }), stoplist)).toEqual([
      'プロポーズ',
    ]);
    expect(
      songTagsOf(makeVideo({ tags: ['original', 'Reflection', '1st ALBUM収録曲'] }), stoplist),
    ).toEqual(['Reflection']);
  });

  it('leaves a video songless rather than minting a fake-format hub (#209)', () => {
    // 【新曲】 announcement short with no title tag — catalog-listed, no hub.
    expect(songTagsOf(makeVideo({ tags: ['original', '新曲'] }), stoplist)).toEqual([]);
    expect(
      songTagsOf(makeVideo({ tags: ['shorts', 'cover', '歌って踊ってみた'] }), stoplist),
    ).toEqual([]);
  });

  it('does not stop bracket-discovered REAL song titles (#209 non-goal)', () => {
    // The same normalize-tags step also appends genuine titles — they must
    // keep minting hubs (the whole point of the series machinery).
    expect(songTagsOf(makeVideo({ tags: ['cover', '爆ラブ+ケミストリー'] }), stoplist)).toEqual([
      '爆ラブ+ケミストリー',
    ]);
    expect(songTagsOf(makeVideo({ tags: ['cover', 'アイドル'] }), stoplist)).toEqual(['アイドル']);
  });

  // #211 — the fake "作業用BGM" hub: work-BGM / OST format words in the
  // song-name slot (via LLM raw output AND the bracket-series append alike).
  it('stops BGM/OST format words, leaving the sibling title (#211)', () => {
    expect(songTagsOf(makeVideo({ tags: ['original', '感触', '作業用BGM'] }), stoplist)).toEqual([
      '感触',
    ]);
    expect(songTagsOf(makeVideo({ tags: ['original', 'BGM'] }), stoplist)).toEqual([]);
    expect(songTagsOf(makeVideo({ tags: ['original', 'Original Soundtrack'] }), stoplist)).toEqual(
      [],
    );
  });

  it('does not stop real titles containing BGM-adjacent words (#211 exact match)', () => {
    expect(songTagsOf(makeVideo({ tags: ['cover', 'GHOST'] }), stoplist)).toEqual(['GHOST']);
    expect(songTagsOf(makeVideo({ tags: ['cover', 'Lost my music'] }), stoplist)).toEqual([
      'Lost my music',
    ]);
  });

  // #278 — a WORK name is the worst kind of fake hub: it does not merely fail
  // to be a song, it merges different songs into one "song".
  it('stops work and series names, leaving the sibling title (#278)', () => {
    expect(
      songTagsOf(makeVideo({ tags: ['cover', 'Love Live!', '愛♡スクリ〜ム!'] }), stoplist),
    ).toEqual(['愛♡スクリ〜ム!']);
    expect(songTagsOf(makeVideo({ tags: ['dance', 'ラブライブ!'] }), stoplist)).toEqual([]);
    expect(
      songTagsOf(makeVideo({ tags: ['cover', '鳥の詩', 'ニコニコ動画組曲メドレー'] }), stoplist),
    ).toEqual(['鳥の詩']);
    expect(
      songTagsOf(
        makeVideo({ tags: ['cover', 'すみれSeptemberLove', '儒烏風亭らでん #shorts'] }),
        stoplist,
      ),
    ).toEqual(['すみれSeptemberLove']);
  });

  it('stops the remaining release-format and medley markers (#278)', () => {
    expect(
      songTagsOf(makeVideo({ tags: ['original', 'MUSE', 'Original Song 3D MV'] }), stoplist),
    ).toEqual(['MUSE']);
    expect(
      songTagsOf(makeVideo({ tags: ['cover', '色彩のブルース', '3D LIVE映像'] }), stoplist),
    ).toEqual(['色彩のブルース']);
    expect(songTagsOf(makeVideo({ tags: ['original', 'Way 2 U', 'Teaser'] }), stoplist)).toEqual([
      'Way 2 U',
    ]);
    // A medley has no single title, so it mints no hub — songless is correct.
    expect(songTagsOf(makeVideo({ tags: ['original', 'medley'] }), stoplist)).toEqual([]);
    expect(songTagsOf(makeVideo({ tags: ['original', 'NoeFure Medley'] }), stoplist)).toEqual([]);
    expect(songTagsOf(makeVideo({ tags: ['dance', 'ホロライブメドレー'] }), stoplist)).toEqual([]);
  });

  it('stops occasion and event names (#278)', () => {
    expect(songTagsOf(makeVideo({ tags: ['original', '1周年記念'] }), stoplist)).toEqual([]);
    expect(songTagsOf(makeVideo({ tags: ['original', 'holoX3周年', 'アニメ'] }), stoplist)).toEqual(
      [],
    );
    expect(songTagsOf(makeVideo({ tags: ['cover', 'ReGLOSS 3D LIVE'] }), stoplist)).toEqual([]);
    expect(songTagsOf(makeVideo({ tags: ['dance', '有馬記念'] }), stoplist)).toEqual([]);
  });

  it('does not stop the real songs those words resemble (#278 exact match)', () => {
    // Every one of these is a genuine release audited against the corpus; the
    // list stops entries containing "SONG"/"DANCE"/"FES"/"LIVE", so exactness
    // is what keeps them intact.
    for (const song of [
      'ENDLESS FES',
      'Live Again',
      'Midnight Song',
      'Dance Past Midnight',
      'POKÉDANCE',
      'YONA YONA DANCE',
      'SUNNY DAY SONG',
      'HAACHAMA COOKING SONG',
      'やる気出ないソング',
      'シュガーソングとビターステップ',
      'ハンマーソングと痛みの塔',
      'ラムのラブソング',
    ]) {
      expect(songTagsOf(makeVideo({ tags: ['cover', song] }), stoplist)).toEqual([song]);
    }
  });
});

describe('paginate (generic)', () => {
  it('pages any object, not just videos — the song collection uses the same rules', () => {
    const songs = Array.from({ length: 7 }, (_, i) => ({ songKey: `s${i}` }));
    const { items, page, totalPages, totalCount } = paginate(songs, 2, 3);
    expect(items.map((s) => s.songKey)).toEqual(['s3', 's4', 's5']);
    expect({ page, totalPages, totalCount }).toEqual({ page: 2, totalPages: 3, totalCount: 7 });
  });

  it('clamps an out-of-range page for a non-video list too', () => {
    const songs = [{ songKey: 'only' }];
    expect(paginate(songs, 9999, 3).page).toBe(1);
  });
});
