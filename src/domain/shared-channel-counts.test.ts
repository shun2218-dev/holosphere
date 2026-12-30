/**
 * One video of both owners of the shared channel is in both talents' numbers, and once
 * in every total over videos (#532).
 */
import { describe, expect, it } from 'vitest';
import { ENDED_ACTIVITIES } from '@/data/ended-activities';
import { TALENTS } from '@/data/hololive';
import { ROSTER_ORDER } from '@/data/roster-order';
import {
  accumulateAirtime,
  accumulateCategoryTrends,
  createAirtimeAccumulator,
  createCategoryTrendsAccumulator,
  finalizeAirtime,
  finalizeCategoryTrends,
} from '@/scripts/_dashboard';
import { buildMusicRankings, groupMusicSongs } from '@/scripts/_music';

import { buildBranchView } from './branch/branch-view';
import { countCollab, sameSession } from './collab/collab-sessions';
import {
  accumulateCollabSnapshot,
  type CollabEgosPayload,
  createCollabSnapshotAccumulator,
  egoFromProfile,
  egoFromSnapshot,
  finalizeCollabSnapshot,
} from './collab/collab-snapshot';
import { crossBranchOf } from './song/cross-branch';
import { orderedSingerIds } from './song/song-ranking';
import { groupSongs } from './song/song-tags';
import { bucketTotal } from './tag/category-trends';
import { buildTagView } from './tag/tag-view';
import { buildAirtimeLeaderboard } from './talent/leaderboard';
import { buildMusicHighlights } from './talent/music-highlights';
import { buildPairData } from './talent/pair-summary';
import { mainVideo, pairHostOf } from './talent/talent-pair';
import { buildTalentProfile } from './talent/talent-profile';
import type { Stream } from './types';
import type { MusicVideo } from './video/music';

const FUWAWA = 'fuwawa-abyssgard';
const MOCOCO = 'mococo-abyssgard';
const GUEST = 'nerissa-ravencroft';

const stream = (id: string, hostId: string, participantIds: string[], day: number): Stream => ({
  id,
  title: id,
  hostId,
  participantIds,
  startedAt: `2026-10-${String(day).padStart(2, '0')}T12:00:00Z`,
  durationMin: 60,
  kind: participantIds.length > 1 ? 'collab' : 'solo',
  tags: ['cover', 'テスト曲'],
});

const JOINT = stream('joint', FUWAWA, [FUWAWA, MOCOCO], 1);
const FUWAWA_SOLO = stream('fuwawa-solo', FUWAWA, [FUWAWA], 2);
const MOCOCO_SOLO = stream('mococo-solo', MOCOCO, [MOCOCO], 3);
const ELSEWHERE = stream('elsewhere', GUEST, [GUEST, FUWAWA, MOCOCO], 4);
const STREAMS = [JOINT, FUWAWA_SOLO, MOCOCO_SOLO, ELSEWHERE];

const music = (one: Stream): MusicVideo => ({
  ...one,
  viewCount: 100,
  likeCount: null,
  commentCount: null,
});
const talentOf = (id: string) => {
  const talent = TALENTS.find((entry) => entry.id === id);
  if (!talent) throw new Error(id);
  return talent;
};
const same = (tag: string) => tag;
/** Not a song: a tag of the kind the site's stop list holds. */
const STOP = new Set(['cover']);
const scanned = (one: Stream) => ({ ...one, startedAt: new Date(one.startedAt) });

