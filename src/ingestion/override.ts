/**
 * Manual-override candidate assembly — the R6 escape hatch for a video whose
 * extraction is *persistently* safety-blocked (quarantined in
 * `ingestion_failures`). Everything Gemini would have provided is substituted
 * deterministically: participants collapse to the host alone (so `kind` is
 * `solo`), and tags are whatever the operator supplies. All other fields come
 * from the YouTube API as usual. Built on the shared `buildStreamCandidate` so
 * the assembled shape can never drift from the two automated paths.
 */
import type { Stream } from '@/domain/types';

import { buildStreamCandidate } from './candidate';
import type { VideoDetails } from './youtube';

export function buildOverrideCandidate(
  video: VideoDetails,
  hostId: string,
  tags: string[],
  rosterIds: Set<string>,
): Stream {
  return buildStreamCandidate(video, hostId, { participantIds: [hostId], tags }, rosterIds);
}
