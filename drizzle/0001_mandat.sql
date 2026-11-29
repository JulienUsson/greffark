CREATE TABLE "assets" (
	"id" serial PRIMARY KEY NOT NULL,
	"kind" text NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"mime" text NOT NULL,
	"data" text NOT NULL
);
--> statement-breakpoint
ALTER TABLE "departs" ADD COLUMN "day" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "departs" ADD COLUMN "greffe" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "departs" ADD COLUMN "warmup" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "departs" ADD COLUMN "results" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "settings" ADD COLUMN "organizer" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "settings" ADD COLUMN "coordinates" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "settings" ADD COLUMN "referees" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "settings" ADD COLUMN "highlight" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "settings" ADD COLUMN "registration_deadline" date;--> statement-breakpoint
ALTER TABLE "settings" ADD COLUMN "shooting_start" text DEFAULT 'À l''issue des 3 volées d''échauffement' NOT NULL;--> statement-breakpoint
ALTER TABLE "settings" ADD COLUMN "payments" text DEFAULT 'cb,especes,cheque' NOT NULL;--> statement-breakpoint
ALTER TABLE "settings" ADD COLUMN "rewards" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "settings" ADD COLUMN "teams" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "settings" ADD COLUMN "excluded_categories" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "settings" ADD COLUMN "closing" text DEFAULT 'Amitiés sportives.' NOT NULL;