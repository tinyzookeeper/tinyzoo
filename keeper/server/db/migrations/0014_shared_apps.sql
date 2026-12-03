ALTER TABLE "incidents" ADD COLUMN "app" text;--> statement-breakpoint
ALTER TABLE "site_restarts" ADD COLUMN "app" text;--> statement-breakpoint
ALTER TABLE "site_restarts" ADD COLUMN "alerted" boolean DEFAULT false NOT NULL;--> statement-breakpoint
CREATE INDEX "incidents_app_idx" ON "incidents" USING btree ("app","started_at");--> statement-breakpoint
CREATE INDEX "site_restarts_app_at_idx" ON "site_restarts" USING btree ("app","at");