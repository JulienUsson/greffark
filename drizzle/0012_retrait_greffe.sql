ALTER TABLE "entries" DROP COLUMN "present_at";--> statement-breakpoint
ALTER TABLE "entries" DROP COLUMN "present_changed_at";--> statement-breakpoint
ALTER TABLE "entries" DROP COLUMN "paid_at";--> statement-breakpoint
ALTER TABLE "entries" DROP COLUMN "paid_amount";--> statement-breakpoint
ALTER TABLE "entries" DROP COLUMN "payment_method";--> statement-breakpoint
ALTER TABLE "entries" DROP COLUMN "paid_changed_at";--> statement-breakpoint
UPDATE "competitions" SET "stats" = "stats" - 'finance' WHERE "stats" ? 'finance';