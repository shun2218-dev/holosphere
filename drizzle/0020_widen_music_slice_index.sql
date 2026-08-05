-- Widen the music-slice partial index to include the new `dance` category (issue #189).
--
-- Migration 0018 created `streams_music_recent_idx` with the predicate
-- `tags && ARRAY['cover','original']`. Since #189 a 踊ってみた is tagged `dance` rather than
-- mislabelled `cover`, and the music slice — the population `getMusicCatalog`, the nightly
-- `music_songs` rollup and the song hub all read — is `cover ∪ original ∪ dance`
-- (`MUSIC_SLICE_CATEGORIES` in `src/domain/video/music.ts`). Postgres can only use a partial
-- index when its predicate implies the query's, so leaving the narrow predicate in place would
-- silently drop the slice read back to a full scan.
--
-- Hand-written, like 0018: Drizzle's partial-index generation is unreliable, so this index is
-- managed as custom SQL and deliberately kept out of the tracked schema (drizzle-kit would
-- otherwise churn a perpetual diff). Drop-and-recreate is safe — it is a read optimization with
-- no constraint attached.
DROP INDEX IF EXISTS "streams_music_recent_idx";
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "streams_music_recent_idx" ON "streams" USING btree ("started_at" DESC) WHERE "tags" && ARRAY['cover','original','dance']::text[];
