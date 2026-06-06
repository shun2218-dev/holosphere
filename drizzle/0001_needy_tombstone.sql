CREATE INDEX "stream_participants_talent_id_idx" ON "stream_participants" USING btree ("talent_id");--> statement-breakpoint
CREATE INDEX "streams_host_id_idx" ON "streams" USING btree ("host_id");