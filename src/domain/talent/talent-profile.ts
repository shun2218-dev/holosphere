/**
 * Per-talent analytics profile — the data behind the `/analytics/[talentId]`
 * drill-down ("oshi page").
 *
 * Everything is derived in a single pass over the already-loaded dataset (the
 * same cached `getDataset()` read the dashboards use), so a drill-down adds no
 * database load and there is no per-talent query — no N+1.
 *
 * Pure and deterministic. "Hosted" streams are this talent's own content
 * (`isOwnVideo`: the host's, and both owners' on a shared channel); "appearances" are every stream they took part in
 * (host or guest). Airtime is credited to hosted streams only, matching the
 * leaderboard's host-only convention so the two views agree.
 */
import { channelPartnerOf, isOwnVideo } from '@/data/shared-channel';
import { canonicalizeTag } from '@/ingestion/tags';

import { type CollabCount, countCollab } from '../collab/collab-sessions';
import { primaryCategory } from '../tag/category-trends';
import { isFormatTag } from '../tag/format-tags';
import { isStreamCategory, type StreamCategory } from '../tag/tags';
import {
  type BranchId,
  GENERATION_BRANCH,
  type GenerationId,
  type StreamFacts,
  type Talent,
} from '../types';

export interface CategoryCount {
  category: StreamCategory;
  count: number;
  minutes: number;
}

export interface TopGame {
  /** The specific sub-tag (a game / work / project name). */
  tag: string;
  count: number;
}

/**
 * Someone this talent collabed with. `sessions` is the count the site shows (回): one
 * per event, however many channels streamed it, Shorts left out (#426,
 * `collab/collab-sessions.ts`). `videos` and `shorts` are the videos behind it (本).
 */
export interface Collaborator extends CollabCount {
  talentId: string;
  name: string;
  color: string;
  /** Null when they aren't in the roster that was read. */
  generation: GenerationId | null;
}

export interface TalentProfile {
  talent: Talent;
  branch: BranchId;
  /** Streams this talent hosted. */
  hostedStreamCount: number;
  /** Total hosted live-minutes. */
  hostedMinutes: number;
  /** Mean hosted minutes per stream. Null when nothing is hosted: there is no average. */
  avgMinutes: number | null;
  soloCount: number;
  collabCount: number;
  /** Streams this talent took part in (host or guest). */
  appearanceCount: number;
  /**
   * Streams on someone else's channel that this talent was on: a participant, not the
   * host. 「ほかの人の配信・動画への出演」 on their page.
   */
  guestAppearanceCount: number;
  /** ISO datetime of the earliest / latest hosted stream (null when none). */
  firstStreamAt: string | null;
  lastStreamAt: string | null;
  /** Category mix over hosted streams, sorted by count desc. */
  categories: CategoryCount[];
  /**
   * Most-streamed specific sub-tags over hosted streams: games and topics. Format
   * tags such as 「初見」 and 「同時視聴」 are left out (`tag/format-tags.ts`).
   */
  topGames: TopGame[];
  /**
   * Most-frequent collaborators across all appearances, by sessions. Someone with only
   * Shorts together isn't here: they have no session. Nor is the other talent on a
   * shared channel (#541), and the limit counts without them.
   */
  collaborators: Collaborator[];
}

export interface TalentProfileOptions {
  topGamesLimit?: number;
  collaboratorsLimit?: number;
}

const DEFAULT_TOP_GAMES = 8;
const DEFAULT_COLLABORATORS = 8;

/**
 * Build the full analytics profile for one talent from the whole dataset.
 * `talents` is used only to resolve collaborator names/colors; streams not
 * involving this talent are ignored.
 */
