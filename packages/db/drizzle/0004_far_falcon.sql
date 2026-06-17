CREATE TABLE "worker_heartbeat" (
	"id" text PRIMARY KEY NOT NULL,
	"pid" integer,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_beat_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
DROP INDEX "document_versions_doc_hash_idx";--> statement-breakpoint
CREATE INDEX "document_versions_doc_hash_idx" ON "document_versions" USING btree ("document_id","content_hash");