import { describe, expect, it } from 'vitest';
import type { Talent } from '../types';
import { buildSongTagStoplist, type MusicVideo } from '../video/music';
import { collectSongHub, firstPostOf, hubVideos } from './song-hub';
import { songKeyFromTag } from './song-key';
import { sortLineage } from './song-lineage';
import { groupSongs, songKeysByCoverage } from './song-tags';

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

const TALENTS: Talent[] = [
  makeTalent({ id: 'suisei', name: 'Hoshimachi Suisei', nameJp: '星街すいせい' }),
  makeTalent({ id: 'pekora', name: 'Usada Pekora', nameJp: '兎田ぺこら', generation: 'gen3' }),
];

const STOPLIST = buildSongTagStoplist({
  categories: ['cover', 'original', 'singing_stream', 'shorts'],
  roster: TALENTS,
  seriesTags: ['ホロライブサマー'],
});

let seq = 0;
const makeVideo = (overrides: Partial<MusicVideo>): MusicVideo => ({
  id: `vid${String(seq++).padStart(4, '0')}`,
  title: 'フォニイ / cover',
  hostId: 'suisei',
  participantIds: ['suisei'],
  startedAt: '2023-01-01T00:00:00.000Z',
  durationMin: 4,
  kind: 'solo',
  tags: ['cover', 'フォニイ'],
  viewCount: 1000,
  likeCount: 10,
  commentCount: 5,
  ...overrides,
});

const KEY = songKeyFromTag('フォニイ');

/** No alternate spellings. */
const same = (key: string) => key;

describe('collectSongHub', () => {
  it('returns null for a key no video carries (the 404 signal)', () => {
    const videos = [makeVideo({})];
    expect(collectSongHub(videos, STOPLIST, songKeyFromTag('存在しない曲'), same)).toBeNull();
  });

  it('returns null for a stoplisted tag key — same predicate as the catalog grouping', () => {
    // A video IS tagged `singing_stream`, but the stoplist removes it from
    // songTagsOf, so `/songs/singing_stream` must 404 rather than group.
    const videos = [makeVideo({ tags: ['cover', 'singing_stream'] })];
    expect(collectSongHub(videos, STOPLIST, songKeyFromTag('singing_stream'), same)).toBeNull();
  });

  it('collects only the videos whose song tag matches the key, canonically', () => {
    const match = makeVideo({ id: 'match001', tags: ['cover', 'フォニイ'] });
    // NFKC width-folding: the half-width spelling canonicalizes to the same key.
    const widthVariant = makeVideo({ id: 'match002', tags: ['cover', 'ﾌｫﾆｲ'] });
    const other = makeVideo({ id: 'other001', tags: ['cover', 'ビビデバ'] });
    const hub = collectSongHub([match, widthVariant, other], STOPLIST, KEY, same);
    expect(hub?.covers.map((v) => v.id).sort()).toEqual(['match001', 'match002']);
  });

  it('splits originals from covers, both chronologically ascending', () => {
    const coverLate = makeVideo({ id: 'c-late', startedAt: '2024-05-01T00:00:00.000Z' });
    const coverEarly = makeVideo({ id: 'c-early', startedAt: '2022-05-01T00:00:00.000Z' });
    const original = makeVideo({
      id: 'orig0001',
      tags: ['original', 'フォニイ'],
      startedAt: '2021-05-01T00:00:00.000Z',
    });
    const hub = collectSongHub([coverLate, original, coverEarly], STOPLIST, KEY, same);
    expect(hub?.originals.map((v) => v.id)).toEqual(['orig0001']);
    expect(hub?.covers.map((v) => v.id)).toEqual(['c-early', 'c-late']);
  });

  it('treats cover ∩ original as an original (ruling D8)', () => {
    const both = makeVideo({ id: 'both0001', tags: ['cover', 'original', 'フォニイ'] });
    const hub = collectSongHub([both], STOPLIST, KEY, same);
    expect(hub?.originals.map((v) => v.id)).toEqual(['both0001']);
    expect(hub?.covers).toEqual([]);
  });

  it('orders multiple originals chronologically too', () => {
    const origLate = makeVideo({
      id: 'o-late',
      tags: ['original', 'フォニイ'],
      startedAt: '2023-02-01T00:00:00.000Z',
    });
    const origEarly = makeVideo({
      id: 'o-early',
      tags: ['original', 'フォニイ'],
      startedAt: '2020-02-01T00:00:00.000Z',
    });
    const hub = collectSongHub([origLate, origEarly], STOPLIST, KEY, same);
    expect(hub?.originals.map((v) => v.id)).toEqual(['o-early', 'o-late']);
  });

  describe('display name (most frequent spelling, earliest-first tie-break)', () => {
    it('picks the most frequent raw spelling', () => {
      const videos = [
        makeVideo({
          id: 'a0000001',
          tags: ['cover', 'ﾌｫﾆｲ'],
          startedAt: '2020-01-01T00:00:00.000Z',
        }),
        makeVideo({
          id: 'b0000001',
          tags: ['cover', 'フォニイ'],
          startedAt: '2021-01-01T00:00:00.000Z',
        }),
        makeVideo({
          id: 'c0000001',
          tags: ['cover', 'フォニイ'],
          startedAt: '2022-01-01T00:00:00.000Z',
        }),
      ];
      expect(collectSongHub(videos, STOPLIST, KEY, same)?.displayName).toBe('フォニイ');
    });

    it('breaks a frequency tie toward the chronologically first spelling', () => {
      const videos = [
        makeVideo({
          id: 'b0000001',
          tags: ['cover', 'フォニイ'],
          startedAt: '2022-01-01T00:00:00.000Z',
        }),
        makeVideo({
          id: 'a0000001',
          tags: ['cover', 'ﾌｫﾆｲ'],
          startedAt: '2020-01-01T00:00:00.000Z',
        }),
      ];
      expect(collectSongHub(videos, STOPLIST, KEY, same)?.displayName).toBe('ﾌｫﾆｲ');
    });
  });

  describe('talent count', () => {
    it('spans hosts and participants across the whole group, deduped', () => {
      const solo = makeVideo({ id: 'a0000001', hostId: 'suisei', participantIds: ['suisei'] });
      const collab = makeVideo({
        id: 'b0000001',
        hostId: 'pekora',
        participantIds: ['pekora', 'suisei'],
      });
      expect(collectSongHub([solo, collab], STOPLIST, KEY, same)?.talentCount).toBe(2);
    });

    it('counts a host missing from participantIds exactly once', () => {
      const odd = makeVideo({ id: 'a0000001', hostId: 'pekora', participantIds: ['suisei'] });
      expect(collectSongHub([odd], STOPLIST, KEY, same)?.talentCount).toBe(2);
    });
  });
});

