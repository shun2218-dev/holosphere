CREATE TABLE "music_songs" (
	"song_key" text PRIMARY KEY NOT NULL,
	"display_name" text NOT NULL,
	"video_count" integer DEFAULT 0 NOT NULL,
	"talent_count" integer DEFAULT 0 NOT NULL,
	"total_views" bigint,
	"original_count" integer DEFAULT 0 NOT NULL,
	"cover_count" integer DEFAULT 0 NOT NULL,
	"videos" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"computed_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
-- Partial newest-first index over just the music slice (issue #158, ruling D3). Hand-written
-- because Drizzle's partial-index generation is unreliable, so it is managed as custom SQL here
-- and deliberately kept out of the tracked schema (drizzle-kit would otherwise churn a perpetual
-- diff). Supports a future `started_at DESC` read scoped to cover/original streams without scanning
-- every stream. Matches `arrayOverlaps(streams.tags, ['cover','original'])` (the `&&` overlap op).
CREATE INDEX IF NOT EXISTS "streams_music_recent_idx" ON "streams" USING btree ("started_at" DESC) WHERE "tags" && ARRAY['cover','original']::text[];
