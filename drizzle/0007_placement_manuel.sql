ALTER TABLE "departs" ADD COLUMN "manual_plan" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "entries" ADD COLUMN "butte" integer;--> statement-breakpoint
ALTER TABLE "entries" ADD COLUMN "letter" text;