CREATE TYPE "public"."generation" AS ENUM('gen0', 'gen1', 'gen2', 'gamers', 'gen3', 'gen4', 'gen5', 'holox');--> statement-breakpoint
CREATE TYPE "public"."stream_kind" AS ENUM('solo', 'collab');--> statement-breakpoint
CREATE TABLE "stream_participants" (
	"stream_id" text NOT NULL,
	"talent_id" text NOT NULL,
	CONSTRAINT "stream_participants_stream_id_talent_id_pk" PRIMARY KEY("stream_id","talent_id")
);
--> statement-breakpoint
CREATE TABLE "streams" (
	"id" text PRIMARY KEY NOT NULL,
	"title" text NOT NULL,
	"host_id" text NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"duration_min" integer NOT NULL,
	"kind" "stream_kind" NOT NULL,
	"tags" text[] DEFAULT '{}' NOT NULL
);
--> statement-breakpoint
CREATE TABLE "talents" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"generation" "generation" NOT NULL,
	"debut_date" date NOT NULL,
	"color" text NOT NULL
);
--> statement-breakpoint
ALTER TABLE "stream_participants" ADD CONSTRAINT "stream_participants_stream_id_streams_id_fk" FOREIGN KEY ("stream_id") REFERENCES "public"."streams"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stream_participants" ADD CONSTRAINT "stream_participants_talent_id_talents_id_fk" FOREIGN KEY ("talent_id") REFERENCES "public"."talents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "streams" ADD CONSTRAINT "streams_host_id_talents_id_fk" FOREIGN KEY ("host_id") REFERENCES "public"."talents"("id") ON DELETE cascade ON UPDATE no action;