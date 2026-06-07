/**
 * Core domain model for HoloSphere.
 *
 * These types are deliberately framework-agnostic — no React, no DOM. Every
 * visualization is derived from this model by the pure functions in this folder,
 * which keeps geometry/aggregation independently testable from rendering.
 */

/** Canonical generation/branch identifiers, ordered from earliest to latest. */
export const GENERATIONS = [
  'gen0',
  'gen1',
  'gen2',
  'gamers',
  'gen3',
  'gen4',
  'gen5',
  'holox',
] as const;

export type GenerationId = (typeof GENERATIONS)[number];

export interface Talent {
  /** Stable unique id (kebab-case handle). */
  id: string;
  /** Display name. */
  name: string;
  generation: GenerationId;
  /** ISO-8601 date (YYYY-MM-DD) of debut. */
  debutDate: string;
  /**
   * Character birthday as "MM-DD" (month-day only — VTuber birthdays carry no
   * year). `null` when unknown.
   */
  birthday: string | null;
  /** Brand / oshi-mark color as a hex string (e.g. "#AB47BC"). */
  color: string;
}

export type StreamKind = 'solo' | 'collab';

export interface Stream {
  id: string;
  title: string;
  /** Talent id of the channel that hosted the stream. */
  hostId: string;
  /** ISO-8601 datetime the stream started. */
  startedAt: string;
  durationMin: number;
  kind: StreamKind;
  /**
   * Talent ids of everyone on the stream, including the host. For a `solo`
   * stream this is exactly `[hostId]`.
   */
  participantIds: string[];
  tags: string[];
}

/** A self-contained dataset: the talents and their streams. */
export interface FandomDataset {
  talents: Talent[];
  streams: Stream[];
}