export function buildTalentProfile(
  talent: Talent,
  talents: readonly Talent[],
  streams: readonly StreamFacts[],
  options: TalentProfileOptions = {},
): TalentProfile {
  const byId = new Map(talents.map((t) => [t.id, t]));
  const channelPartner = channelPartnerOf(talent.id);

  let hostedStreamCount = 0;
  let hostedMinutes = 0;
  let soloCount = 0;
  let collabCount = 0;
  let appearanceCount = 0;
  let guestAppearanceCount = 0;
  let firstStreamAt: string | null = null;
  let lastStreamAt: string | null = null;

  const categoryMap = new Map<StreamCategory, CategoryCount>();
  const gameMap = new Map<string, number>();
  /** Each collaborator's videos with this talent, to be grouped into sessions. */
  const collabMap = new Map<string, StreamFacts[]>();

  for (const stream of streams) {
    const isHost = isOwnVideo(stream, talent.id);
    const isParticipant = stream.participantIds.includes(talent.id);
    if (!isHost && !isParticipant) continue;

    appearanceCount += 1;
    if (!isHost) guestAppearanceCount += 1;

    // Collaborators: anyone else who shared this stream with the talent.
    if (isParticipant) {
      for (const id of new Set(stream.participantIds)) {
        if (id === talent.id || id === channelPartner) continue;
        const shared = collabMap.get(id);
        if (shared) shared.push(stream);
        else collabMap.set(id, [stream]);
      }
    }

    if (!isHost) continue;

    // Host-only aggregates.
    hostedStreamCount += 1;
    const minutes = Math.max(0, stream.durationMin);
    hostedMinutes += minutes;
    if (stream.kind === 'collab') collabCount += 1;
    else soloCount += 1;

    if (firstStreamAt === null || stream.startedAt < firstStreamAt)
      firstStreamAt = stream.startedAt;
    if (lastStreamAt === null || stream.startedAt > lastStreamAt) lastStreamAt = stream.startedAt;

    const category = primaryCategory(stream);
    const existing = categoryMap.get(category);
    if (existing) {
      existing.count += 1;
      existing.minutes += minutes;
    } else {
      categoryMap.set(category, { category, count: 1, minutes });
    }

    // Two spellings of one game (`Tetris 99` / `テトリス99`) count as one (#383): rows
    // written before an alias existed keep their old spelling, so fold them here. A video
    // carrying both counts once.
    const games = new Set<string>();
    for (const raw of stream.tags) {
      const tag = canonicalizeTag(raw);
      if (isStreamCategory(tag)) continue; // categories are summarised separately
      if (isFormatTag(tag)) continue; // 「初見」「同時視聴」: how, not what (#380)
      games.add(tag);
    }
    for (const tag of games) gameMap.set(tag, (gameMap.get(tag) ?? 0) + 1);
  }

  const categories = Array.from(categoryMap.values()).sort(
    (a, b) => b.count - a.count || b.minutes - a.minutes || a.category.localeCompare(b.category),
  );

  const topGames = Array.from(gameMap.entries())
    .map(([tag, count]) => ({ tag, count }))
    .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag))
    .slice(0, options.topGamesLimit ?? DEFAULT_TOP_GAMES);

  const collaborators = Array.from(collabMap.entries())
    .map(([id, shared]): Collaborator => {
      const other = byId.get(id);
      return {
        talentId: id,
        name: other?.name ?? id,
        color: other?.color ?? '#94a3b8',
        generation: other?.generation ?? null,
        ...countCollab(shared),
      };
    })
    .filter((collaborator) => collaborator.sessions > 0)
    .sort((a, b) => b.sessions - a.sessions || a.name.localeCompare(b.name))
    .slice(0, options.collaboratorsLimit ?? DEFAULT_COLLABORATORS);

  return {
    talent,
    branch: GENERATION_BRANCH[talent.generation],
    hostedStreamCount,
    hostedMinutes,
    avgMinutes: hostedStreamCount === 0 ? null : Math.round(hostedMinutes / hostedStreamCount),
    soloCount,
    collabCount,
    appearanceCount,
    guestAppearanceCount,
    firstStreamAt,
    lastStreamAt,
    categories,
    topGames,
    collaborators,
  };
}
