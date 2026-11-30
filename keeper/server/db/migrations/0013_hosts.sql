CREATE TABLE "host_actions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"host_id" uuid,
	"host_slug" text NOT NULL,
	"workspace_id" uuid NOT NULL,
	"at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"user_id" uuid,
	"via" text NOT NULL,
	"token_id" uuid,
	"action" text NOT NULL,
	"detail" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"outcome" text DEFAULT 'ok' NOT NULL
);
--> statement-breakpoint
CREATE TABLE "host_builds" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"host_id" uuid NOT NULL,
	"number" integer NOT NULL,
	"list" jsonb NOT NULL,
	"resolved" jsonb,
	"state" text DEFAULT 'queued' NOT NULL,
	"error" text,
	"started_at" timestamp (3) with time zone,
	"finished_at" timestamp (3) with time zone,
	"deployed_at" timestamp (3) with time zone,
	"started_by" uuid,
	"source" text DEFAULT 'recorded' NOT NULL,
	"runner" text DEFAULT '' NOT NULL,
	"runner_ref" text DEFAULT '' NOT NULL,
	"created_at" timestamp (3) with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "host_placements" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"host_id" uuid NOT NULL,
	"address" text NOT NULL,
	"design" text NOT NULL,
	"created_by" uuid,
	"created_at" timestamp (3) with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "hosts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"slug" text NOT NULL,
	"name" text NOT NULL,
	"notes" text DEFAULT '' NOT NULL,
	"list" jsonb NOT NULL,
	"list_updated_at" timestamp (3) with time zone,
	"list_updated_by" uuid,
	"live_build_id" uuid,
	"created_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp (3) with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "host_actions" ADD CONSTRAINT "host_actions_host_id_hosts_id_fk" FOREIGN KEY ("host_id") REFERENCES "public"."hosts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "host_actions" ADD CONSTRAINT "host_actions_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "host_actions" ADD CONSTRAINT "host_actions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "host_actions" ADD CONSTRAINT "host_actions_token_id_tokens_id_fk" FOREIGN KEY ("token_id") REFERENCES "public"."tokens"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "host_builds" ADD CONSTRAINT "host_builds_host_id_hosts_id_fk" FOREIGN KEY ("host_id") REFERENCES "public"."hosts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "host_builds" ADD CONSTRAINT "host_builds_started_by_users_id_fk" FOREIGN KEY ("started_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "host_placements" ADD CONSTRAINT "host_placements_host_id_hosts_id_fk" FOREIGN KEY ("host_id") REFERENCES "public"."hosts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "host_placements" ADD CONSTRAINT "host_placements_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hosts" ADD CONSTRAINT "hosts_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hosts" ADD CONSTRAINT "hosts_list_updated_by_users_id_fk" FOREIGN KEY ("list_updated_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "host_actions_host_at_idx" ON "host_actions" USING btree ("host_id","at");--> statement-breakpoint
CREATE INDEX "host_actions_workspace_at_idx" ON "host_actions" USING btree ("workspace_id","at");--> statement-breakpoint
CREATE UNIQUE INDEX "host_builds_host_number_unique" ON "host_builds" USING btree ("host_id","number");--> statement-breakpoint
CREATE UNIQUE INDEX "host_placements_address_unique" ON "host_placements" USING btree ("address");--> statement-breakpoint
CREATE UNIQUE INDEX "hosts_slug_unique" ON "hosts" USING btree ("slug");--> statement-breakpoint
CREATE INDEX "hosts_workspace_idx" ON "hosts" USING btree ("workspace_id");