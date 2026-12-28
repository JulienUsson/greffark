ALTER TABLE "competitions" ADD COLUMN "waitlist_confirm_hours" integer DEFAULT 48 NOT NULL;--> statement-breakpoint
ALTER TABLE "entries" ADD COLUMN "offer_expires_at" timestamp with time zone;