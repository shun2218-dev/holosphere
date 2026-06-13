CREATE TABLE "talent_terms" (
	"talent_id" text NOT NULL,
	"term" text NOT NULL,
	"lang" text NOT NULL,
	"count" integer NOT NULL,
	CONSTRAINT "talent_terms_talent_id_term_pk" PRIMARY KEY("talent_id","term")
);
--> statement-breakpoint
ALTER TABLE "talent_terms" ADD CONSTRAINT "talent_terms_talent_id_talents_id_fk" FOREIGN KEY ("talent_id") REFERENCES "public"."talents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "talent_terms_talent_idx" ON "talent_terms" USING btree ("talent_id");