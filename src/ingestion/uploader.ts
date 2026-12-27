/**
 * Whose video it is: the talent of the channel that uploaded it (#583). A channel's feed
 * can list a collab that another channel uploaded, so the feed doesn't say who the host
 * is. Every path that saves a video from YouTube uses this.
 */
import { channelHostOf, channelIdOf, isSharedChannelOwner } from '@/data/shared-channel';

/** The talent who hosts what each channel uploads, by raw channel id (`UC…`). */
export type ChannelHosts = ReadonlyMap<string, string>;

/**
 * Read it from the roster. The channel two talents share (#532) has one host here, and
 * `@/data/shared-channel` then decides who is on each video. It is left out while the
 * roster lacks one of the two, because their videos would be saved wrongly.
 */
export function channelHostsOf(
  roster: ReadonlyArray<{ id: string; youtubeChannelId: string | null }>,
): ChannelHosts {
  const sharers = roster.filter(({ id }) => isSharedChannelOwner(id)).length;
  const hosts = new Map<string, string>();
  for (const talent of roster) {
    const channelId = channelIdOf(talent);
    if (channelId === null || (isSharedChannelOwner(talent.id) && sharers < 2)) continue;
    hosts.set(channelId, channelHostOf(talent.id));
  }
  return hosts;
}

/**
 * The host of a video found on `source`: the source's own host if that channel uploaded
 * it, else the uploader's. `null` if the uploader isn't in the roster: don't save it.
 */
export function uploaderHostId(
  video: { channelId: string },
  source: { channelId: string; hostId: string },
  hosts: ChannelHosts,
): string | null {
  if (video.channelId === source.channelId) return source.hostId;
  return hosts.get(video.channelId) ?? null;
}