describe('per talent: both owners have the video', () => {
  it.each([
    [FUWAWA, 'fuwawa-solo'],
    [MOCOCO, 'mococo-solo'],
  ])('%s has the video of both and their own solo one', (id) => {
    const profile = buildTalentProfile(talentOf(id), TALENTS, STREAMS);
    expect(profile).toMatchObject({
      hostedStreamCount: 2,
      hostedMinutes: 120,
      guestAppearanceCount: 1,
      appearanceCount: 3,
    });
  });

  it('takes the pictures from their own videos, never the other one’s solo', () => {
    const own = (id: string) =>
      STREAMS.filter(({ participantIds }) => participantIds.includes(id)).map(music);
    expect(buildMusicHighlights(own(MOCOCO), MOCOCO).art[0].videoId).toBe('mococo-solo');
    expect(buildMusicHighlights(own(FUWAWA), FUWAWA).art[0].videoId).toBe('fuwawa-solo');
    expect(buildMusicHighlights([music(JOINT), music(ELSEWHERE)], MOCOCO).art[0].videoId).toBe(
      'joint',
    );
  });

  it('gives both rows of airtime the hours, the same live and nightly', () => {
    const acc = createAirtimeAccumulator();
    for (const one of STREAMS) accumulateAirtime(acc, scanned(one));
    const nightly = finalizeAirtime(acc);
    expect(nightly).toEqual([
      { talentId: FUWAWA, streamCount: 2, liveMinutes: 120 },
      { talentId: MOCOCO, streamCount: 2, liveMinutes: 120 },
      { talentId: GUEST, streamCount: 1, liveMinutes: 60 },
    ]);
    expect(
      buildAirtimeLeaderboard(TALENTS, STREAMS).map(({ talentId, streamCount, liveMinutes }) => ({
        talentId,
        streamCount,
        liveMinutes,
      })),
    ).toEqual(nightly);
  });

  it('stores the collab view the same counts as the profile', () => {
    const acc = createCollabSnapshotAccumulator();
    for (const one of STREAMS) accumulateCollabSnapshot(acc, one);
    const { talents } = finalizeCollabSnapshot(acc, TALENTS, new Date('2026-10-10')).egos;
    for (const id of [FUWAWA, MOCOCO]) {
      expect(talents[id]).toMatchObject({ hostedStreamCount: 2, guestAppearanceCount: 1 });
    }
    expect(talents[GUEST]).toMatchObject({ hostedStreamCount: 1, guestAppearanceCount: 0 });
  });

  it('lists both as singers', () => {
    expect(orderedSingerIds([JOINT])).toEqual([FUWAWA, MOCOCO]);
    expect(orderedSingerIds([MOCOCO_SOLO])).toEqual([MOCOCO]);
  });
});

describe('they are not each other’s collab partner (#541)', () => {
  const partnersOf = (id: string, limit?: number) =>
    buildTalentProfile(talentOf(id), TALENTS, STREAMS, {
      collaboratorsLimit: limit,
    }).collaborators.map(({ talentId, sessions }) => [talentId, sessions]);

  it.each([FUWAWA, MOCOCO])('%s has the next partner instead, within the limit', (id) => {
    expect(partnersOf(id)).toEqual([[GUEST, 1]]);
    expect(partnersOf(id, 1)).toEqual([[GUEST, 1]]);
  });

  it('both are still partners of someone else', () => {
    expect(partnersOf(GUEST)).toEqual([
      [FUWAWA, 1],
      [MOCOCO, 1],
    ]);
  });

  it('is so on the map from a row stored before this, until the next nightly run', () => {
    const acc = createCollabSnapshotAccumulator();
    for (const one of STREAMS) accumulateCollabSnapshot(acc, one);
    const now: CollabEgosPayload = finalizeCollabSnapshot(
      acc,
      TALENTS,
      new Date('2026-10-10'),
    ).egos;
    const before = structuredClone(now);
    before.talents[FUWAWA].partners[MOCOCO] = 1026;
    before.talents[MOCOCO].partners[FUWAWA] = 1026;
    for (const id of [FUWAWA, MOCOCO, GUEST]) {
      const live = egoFromProfile(
        buildTalentProfile(talentOf(id), TALENTS, STREAMS, {
          collaboratorsLimit: Number.POSITIVE_INFINITY,
        }),
      );
      expect(egoFromSnapshot(before, id, TALENTS)).toEqual(live);
      expect(egoFromSnapshot(now, id, TALENTS)).toEqual(live);
    }
  });
});

