/**
 * Shared cache-tag constants.
 *
 * Kept in their own module (no `server-only`, no `use cache`) so both the cached
 * read layer (`queries.ts`) and the Server Action mutation layer (`actions.ts`)
 * can reference the same tags without importing each other.
 */
export const TALENTS_TAG = 'talents';
export const STREAMS_TAG = 'streams';
