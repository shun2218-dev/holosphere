CREATE TABLE "talent_devotion" (
	"talent_id" text PRIMARY KEY NOT NULL,
	"warmth" double precision,
	"conversation" double precision,
	"warmth_sample_size" integer DEFAULT 0 NOT NULL,
	"conversation_sample_size" integer DEFAULT 0 NOT NULL,
	"video_count" integer DEFAULT 0 NOT NULL,
	"top_video" jsonb,
	"computed_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "talent_devotion" ADD CONSTRAINT "talent_devotion_talent_id_talents_id_fk" FOREIGN KEY ("talent_id") REFERENCES "public"."talents"("id") ON DELETE cascade ON UPDATE no action;