describe('over videos: the video counts once', () => {
  it('in the branch', () => {
    const ended = new Set(ENDED_ACTIVITIES.map(({ talentId }) => talentId));
    const byHost = STREAMS.map(({ hostId, durationMin }) => ({
      hostId,
      streamCount: 1,
      liveMinutes: durationMin,
    }));
    expect(buildBranchView(TALENTS, byHost, 'EN', ROSTER_ORDER, ended)).toMatchObject({
      streamCount: 4,
      liveMinutes: 240,
    });
    // Why the page doesn't add up the nightly rows (#651): they have it twice.
    const acc = createAirtimeAccumulator();
    for (const one of STREAMS) accumulateAirtime(acc, scanned(one));
    const nightly = finalizeAirtime(acc).reduce((all, row) => all + row.streamCount, 0);
    expect(nightly).toBeGreaterThan(4);
  });

  it('on a tag, which lists both talents', () => {
    const view = buildTagView([JOINT], TALENTS, 'テスト曲');
    expect(view.streamCount).toBe(1);
    expect(view.recent).toHaveLength(1);
    expect(view.recent[0].ownerIds).toEqual([FUWAWA, MOCOCO]);
    expect(view.talents).toEqual([
      { talentId: FUWAWA, streamCount: 1 },
      { talentId: MOCOCO, streamCount: 1 },
    ]);
  });

  it('in a song, live and nightly, and in its views', () => {
    const groups = groupSongs(STREAMS.map(music), STOP, same);
    expect(groups.size).toBe(1);
    const [group] = groups.values();
    expect(group.videos).toHaveLength(4);
    const [song] = groupMusicSongs(
      STREAMS.map((one) => ({ ...one, videoId: one.id, viewCount: 100 })),
      STOP,
      same,
    );
    expect(song).toMatchObject({ videoCount: 4, totalViews: 400 });
  });

  it('on the rising songs board, with its views gained once', () => {
    const reading = (capturedAt: string, viewCount: number) => ({
      videoId: 'joint',
      capturedAt,
      viewCount,
      likeCount: null,
      commentCount: null,
    });
    const { rising7d } = buildMusicRankings({
      songs: groupMusicSongs([{ ...JOINT, videoId: 'joint', viewCount: 150 }], STOP, same),
      samplesByVideo: new Map([
        ['joint', [reading('2026-10-03T00:00:00Z', 100), reading('2026-10-08T00:00:00Z', 150)]],
      ]),
      observationStart: '2026-10-01T00:00:00Z',
      nowIso: '2026-10-08T01:00:00Z',
    });
    expect(rising7d.map(({ viewsGained }) => viewsGained)).toEqual([50]);
  });

  it('in a song’s branches', () => {
    const away = stream('jp', 'miko', ['miko'], 5);
    const en = crossBranchOf([music(JOINT), music(away)], TALENTS).find(
      ({ branch }) => branch === 'EN',
    );
    expect(en?.versionCount).toBe(1);
    expect(en?.talents.map(({ id }) => id)).toEqual([FUWAWA, MOCOCO]);
  });

  it('in the site’s videos by category', () => {
    const acc = createCategoryTrendsAccumulator('year');
    for (const one of STREAMS) accumulateCategoryTrends(acc, scanned(one));
    const [bucket] = finalizeCategoryTrends(acc).buckets;
    expect(bucketTotal(bucket, 'streams')).toBe(4);
    expect(bucketTotal(bucket, 'minutes')).toBe(240);
  });
});

describe('collabs', () => {
  it('still counts two videos of the one channel as two, whoever is the host', () => {
    const at = (one: Stream): Stream => ({ ...one, startedAt: JOINT.startedAt });
    const guests = [GUEST, 'koseki-bijou'];
    const two = [
      at(stream('f', FUWAWA, [FUWAWA, ...guests], 1)),
      at(stream('m', MOCOCO, [MOCOCO, ...guests], 1)),
    ];
    expect(countCollab(two).sessions).toBe(2);
    expect(sameSession(two[0], two[1])).toBe(false);
    // A view from another channel still joins one of them.
    expect(countCollab([two[0], at(stream('g', GUEST, guests.concat(FUWAWA), 1))]).sessions).toBe(
      1,
    );
  });

  it('files the shared channel under whichever owner is in the pair', () => {
    expect(pairHostOf(FUWAWA, { first: GUEST, second: MOCOCO })).toBe('second');
    expect(pairHostOf(FUWAWA, { first: FUWAWA, second: MOCOCO })).toBe('first');
    expect(pairHostOf(FUWAWA, { first: GUEST, second: 'miko' })).toBe('others');
    const pair = { first: MOCOCO, second: GUEST };
    const { summary, sessions } = buildPairData([JOINT, ELSEWHERE], pair);
    expect(summary.byHost).toEqual({ first: 1, second: 1, others: 0 });
    expect(sessions).toHaveLength(2);

    // One session on three channels. Whichever order the pair is in, the filter picks the
    // shared channel's video for Mococo, though it is saved under Fuwawa.
    const view = (id: string, hostId: string) => ({
      ...stream(id, hostId, [FUWAWA, MOCOCO, GUEST], 1),
      views: null,
    });
    const session = [view('other', 'koseki-bijou'), view('guest', GUEST), view('shared', FUWAWA)];
    const reversed = { first: GUEST, second: MOCOCO };
    expect(mainVideo(session, pair, 'first').id).toBe('shared');
    expect(mainVideo(session, pair, 'second').id).toBe('guest');
    expect(mainVideo(session, pair, 'others').id).toBe('other');
    expect(mainVideo(session, reversed, 'first').id).toBe('guest');
    expect(mainVideo(session, reversed, 'second').id).toBe('shared');
  });
});
