/**
 * Drizzle schema for HoloSphere persistence.
 *
 * The relational model is intentionally normalized so the *pure* domain layer
 * (`src/domain`) stays the single source of truth for derived structures:
 *
 *   - `talents`             — one row per talent.
 *   - `streams`             — one row per stream (host + metadata + tags).
 *   - `stream_participants` — the raw collaboration edges: one row per
 *                             (stream, talent) participation. The weighted
 *                             talent⇄talent graph is *derived* from these by
 *                             `buildCollaborationGraph`, never stored, so there
 *                             is no denormalized edge table to drift out of sync.
 *
 * Enums mirror the domain unions exactly (`GENERATIONS`, `StreamKind`) so the
 * database enforces the same invariants the type system does.
 */
import { relations } from 'drizzle-orm';
import {
  date,
  index,
  integer,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

import { GENERATIONS } from '@/domain/types';

/** Postgres enum kept in lock-step with the domain `GenerationId` union. */
export const generationEnum = pgEnum('generation', GENERATIONS);

/** Postgres enum kept in lock-step with the domain `StreamKind` union. */
export const streamKindEnum = pgEnum('stream_kind', ['solo', 'collab']);

export const talents = pgTable('talents', {
  /** Stable kebab-case handle, e.g. "pekora". */
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  generation: generationEnum('generation').notNull(),
  /** Stored as a calendar date; surfaced to the domain as a "YYYY-MM-DD" string. */
  debutDate: date('debut_date', { mode: 'string' }).notNull(),
  /** Character birthday as "MM-DD" (month-day only). Nullable — may be unknown. */
  birthday: text('birthday'),
  /** Brand / oshi-mark color, hex string e.g. "#AB47BC". */
  color: text('color').notNull(),
  /**
   * YouTube channel id (`UC…`) — the RSS/backfill source for this talent.
   * Nullable + unique: the roster is filled in incrementally (many talents have
   * none yet), and a channel maps to at most one talent. Postgres allows many
   * NULLs under a UNIQUE constraint, so unregistered talents don't collide.
   */
  youtubeChannelId: text('youtube_channel_id').unique(),
});

export const streams = pgTable(
  'streams',
  {
    id: text('id').primaryKey(),
    title: text('title').notNull(),
    /** Channel that hosted the stream. */
    hostId: text('host_id')
      .notNull()
      .references(() => talents.id, { onDelete: 'cascade' }),
    /** Stored with timezone; surfaced to the domain as an ISO-8601 string. */
    startedAt: timestamp('started_at', {
      withTimezone: true,
      mode: 'date',
    }).notNull(),
    durationMin: integer('duration_min').notNull(),
    kind: streamKindEnum('kind').notNull(),
    /** Free-form tags. A scalar array is fine here — tags are not relational entities. */
    tags: text('tags').array().notNull().default([]),
  },
  // Postgres does not auto-index FK columns; index host lookups + cascade deletes.
  (table) => [index('streams_host_id_idx').on(table.hostId)],
);

/**
 * Join table = the collaboration edges. The composite primary key guarantees a
 * talent appears at most once per stream, and both FKs guarantee referential
 * integrity (no participation can reference a missing stream or talent).
 */
export const streamParticipants = pgTable(
  'stream_participants',
  {
    streamId: text('stream_id')
      .notNull()
      .references(() => streams.id, { onDelete: 'cascade' }),
    talentId: text('talent_id')
      .notNull()
      .references(() => talents.id, { onDelete: 'cascade' }),
  },
  (table) => [
    primaryKey({ columns: [table.streamId, table.talentId] }),
    // The composite PK covers stream_id-prefixed lookups; this covers the
    // reverse direction ("which streams did talent X join?") + cascade deletes.
    index('stream_participants_talent_id_idx').on(table.talentId),
  ],
);

export const talentsRelations = relations(talents, ({ many }) => ({
  hostedStreams: many(streams),
  participations: many(streamParticipants),
}));

export const streamsRelations = relations(streams, ({ one, many }) => ({
  host: one(talents, { fields: [streams.hostId], references: [talents.id] }),
  participants: many(streamParticipants),
}));

export const streamParticipantsRelations = relations(streamParticipants, ({ one }) => ({
  stream: one(streams, {
    fields: [streamParticipants.streamId],
    references: [streams.id],
  }),
  talent: one(talents, {
    fields: [streamParticipants.talentId],
    references: [talents.id],
  }),
}));

/** Full schema object handed to `drizzle()` so the relational query API works. */
export const schema = {
  talents,
  streams,
  streamParticipants,
  talentsRelations,
  streamsRelations,
  streamParticipantsRelations,
};
