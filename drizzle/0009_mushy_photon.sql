CREATE TABLE "video_stats_history" (
	"video_id" text NOT NULL,
	"captured_at" timestamp with time zone NOT NULL,
	"view_count" bigint,
	"like_count" bigint,
	"comment_count" bigint,
	CONSTRAINT "video_stats_history_video_id_captured_at_pk" PRIMARY KEY("video_id","captured_at")
);
--> statement-breakpoint
ALTER TABLE "video_stats_history" ADD CONSTRAINT "video_stats_history_video_id_streams_id_fk" FOREIGN KEY ("video_id") REFERENCES "public"."streams"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "video_stats_history_video_idx" ON "video_stats_history" USING btree ("video_id","captured_at");