describe('songKeysByCoverage', () => {
  const videos = [
    makeVideo({ tags: ['cover', 'フォニイ'] }),
    makeVideo({ tags: ['cover', 'フォニイ'], hostId: 'pekora', participantIds: ['pekora'] }),
    makeVideo({ tags: ['cover', 'アイドル'] }),
    makeVideo({ tags: ['cover', 'ホロライブサマー'] }),
    makeVideo({ tags: ['cover', '星街すいせい'] }),
  ];
  const keys = songKeysByCoverage(groupSongs(videos, STOPLIST, same));

  it('lists each song once, most covered first, and no stoplisted tag', () => {
    expect(keys).toEqual([KEY, songKeyFromTag('アイドル')]);
  });

  it('lists only keys whose song page exists', () => {
    for (const key of keys) expect(collectSongHub(videos, STOPLIST, key, same)).not.toBeNull();
  });

  it('drops a song as soon as its last video loses the tag', () => {
    const untagged = videos.map((video) =>
      video.tags.includes('アイドル') ? { ...video, tags: ['cover'] } : video,
    );
    expect(songKeysByCoverage(groupSongs(untagged, STOPLIST, same))).toEqual([KEY]);
  });
});

describe('firstPostOf: search and the song page name the same first post (#313)', () => {
  // Two uploaders at the same time. The original comes first in the catalog and
  // in `hubVideos`, but the cover has the smaller id, so it is the first post.
  const AT = '2021-05-01T12:00:00.000Z';
  const original = makeVideo({
    id: 'tie-b',
    hostId: 'suisei',
    participantIds: ['suisei'],
    startedAt: AT,
    tags: ['original', 'フォニイ'],
  });
  const cover = makeVideo({
    id: 'tie-a',
    hostId: 'pekora',
    participantIds: ['pekora'],
    startedAt: AT,
  });
  const later = makeVideo({ id: 'tie-0', startedAt: '2022-01-01T00:00:00.000Z' });
  const other = makeVideo({ id: 'other', tags: ['cover', 'ゾンビ'], startedAt: AT });
  const catalog = [later, original, other, cover];

  // Search reads the song through the catalog's song groups.
  const searchHub = () => {
    const group = groupSongs(catalog, STOPLIST, same).get(KEY);
    return collectSongHub(group?.videos ?? [], STOPLIST, KEY, same);
  };
  // The song page reads the whole catalog.
  const pageHub = () => collectSongHub(catalog, STOPLIST, KEY, same);

  it('breaks the tie by id, not by kind or catalog order', () => {
    const hub = pageHub();
    expect(hub && hubVideos(hub)[0]).toBe(original);
    expect(hub && firstPostOf(hub)).toBe(cover);
  });

  it('gives search the same first post as the song page', () => {
    const search = searchHub();
    const page = pageHub();
    expect(search && firstPostOf(search)).toBe(cover);
    expect(search && firstPostOf(search)).toBe(page && firstPostOf(page));
  });

  it('is the first card of the song page in posting order', () => {
    const page = pageHub();
    expect(page && sortLineage(hubVideos(page))[0]).toBe(page && firstPostOf(page));
  });

  it('is null for a song without videos', () => {
    expect(firstPostOf({ displayName: 'x', originals: [], covers: [], talentCount: 0 })).toBeNull();
  });
});
