CREATE TABLE "tag_aliases" (
	"alias" text PRIMARY KEY NOT NULL,
	"canonical" text NOT NULL,
	"source" text NOT NULL
);
--> statement-breakpoint
ALTER TABLE "streams" ADD COLUMN "raw_tags" text[] DEFAULT '{}' NOT NULL;--> statement-breakpoint
CREATE INDEX "tag_aliases_canonical_idx" ON "tag_aliases" USING btree ("canonical");