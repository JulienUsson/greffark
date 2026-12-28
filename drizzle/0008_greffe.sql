ALTER TABLE "entries" ADD COLUMN "present_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "entries" ADD COLUMN "present_changed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "entries" ADD COLUMN "paid_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "entries" ADD COLUMN "paid_amount" integer;--> statement-breakpoint
ALTER TABLE "entries" ADD COLUMN "payment_method" text;--> statement-breakpoint
ALTER TABLE "entries" ADD COLUMN "paid_changed_at" timestamp with time zone;