/**
 * Manual-override candidate assembly — the R6 escape hatch for a video that keeps
 * getting blocked, empty or unusable answers (quarantined in
 * `ingestion_failures`). Everything Gemini would have provided is substituted
 * deterministically: participants collapse to the host alone (so `kind` is
 * `solo`; on a channel two talents share, `@/data/shared-channel` decides who is on it),
 * and tags are whatever the operator supplies. **A collab loses its other
 * participants**, so don't use this to recover good videos after an outage. All
 * other fields come from the YouTube API as usual. Built on the shared
 * `buildStreamCandidate` so the assembled shape can never drift from the two
 * automated paths.
 */
import { channelHostOf } from '@/data/shared-channel';
import type { Stream } from '@/domain/types';

import { buildStreamCandidate } from './candidate';
import type { ChannelHosts } from './uploader';
import type { VideoDetails } from './youtube';

export function buildOverrideCandidate(
  video: VideoDetails,
  hostId: string,
  tags: string[],
  rosterIds: Set<string>,
): Stream {
  return buildStreamCandidate(video, hostId, { participantIds: [hostId], tags }, rosterIds);
}

/**
 * Stop when the operator's `--host` isn't who uploaded the video (#583). Quarantine rows
 * from before #583 can name the channel whose feed the video was found in. On the
 * channel two talents share, either of them is fine.
 */
export function assertHostUploaded(video: VideoDetails, hostId: string, hosts: ChannelHosts): void {
  const uploader = hosts.get(video.channelId);
  if (uploader === channelHostOf(hostId)) return;
  throw new Error(
    `Video "${video.id}" was uploaded by "${video.channelTitle}" (${video.channelId}), ` +
      (uploader
        ? `the channel of "${uploader}". Use --host ${uploader}.`
        : 'which is not in the roster, so it is not saved.'),
  );
}
