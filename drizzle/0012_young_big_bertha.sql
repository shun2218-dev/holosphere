CREATE TABLE "talent_milestones" (
	"talent_id" text NOT NULL,
	"kind" text NOT NULL,
	"label" text NOT NULL,
	"stream_id" text,
	"value" bigint,
	"achieved_at" timestamp with time zone,
	"computed_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "talent_milestones_talent_id_kind_pk" PRIMARY KEY("talent_id","kind")
);
--> statement-breakpoint
ALTER TABLE "talent_milestones" ADD CONSTRAINT "talent_milestones_talent_id_talents_id_fk" FOREIGN KEY ("talent_id") REFERENCES "public"."talents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "talent_milestones" ADD CONSTRAINT "talent_milestones_stream_id_streams_id_fk" FOREIGN KEY ("stream_id") REFERENCES "public"."streams"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "talent_milestones_talent_idx" ON "talent_milestones" USING btree ("talent_id");