/**
 * Pure mappers: database rows → domain models.
 *
 * These functions are deliberately framework- and Drizzle-agnostic (they accept
 * plain structural inputs, not Drizzle row classes) so they can be unit-tested
 * without a database and so the *exact* domain shapes in `src/domain/types` stay
 * the contract the visual components depend on.
 */
import {
  GENERATIONS,
  type GenerationId,
  type Stream,
  type StreamKind,
  type Talent,
} from '@/domain/types';

const GENERATION_SET: ReadonlySet<string> = new Set(GENERATIONS);
const STREAM_KINDS: ReadonlySet<string> = new Set<StreamKind>(['solo', 'collab']);

/** Structural shape of a `talents` row (decoupled from Drizzle's inferred type). */
export interface TalentRow {
  id: string;
  name: string;
  nameJp: string | null;
  generation: string;
  debutDate: string;
  birthday: string | null;
  color: string;
  youtubeChannelId: string | null;
}

/** Structural shape of a `streams` row, excluding its participants. */
export interface StreamRow {
  id: string;
  title: string;
  hostId: string;
  startedAt: Date;
  durationMin: number;
  kind: string;
  tags: string[];
}

function assertGeneration(value: string, talentId: string): GenerationId {
  if (!GENERATION_SET.has(value)) {
    throw new Error(`Invalid generation "${value}" for talent "${talentId}"`);
  }
  return value as GenerationId;
}

function assertStreamKind(value: string, streamId: string): StreamKind {
  if (!STREAM_KINDS.has(value)) {
    throw new Error(`Invalid stream kind "${value}" for stream "${streamId}"`);
  }
  return value as StreamKind;
}

export function toTalent(row: TalentRow): Talent {
  return {
    id: row.id,
    name: row.name,
    nameJp: row.nameJp,
    generation: assertGeneration(row.generation, row.id),
    debutDate: row.debutDate,
    birthday: row.birthday,
    color: row.color,
    youtubeChannelId: row.youtubeChannelId,
  };
}

/**
 * Map a stream row plus its participant ids into the domain `Stream`.
 *
 * - `startedAt` (a DB `Date`) is normalized to an ISO-8601 string, matching the
 *   domain contract and keeping the value serializable across the RSC boundary.
 * - `participantIds` are de-duplicated and sorted so the result is deterministic
 *   regardless of join/row order; the downstream graph builder is already
 *   order-independent, but determinism keeps snapshots and tests stable.
 */
export function toStream(row: StreamRow, participantIds: readonly string[]): Stream {
  return {
    id: row.id,
    title: row.title,
    hostId: row.hostId,
    startedAt: row.startedAt.toISOString(),
    durationMin: row.durationMin,
    kind: assertStreamKind(row.kind, row.id),
    participantIds: Array.from(new Set(participantIds)).sort((a, b) => a.localeCompare(b)),
    tags: row.tags,
  };
}
