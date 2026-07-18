/**
 * Shared cache-tag constants.
 *
 * Kept in their own module (no `server-only`, no `use cache`) so both the cached
 * read layer (`queries.ts`) and the Server Action mutation layer (`actions.ts`)
 * can reference the same tags without importing each other.
 */
export const TALENTS_TAG = 'talents';
export const STREAMS_TAG = 'streams';

/**
 * Cache tag for the whole-dataset analytics snapshots (`analytics_snapshots`).
 * `getAnalyticsSnapshots()` tags its `use cache` entry with this so the nightly
 * analytics job's UPSERTs can invalidate the macro dashboard on the next
 * revalidation (UI_SPEC §5; YOUTUBE_ANALYTICS_SPEC §4.7). Coarse on purpose — the
 * table holds a handful of keyed JSONB rows that are always read together.
 */
export const ANALYTICS_TAG = 'analytics';

/**
 * Cache tag for the music-page reads (epic #153). Additive alongside the coarse
 * `STREAMS_TAG` — ingestion's existing `revalidateTag(STREAMS_TAG)` already busts
 * the music catalog; this precise tag exists so a future music-only refresh (e.g.
 * the nightly derivation of issue #158) can invalidate the music surface without
 * flushing every stream read.
 */
export const MUSIC_TAG = 'music';

/**
 * Precise per-talent cache tag, e.g. `talent:pekora`. The scoped Talent Detail
 * read (`getTalentPageData`) tags its entry with this in addition to the coarse
 * `TALENTS_TAG`/`STREAMS_TAG`, so a future, fine-grained invalidation can bust a
 * single talent's page without flushing every cached read. Until that wiring
 * exists, the coarse tags still cover invalidation (ingestion already busts
 * `STREAMS_TAG`); this is purely additive.
 */
export function talentTag(talentId: string): string {
  return `talent:${talentId}`;
}
