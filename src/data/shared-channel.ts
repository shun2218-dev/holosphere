/**
 * Two talents who share one YouTube channel (#532). `streams.host_id` and
 * `talents.youtube_channel_id` each hold one talent, so what belongs to whom is
 * decided here, for ingestion, the repair script, the pages and the nightly job.
 *
 * How a video of the channel is saved:
 *   - both: hosted by the first owner, with both owners as participants;
 *   - solo: hosted by that owner, without the other one as a participant.
 */
import type { StreamKind } from '@/domain/types';

export const SHARED_CHANNEL = {
  channelId: 'UCt9H_RpQzhxzlyBxFqrdHqA',
  /** The first one has the channel in the roster, and hosts the videos of both. */
  owners: ['fuwawa-abyssgard', 'mococo-abyssgard'],
} as const;

export type SharedChannelOwner = (typeof SHARED_CHANNEL.owners)[number];

/**
 * Videos sorted by hand. This wins over the title. Add a video here when its title
 * doesn't say it is solo, or says so wrongly, then run `repair-shared-channel.ts`.
 */
export const SHARED_CHANNEL_VIDEOS: Readonly<Record<string, SharedChannelOwner | 'both'>> = {
  TXmrfsf9PMw: 'fuwawa-abyssgard', // キュートなカノジョ - FUWAWA ver.
  xuvZmeVhqY4: 'mococo-abyssgard', // キュートなカノジョ - MOCOCO ver.
  UrLISw5iDWU: 'fuwawa-abyssgard', // Fuwawa's first solo karaoke; the title ends 【FUWAMOCO｜告知あり】
  // 【FUWAWA SOLO 縦型配信 VERTICAL …】: the note has no bar before it, so the title rule misses it.
  PCYUtMzwJeo: 'fuwawa-abyssgard', // TOUHOU: MOUNTAIN OF FAITH
  rXgdxfyLUd0: 'fuwawa-abyssgard', // DOGS ORGANIZED NEATLY
};

/**
 * The only title marks that count: 【FUWAWA SOLO】, also with a note after a bar
 * (【FUWAWA SOLO｜…】), and "- FUWAWA ver.". A name alone, a POV, or a watchalong of a
 * solo concert says nothing about who is on the stream.
 */
const SOLO_MARKS: Record<SharedChannelOwner, RegExp> = {
  'fuwawa-abyssgard': /【\s*FUWAWA SOLO\s*(?:[｜|][^】]*)?】|[-–—]\s*FUWAWA ver\./i,
  'mococo-abyssgard': /【\s*MOCOCO SOLO\s*(?:[｜|][^】]*)?】|[-–—]\s*MOCOCO ver\./i,
};

export function isSharedChannelOwner(talentId: string): talentId is SharedChannelOwner {
  return (SHARED_CHANNEL.owners as readonly string[]).includes(talentId);
}

/**
 * The other talent on their channel, or null. They are not each other's collab partner
 * (#541): the partner lists, the collab map and the intro leave this one out. Their pair
 * page and the whole site's collab counts still have the videos of both.
 */
export function channelPartnerOf(talentId: string): SharedChannelOwner | null {
  if (!isSharedChannelOwner(talentId)) return null;
  return SHARED_CHANNEL.owners.find((id) => id !== talentId) ?? null;
}

/**
 * Stop before saving when the host shares the channel but `talentIds` (the database's
 * roster) lacks one of the two. Their videos would be saved under the wrong talent, and
 * a saved video is never fetched again. After the roster is fixed, they can be.
 */
export function assertSharedOwnersKnown(hostId: string, talentIds: ReadonlySet<string>): void {
  if (!isSharedChannelOwner(hostId)) return;
  const missing = SHARED_CHANNEL.owners.filter((id) => !talentIds.has(id));
  if (missing.length > 0) {
    throw new Error(`The talents table lacks ${missing.join(', ')}, who share a channel (#532).`);
  }
}

/** Who a video of the shared channel belongs to: the list, then the title, then both. */
export function sharedVideoOwners(video: {
  id: string;
  title: string;
}): readonly SharedChannelOwner[] {
  const listed = Object.hasOwn(SHARED_CHANNEL_VIDEOS, video.id)
    ? SHARED_CHANNEL_VIDEOS[video.id]
    : undefined;
  if (listed) return listed === 'both' ? SHARED_CHANNEL.owners : [listed];
  const marked = SHARED_CHANNEL.owners.filter((id) => SOLO_MARKS[id].test(video.title));
  return marked.length === 1 ? marked : SHARED_CHANNEL.owners;
}

export interface SharedVideoCredits {
  hostId: string;
  participantIds: string[];
  kind: StreamKind;
}

/**
 * The host, participants and kind to save for a video of the shared channel. Other
 * talents on it stay. `null` for a video of any other channel: nothing to change.
 */
export function sharedVideoCredits(video: {
  id: string;
  title: string;
  hostId: string;
  participantIds: readonly string[];
}): SharedVideoCredits | null {
  if (!isSharedChannelOwner(video.hostId)) return null;
  const owners = sharedVideoOwners(video);
  const guests = video.participantIds.filter((id) => !isSharedChannelOwner(id));
  const participantIds = [...new Set([...owners, ...guests])];
  return {
    hostId: owners[0],
    participantIds,
    kind: participantIds.length > 1 ? 'collab' : 'solo',
  };
}

/**
 * Whose own video this is: its host, or on the shared channel the owners who are on it.
 * Everything counted **per talent** uses this, so a video of both is in both their
 * numbers. Totals over videos (a branch, a tag, a song, the whole site) must count the
 * video once, and never add up talents.
 */
export function videoOwnerIds(video: {
  hostId: string;
  participantIds: readonly string[];
}): readonly string[] {
  if (!isSharedChannelOwner(video.hostId)) return [video.hostId];
  return SHARED_CHANNEL.owners.filter(
    (id) => id === video.hostId || video.participantIds.includes(id),
  );
}

export function isOwnVideo(
  video: { hostId: string; participantIds: readonly string[] },
  talentId: string,
): boolean {
  return videoOwnerIds(video).includes(talentId);
}

/** One id per YouTube channel: the first owner's for both owners of the shared one. */
export function channelHostOf(hostId: string): string {
  return isSharedChannelOwner(hostId) ? SHARED_CHANNEL.owners[0] : hostId;
}

/** The channel a talent streams on: the roster has it for only one of the owners. */
export function channelIdOf(talent: {
  id: string;
  youtubeChannelId?: string | null;
}): string | null {
  return (
    talent.youtubeChannelId ?? (isSharedChannelOwner(talent.id) ? SHARED_CHANNEL.channelId : null)
  );
}
