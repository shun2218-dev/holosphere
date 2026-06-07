ALTER TABLE "talents" ADD COLUMN "youtube_channel_id" text;--> statement-breakpoint
ALTER TABLE "talents" ADD CONSTRAINT "talents_youtube_channel_id_unique" UNIQUE("youtube_channel_id");