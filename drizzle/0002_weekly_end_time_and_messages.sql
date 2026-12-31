CREATE TABLE "messages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"phone" text DEFAULT '' NOT NULL,
	"topic" text NOT NULL,
	"team" text DEFAULT '' NOT NULL,
	"message" text DEFAULT '' NOT NULL,
	"done" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "settings" ALTER COLUMN "weekly_time" SET DEFAULT '18:30';--> statement-breakpoint
ALTER TABLE "settings" ADD COLUMN "weekly_end_time" text DEFAULT '21:00' NOT NULL;--> statement-breakpoint
UPDATE "settings" SET "weekly_time" = '18:30' WHERE "weekly_time" = '16:00';
