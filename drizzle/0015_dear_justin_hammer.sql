CREATE TABLE "channel_stats_history" (
	"channel_id" text NOT NULL,
	"captured_at" timestamp with time zone NOT NULL,
	"view_count" bigint,
	"subscriber_count" bigint,
	"video_count" bigint,
	CONSTRAINT "channel_stats_history_channel_id_captured_at_pk" PRIMARY KEY("channel_id","captured_at")
);
