ALTER TABLE "music_songs" ADD COLUMN "art_video_id" text;--> statement-breakpoint
ALTER TABLE "music_songs" ADD COLUMN "art_vertical" boolean DEFAULT false NOT NULL;