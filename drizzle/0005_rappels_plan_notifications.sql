ALTER TABLE "archers" ADD COLUMN "reminder_sent_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "competitions" ADD COLUMN "public_plan" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "competitions" ADD COLUMN "reminder_days" integer DEFAULT 3 NOT NULL;--> statement-breakpoint
ALTER TABLE "competitions" ADD COLUMN "notify_mode" text DEFAULT 'off' NOT NULL;--> statement-breakpoint
ALTER TABLE "competitions" ADD COLUMN "notify_emails" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "competitions" ADD COLUMN "digest_sent_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "entries" ADD COLUMN "cancelled_at" timestamp with time zone;