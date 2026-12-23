CREATE TABLE "licensees" (
	"licence" text PRIMARY KEY NOT NULL,
	"last_name" text NOT NULL,
	"first_name" text NOT NULL,
	"sex" text NOT NULL,
	"birth_year" integer,
	"club" text NOT NULL,
	"status" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
ALTER TABLE "settings" ADD COLUMN "licensees_imported_at" timestamp with time zone;