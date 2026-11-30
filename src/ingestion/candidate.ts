/**
 * Combine the deterministic YouTube facts (`./youtube`) with Gemini's fuzzy
 * labels (`./extract`) into a strict `Stream` candidate. Shared by the backfill
 * CLI and the incremental poll endpoint so both assemble streams identically;
 * the result is still validated/normalised by `streamIngestSchema` before it is
 * persisted.
 */
import type { Stream, StreamKind } from '@/domain/types';

import { stripPhantomParticipants, type TalentNameLookup } from './_decollab';
import { type LinkBlockTalent, stripGenerationLinkPhantoms } from './_generation-links';
import type { ExtractedMetadata } from './extract';
import type { VideoDetails } from './youtube';

const unique = <T>(items: T[]): T[] => Array.from(new Set(items));

/**
 * Build a `Stream` candidate. Participant ids are filtered to the roster (no FK
 * violations downstream) and always include the host; `kind` follows from the
 * participant count. Tags are passed through verbatim — `streamIngestSchema`
 * applies the controlled-vocabulary normalisation at the trust boundary.
 *
 * When `talentNames` is supplied, the deterministic decollab filter
 * (`stripPhantomParticipants`) runs as a safety net: a co-participant merely
 * *credited as the source artist* of a cover / dance title is removed before
 * `kind` is computed, so such streams correctly collapse to `solo`. Pass
 * `rosterNames` (the whole roster's names) so the filter can tell a performer
 * credited beside another roster member from an isolated source credit. Callers
 * without a name lookup (e.g. the override path, which already forces solo) skip
 * this step.
 *
 * When `roster` (everyone, with generations) is supplied,
 * `stripGenerationLinkPhantoms` then removes generation-mates who are only in a
 * block of profile links (#336). It reads the full description, as stored. It's
 * skipped when Gemini answered without the description, because then the block
 * can't be why someone was named.
 */
export function buildStreamCandidate(
  video: VideoDetails,
  hostId: string,
  meta: ExtractedMetadata,
  rosterIds: Set<string>,
  talentNames?: TalentNameLookup,
  rosterNames?: readonly string[],
  roster?: readonly LinkBlockTalent[],
): Stream {
  const rosterFiltered = unique([hostId, ...meta.participantIds.filter((id) => rosterIds.has(id))]);
  const decollabed = talentNames
    ? stripPhantomParticipants(video.title, hostId, rosterFiltered, talentNames, rosterNames)
    : rosterFiltered;
  const participantIds =
    roster && !meta.descriptionOmitted
      ? stripGenerationLinkPhantoms(video.title, video.description, hostId, decollabed, roster)
      : decollabed;
  const kind: StreamKind = participantIds.length > 1 ? 'collab' : 'solo';
  const tags = unique(
    meta.tags.map((tag) => tag.trim()).filter((tag) => tag.length > 0 && tag.length <= 64),
  ).slice(0, 64);

  return {
    id: video.id,
    title: video.title,
    hostId,
    startedAt: video.startedAt,
    durationMin: video.durationMin,
    kind,
    participantIds,
    tags,
    // Persisted for audit (the evidence behind the participant/kind decision).
    description: video.description,
  };
}
