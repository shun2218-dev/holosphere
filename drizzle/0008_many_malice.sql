CREATE TABLE "video_stats" (
	"video_id" text PRIMARY KEY NOT NULL,
	"view_count" bigint,
	"like_count" bigint,
	"comment_count" bigint,
	"fetched_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "video_stats" ADD CONSTRAINT "video_stats_video_id_streams_id_fk" FOREIGN KEY ("video_id") REFERENCES "public"."streams"("id") ON DELETE cascade ON UPDATE no action;