import { describe, expect, it } from 'vitest';

import { HOLOLIVE_DATASET } from '@/data/hololive';
import { localizeTalentNames } from '@/i18n/talent-name';

import { buildTalentProfile } from '../talent/talent-profile';
import type { Stream, StreamKind } from '../types';
import { buildCollabShare } from './collab-share';
import {
  accumulateCollabSnapshot,
  COLLAB_SNAPSHOT_VERSION,
  type CollabSnapshots,
  createCollabSnapshotAccumulator,
  egoFromProfile,
  egoFromSnapshot,
  finalizeCollabSnapshot,
  parseCollabEgosPayload,
  parseCollabSharePayload,
  parseCollabSuggestionsPayload,
  suggestionsFromSnapshot,
} from './collab-snapshot';
import {
  buildCollabActivity,
  latestStreamStart,
  rankCollabSuggestions,
  SUGGESTION_LIMIT,
  suggestionWindowEnd,
} from './collab-suggestions';

const roster = HOLOLIVE_DATASET.talents;

/** A small deterministic generator (mulberry32), so the synthetic dataset is the same each run. */
function random(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Streams that exercise the session rule: one event streamed from several channels a few
 * minutes apart, shared event hashtags, Shorts (by length, `#shorts` or the tag), unknown
 * lengths, a participant who isn't on the roster, solo streams with a guest, and
 * participant lists out of order or repeated (the page's read sorts them; the job's doesn't).
 */
function syntheticStreams(count: number): Stream[] {
  const next = random(490);
  const pick = <T>(list: readonly T[]) => list[Math.floor(next() * list.length)];
  const ids = roster.map((talent) => talent.id);
  const streams: Stream[] = [];
  const base = Date.parse('2021-01-01T00:00:00Z');
  for (let n = 0; n < count; n += 1) {
    const host = pick(ids);
    const people = new Set([host]);
    const extra = next() < 0.45 ? 1 + Math.floor(next() * 3) : 0;
    for (let i = 0; i < extra; i += 1) people.add(next() < 0.03 ? 'not-on-roster' : pick(ids));
    // Bunch starts on a coarse grid so several channels often start one event together.
    const slot = Math.floor(next() * 900);
    const start = base + slot * 6 * 3600_000 + Math.floor(next() * 4) * 5 * 60_000;
    const duration = pick([0, 1, 2, 3, 8, 45, 90, 120, 180]);
    const event = next() < 0.4 ? ` #event${slot % 37}` : '';
    const short = next() < 0.05 ? ' #shorts' : '';
    const participants = Array.from(people);
    if (next() < 0.2) participants.reverse();
    if (next() < 0.05) participants.push(host);
    const kind: StreamKind =
      people.size >= 2 ? (next() < 0.9 ? 'collab' : 'solo') : next() < 0.02 ? 'collab' : 'solo';
    streams.push({
      id: `v${n.toString(36).padStart(5, '0')}`,
      title: `Stream ${n}${event}${short}`,
      hostId: host,
      startedAt: new Date(start).toISOString(),
      durationMin: duration,
      kind,
      participantIds: participants,
      tags: next() < 0.03 ? ['shorts'] : [pick(['game', 'chat', 'music', 'minecraft'])],
    });
  }
  return streams;
}

/** Both sides read `started_at` as a Date and write `toISOString()` (`toStreamFacts`, the job). */
const asIso = (startedAt: string) => new Date(startedAt).toISOString();

/** What the page's read gives the builders: participants de-duplicated and sorted. */
const asRead = (stream: Stream): Stream => ({
  ...stream,
  startedAt: asIso(stream.startedAt),
  participantIds: Array.from(new Set(stream.participantIds)).sort((a, b) => a.localeCompare(b)),
});

/** The newest stream's start: the job's "now", so the last 30 days have collabs in them. */
const lastStart = (streams: readonly Stream[]) =>
  new Date(Math.max(...streams.map((stream) => Date.parse(stream.startedAt))));

/** The job's side: fold every stream (in the scan's id order), then a JSON round trip, as stored. */
function snapshotOf(streams: readonly Stream[], now = lastStart(streams)): CollabSnapshots {
  const acc = createCollabSnapshotAccumulator();
  for (const stream of [...streams].sort((a, b) => (a.id < b.id ? -1 : 1))) {
    accumulateCollabSnapshot(acc, { ...stream, startedAt: asIso(stream.startedAt) });
  }
  return JSON.parse(JSON.stringify(finalizeCollabSnapshot(acc, roster, now)));
}

describe.each([
  ['the sample dataset', HOLOLIVE_DATASET.streams],
  ['a synthetic dataset', syntheticStreams(4000)],
])('the collab snapshots on %s give the live numbers (#490)', (_, raw) => {
  // The page's order: by start, then id (`getStreams`).
  const streams = raw
    .map(asRead)
    .sort((a, b) => a.startedAt.localeCompare(b.startedAt) || a.id.localeCompare(b.id));
  // The job runs two days after the newest stream: the window ends at the data, not now.
  const now = new Date(lastStart(raw).getTime() + 2 * 24 * 60 * 60 * 1000);
  const snapshot = snapshotOf(raw, now);
  const suggestions = parseCollabSuggestionsPayload(snapshot.suggestions);
  const share = parseCollabSharePayload(snapshot.share);
  const egos = parseCollabEgosPayload(snapshot.egos);
  /** The live path's window end: the newest stream of any kind, as the page's note says. */
  const liveEnd = (at: Date) => suggestionWindowEnd(latestStreamStart(streams), at);

  it('has collabs to compare', () => {
    expect(suggestions && Object.values(suggestions.talents).some((c) => c.recent > 0)).toBe(true);
  });

  it('every talent’s collabs, in the last 30 days and all time (#491)', () => {
    // The frontier is the newest stream, the date of the 「取り込み済み」 note.
    expect(suggestions?.windowEnd).toBe(lastStart(raw).toISOString());
    expect(suggestions?.windowEnd).toBe(asIso(share?.share.latest ?? ''));
    expect(suggestions?.talents).toEqual(buildCollabActivity(roster, streams, liveEnd(now)));
  });

  it('who to suggest (#491)', () => {
    const live = rankCollabSuggestions(buildCollabActivity(roster, streams, liveEnd(now)));
    expect(live.length).toBeGreaterThan(0);
    expect(live.length).toBeLessThanOrEqual(SUGGESTION_LIMIT);
    expect(suggestions && suggestionsFromSnapshot(suggestions, roster)).toEqual(live);
  });

  it('leaves out streams after now, on both paths (scheduled)', () => {
    // A job run partway through the data: everything after it is still to come.
    const starts = streams.map((stream) => Date.parse(stream.startedAt));
    const midway = new Date(Math.round((Math.min(...starts) + Math.max(...starts)) / 2));
    const stored = parseCollabSuggestionsPayload(snapshotOf(raw, midway).suggestions);
    expect(stored?.windowEnd).toBe(midway.toISOString());
    const live = buildCollabActivity(roster, streams, liveEnd(midway));
    expect(stored?.talents).toEqual(live);
    // All time stops at now too: fewer than with every stream.
    const everything = buildCollabActivity(roster, streams, liveEnd(now));
    const sum = (activity: typeof live) =>
      Object.values(activity).reduce((total, counts) => total + counts.total, 0);
    expect(sum(live)).toBeLessThan(sum(everything));
  });

  it('the share of collabs', () => {
    expect(share?.share).toEqual(buildCollabShare(streams));
  });

  it.each(['en', 'ja'] as const)('every talent’s partners and counts (%s)', (locale) => {
    const talents = localizeTalentNames(roster, locale);
    let withPartners = 0;
    for (const talent of talents) {
      const profile = buildTalentProfile(talent, talents, streams, {
        collaboratorsLimit: Number.POSITIVE_INFINITY,
      });
      expect(egos && egoFromSnapshot(egos, talent.id, talents)).toEqual({
        // The fields the map uses (`CollabView`'s `egoProps`).
        collaborators: profile.collaborators.map(({ talentId, name, color, sessions }) => ({
          talentId,
          name,
          color,
          sessions,
        })),
        guestAppearanceCount: profile.guestAppearanceCount,
        hostedStreamCount: profile.hostedStreamCount,
      });
      if (profile.collaborators.length > 1) withPartners += 1;
    }
    expect(withPartners).toBeGreaterThan(1);
  });
});

it('the synthetic dataset has events on several channels, and Shorts', () => {
  const streams = syntheticStreams(4000).map(asRead);
  const partners = roster.flatMap(
    (talent) =>
      buildTalentProfile(talent, roster, streams, { collaboratorsLimit: Number.POSITIVE_INFINITY })
        .collaborators,
  );
  // Videos joined into one session, and Shorts left out: the comparison above covers both.
  expect(partners.some((p) => p.sessions < p.videos - p.shorts)).toBe(true);
  expect(partners.some((p) => p.shorts > 0)).toBe(true);
});

describe('when the page does not use a snapshot', () => {
  const snapshot = snapshotOf(HOLOLIVE_DATASET.streams);
  const talents = localizeTalentNames(roster, 'en');

  it('ignores another version, another metric, or nothing at all', () => {
    expect(
      parseCollabSuggestionsPayload({
        ...snapshot.suggestions,
        version: COLLAB_SNAPSHOT_VERSION + 1,
      }),
    ).toBeNull();
    expect(parseCollabSuggestionsPayload(snapshot.share)).toBeNull();
    // The whole-roster graph's row from before #491.
    expect(
      parseCollabSuggestionsPayload({
        metric: 'collab_graph',
        version: COLLAB_SNAPSHOT_VERSION,
        nodes: [],
        edges: [],
      }),
    ).toBeNull();
    expect(parseCollabSharePayload(undefined)).toBeNull();
    expect(parseCollabEgosPayload('collab_egos')).toBeNull();
  });

  it('ignores one built for another roster: a talent joined, or left', () => {
    const suggestions = parseCollabSuggestionsPayload(snapshot.suggestions);
    const egos = parseCollabEgosPayload(snapshot.egos);
    if (!suggestions || !egos) throw new Error('expected current payloads');
    const joined = [...talents, { ...talents[0], id: 'newcomer' }];
    const left = talents.slice(1);
    expect(suggestionsFromSnapshot(suggestions, joined)).toBeNull();
    expect(suggestionsFromSnapshot(suggestions, left)).toBeNull();
    expect(egoFromSnapshot(egos, talents[1].id, joined)).toBeNull();
    expect(egoFromSnapshot(egos, talents[1].id, left)).toBeNull();
  });

  it('has no partners for an id it does not know', () => {
    const egos = parseCollabEgosPayload(snapshot.egos);
    expect(egos && egoFromSnapshot(egos, 'nobody', talents)).toBeNull();
    expect(egos && egoFromSnapshot(egos, 'constructor', talents)).toBeNull();
  });

  it('ignores a damaged row of the current version, so the page builds it instead', () => {
    const v = { version: COLLAB_SNAPSHOT_VERSION };
    const asOf = '2026-12-01T00:00:00.000Z';
    const suggestion = (talents: unknown, at: unknown = asOf) =>
      parseCollabSuggestionsPayload({ ...v, metric: 'collab_suggestions', windowEnd: at, talents });
    expect(suggestion([])).toBeNull();
    expect(suggestion({ pekora: { recent: 1 } })).toBeNull();
    expect(suggestion({ pekora: { recent: 1, total: 2 } }, 'yesterday')).toBeNull();
    expect(suggestion({ pekora: { recent: 1, total: 2 } }, 20261201)).toBeNull();
    expect(suggestion({ pekora: { recent: 1, total: 2 } })).not.toBeNull();
    expect(parseCollabSharePayload({ ...v, metric: 'collab_share', share: null })).toBeNull();
    expect(
      parseCollabSharePayload({ ...v, metric: 'collab_share', share: { years: 3 } }),
    ).toBeNull();
    const share = (latest: unknown) =>
      parseCollabSharePayload({ ...v, metric: 'collab_share', share: { years: [], latest } });
    expect(share('invalid')).toBeNull();
    expect(share(undefined)).toBeNull();
    expect(share(20261201)).toBeNull();
    expect(share(null)).not.toBeNull();
    expect(share(asOf)).not.toBeNull();
    expect(parseCollabEgosPayload({ ...v, metric: 'collab_egos', talents: [] })).toBeNull();
    expect(
      parseCollabEgosPayload({
        ...v,
        metric: 'collab_egos',
        talents: { pekora: { hostedStreamCount: 1, guestAppearanceCount: 0, partners: [] } },
      }),
    ).toBeNull();
    expect(parseCollabSuggestionsPayload(snapshot.suggestions)).not.toBeNull();
    expect(parseCollabSharePayload(snapshot.share)).not.toBeNull();
    expect(parseCollabEgosPayload(snapshot.egos)).not.toBeNull();
  });
});

describe('two partners with the same sessions and the same name', () => {
  // Two talents shown under one name: only their ids tell them apart.
  const twins = roster.slice(0, 3).map((talent, index) => ({
    ...talent,
    name: index === 0 ? talent.name : 'Same Name',
  }));
  const [centre, one, two] = twins;
  const stream = (id: string, partner: string, hour: number): Stream => ({
    id,
    title: id,
    hostId: centre.id,
    startedAt: new Date(Date.UTC(2024, 0, 1, hour)).toISOString(),
    durationMin: 60,
    kind: 'collab',
    participantIds: [centre.id, partner],
    tags: ['game'],
  });
  // `two` first, so the insertion order is the opposite of the id order.
  const [first, second] = [one.id, two.id].sort();
  const streams = [stream('a', second, 1), stream('b', first, 5)];

  it('come in id order on both paths', () => {
    const live = egoFromProfile(
      buildTalentProfile(centre, twins, streams, { collaboratorsLimit: Number.POSITIVE_INFINITY }),
    );
    const acc = createCollabSnapshotAccumulator();
    for (const s of streams) accumulateCollabSnapshot(acc, s);
    const stored = JSON.parse(
      JSON.stringify(finalizeCollabSnapshot(acc, twins, new Date('2024-01-02T00:00:00Z')).egos),
    );
    const egos = parseCollabEgosPayload(stored);
    const fromSnapshot = egos && egoFromSnapshot(egos, centre.id, twins);

    expect(live.collaborators.map((c) => c.talentId)).toEqual([first, second]);
    expect(fromSnapshot?.collaborators.map((c) => c.talentId)).toEqual([first, second]);
  });
});
