ALTER TABLE "competitions" ADD COLUMN "start_date" date;--> statement-breakpoint
ALTER TABLE "competitions" ADD COLUMN "end_date" date;--> statement-breakpoint
ALTER TABLE "competitions" ADD COLUMN "venue" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "competitions" ADD COLUMN "address" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "competitions" ADD COLUMN "mentions" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "competitions" ADD COLUMN "contact_name" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "competitions" ADD COLUMN "contact_phone" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "competitions" ADD COLUMN "contact_email" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "departs" ADD COLUMN "finish" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "departs" ADD COLUMN "rhythm" text DEFAULT '' NOT NULL;--> statement-breakpoint
UPDATE "competitions" SET "address" = "location";
