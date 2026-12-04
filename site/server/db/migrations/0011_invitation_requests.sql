CREATE TYPE "public"."invitation_kind" AS ENUM('personal', 'services', 'hospitality', 'community', 'property', 'business', 'other');--> statement-breakpoint
CREATE TYPE "public"."invitation_status" AS ENUM('new', 'read', 'done');--> statement-breakpoint
CREATE TABLE "invitation" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"kind" "invitation_kind",
	"about" text NOT NULL,
	"current_site" text,
	"status" "invitation_status" DEFAULT 'new' NOT NULL,
	"created_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid
);
