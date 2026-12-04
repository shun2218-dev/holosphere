CREATE TABLE "music_video_gains" (
	"video_id" text PRIMARY KEY NOT NULL,
	"views_gained" bigint NOT NULL,
	"from_at" timestamp with time zone NOT NULL,
	"to_at" timestamp with time zone NOT NULL,
	"computed_at" timestamp with time zone DEFAULT now() NOT NULL
);
