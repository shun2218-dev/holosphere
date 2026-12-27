/**
 * Wire-format validation for the ingestion webhook.
 *
 * `streamIngestSchema` is a *strict* mirror of the domain `Stream` (src/domain/
 * types.ts): every field is validated, unknown keys are rejected, and the
 * documented cross-field invariants are enforced. Keeping validation here — at
 * the trust boundary — means the rest of the pipeline (`ingestStream`) can treat
 * its input as a fully-trusted `Stream`.
 */
import { z } from 'zod';

import { sharedVideoCredits } from '@/data/shared-channel';
import { normalizeTags } from '@/domain/tag/tags';
import type { Stream } from '@/domain/types';
import { canonicalizeIngestTag } from '@/ingestion/tags';

export const streamIngestSchema = z
  .object({
    id: z.string().trim().min(1, 'id is required').max(128),
    title: z.string().trim().min(1, 'title is required').max(512),
    hostId: z.string().trim().min(1, 'hostId is required').max(128),
    // ISO-8601 datetime; `offset: true` accepts both a UTC `Z` and a numeric
    // timezone offset (e.g. "2024-03-04T20:00:00+09:00").
    startedAt: z.string().datetime({
      offset: true,
      message: 'startedAt must be an ISO-8601 datetime',
    }),
    durationMin: z.number().int().positive('durationMin must be a positive integer'),
    kind: z.enum(['solo', 'collab']),
    // Bounded to keep a hostile/buggy webhook from submitting an unbounded
    // payload and inflating the transaction.
    participantIds: z
      .array(z.string().trim().min(1, 'participant ids must be non-empty').max(128))
      .min(1, 'participantIds must include at least the host')
      .max(256, 'too many participantIds'),
    tags: z.array(z.string().max(64)).max(64, 'too many tags'),
    // Raw description, audit-only (see Stream.description). Bounded generously
    // (YouTube caps descriptions at 5000 chars) so a hostile payload can't bloat
    // the row, but never truncated in practice.
    description: z.string().max(10_000).optional(),
  })
  .strict()
  .superRefine((stream, ctx) => {
    // Domain invariant: participants always include the host.
    if (!stream.participantIds.includes(stream.hostId)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['participantIds'],
        message: 'participantIds must include hostId',
      });
    }
    // Domain invariant: a `solo` stream is exactly `[hostId]`.
    if (stream.kind === 'solo') {
      const unique = new Set(stream.participantIds);
      if (unique.size !== 1 || !unique.has(stream.hostId)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['participantIds'],
          message: 'a solo stream must have participantIds equal to [hostId]',
        });
      }
    }
  })
  // Coerce `tags` into the controlled vocabulary (see `@/domain/tags`). Done as a
  // normalisation rather than a hard reject so a slightly off-spec LLM tag set
  // never drops the whole (otherwise valid) stream — the chip vocabulary is kept
  // clean without losing the stream's deterministic fields. The game/topic aliases
  // marked `foldOnIngest` are folded first (#383), so a new video tagged `テトリス99` is
  // stored as `Tetris 99`. No other synonym is applied here: none of these map to a
  // category, so the category slots and music classification are unchanged.
  //
  // Before that, whose video it is on the channel two talents share (#532): a talent's own
  // id is dropped from the tags, so the tags need the final participants.
  .transform((input): Stream => {
    const stream = { ...input, ...sharedVideoCredits(input) };
    return {
      ...stream,
      tags: normalizeTags(stream.tags.map(canonicalizeIngestTag), stream.participantIds),
    };
  });

export type StreamIngestInput = z.infer<typeof streamIngestSchema>;

// Compile-time guarantee that the schema stays in lock-step with the domain
// `Stream`: if either side gains/loses/retypes a field, this stops compiling.
type Exact<A, B> = [A] extends [B] ? ([B] extends [A] ? true : never) : never;
const _exactness: Exact<StreamIngestInput, Stream> = true;
void _exactness;
