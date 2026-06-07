/**
 * Combine the deterministic YouTube facts (`./youtube`) with Gemini's fuzzy
 * labels (`./extract`) into a strict `Stream` candidate. Shared by the backfill
 * CLI and the incremental poll endpoint so both assemble streams identically;
 * the result is still validated/normalised by `streamIngestSchema` before it is
 * persisted.
 */
import type { Stream, StreamKind } from '@/domain/types';

import type { ExtractedMetadata } from './extract';
import type { VideoDetails } from './youtube';

const unique = <T>(items: T[]): T[] => Array.from(new Set(items));

/**
 * Build a `Stream` candidate. Participant ids are filtered to the roster (no FK
 * violations downstream) and always include the host; `kind` follows from the
 * participant count. Tags are passed through verbatim — `streamIngestSchema`
 * applies the controlled-vocabulary normalisation at the trust boundary.
 */
export function buildStreamCandidate(
  video: VideoDetails,
  hostId: string,
  meta: ExtractedMetadata,
  rosterIds: Set<string>,
): Stream {
  const participantIds = unique([hostId, ...meta.participantIds.filter((id) => rosterIds.has(id))]);
  const kind: StreamKind = participantIds.length > 1 ? 'collab' : 'solo';
  const tags = unique(meta.tags.map((tag) => tag.trim()).filter((tag) => tag.length > 0 && tag.length <= 64)).slice(
    0,
    64,
  );

  return {
    id: video.id,
    title: video.title,
    hostId,
    startedAt: video.startedAt,
    durationMin: video.durationMin,
    kind,
    participantIds,
    tags,
  };
}
