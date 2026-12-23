CREATE TABLE "archers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"competition_id" integer NOT NULL,
	"token" text NOT NULL,
	"licence" text NOT NULL,
	"last_name" text NOT NULL,
	"first_name" text NOT NULL,
	"sex" text NOT NULL,
	"club" text NOT NULL,
	"weapon" text NOT NULL,
	"age_category" text NOT NULL,
	"trispot" boolean DEFAULT false NOT NULL,
	"email" text NOT NULL,
	"phone" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "archers_token_unique" UNIQUE("token"),
	CONSTRAINT "archers_competition_id_licence_unique" UNIQUE("competition_id","licence")
);
--> statement-breakpoint
CREATE TABLE "assets" (
	"id" serial PRIMARY KEY NOT NULL,
	"competition_id" integer NOT NULL,
	"kind" text NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"mime" text NOT NULL,
	"data" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "competitions" (
	"id" serial PRIMARY KEY NOT NULL,
	"slug" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"archived_at" timestamp with time zone,
	"stats" jsonb,
	"name" text DEFAULT 'Concours salle 18 m' NOT NULL,
	"location" text DEFAULT '' NOT NULL,
	"dates" text DEFAULT '' NOT NULL,
	"info" text DEFAULT '' NOT NULL,
	"registration_open" boolean DEFAULT false NOT NULL,
	"price_youth" integer DEFAULT 700,
	"price_adult" integer DEFAULT 1000,
	"price_beginner" integer,
	"organizer" text DEFAULT '' NOT NULL,
	"coordinates" text DEFAULT '' NOT NULL,
	"referees" text DEFAULT '' NOT NULL,
	"highlight" text DEFAULT '' NOT NULL,
	"registration_deadline" date,
	"shooting_start" text DEFAULT 'À l''issue des 3 volées d''échauffement' NOT NULL,
	"payments" text DEFAULT 'cb,especes,cheque' NOT NULL,
	"rewards" text DEFAULT '' NOT NULL,
	"teams" text DEFAULT '' NOT NULL,
	"excluded_categories" text DEFAULT '' NOT NULL,
	"closing" text DEFAULT 'Amitiés sportives.' NOT NULL,
	CONSTRAINT "competitions_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "departs" (
	"id" serial PRIMARY KEY NOT NULL,
	"competition_id" integer NOT NULL,
	"position" integer NOT NULL,
	"label" text NOT NULL,
	"buttes" integer DEFAULT 15 NOT NULL,
	"day" text DEFAULT '' NOT NULL,
	"greffe" text DEFAULT '' NOT NULL,
	"warmup" text DEFAULT '' NOT NULL,
	"results" text DEFAULT '' NOT NULL
);
--> statement-breakpoint
CREATE TABLE "entries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"archer_id" uuid NOT NULL,
	"depart_id" integer NOT NULL,
	"status" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "entries_archer_id_depart_id_unique" UNIQUE("archer_id","depart_id")
);
--> statement-breakpoint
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
CREATE TABLE "settings" (
	"id" integer PRIMARY KEY DEFAULT 1 NOT NULL,
	"licensees_imported_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "archers" ADD CONSTRAINT "archers_competition_id_competitions_id_fk" FOREIGN KEY ("competition_id") REFERENCES "public"."competitions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assets" ADD CONSTRAINT "assets_competition_id_competitions_id_fk" FOREIGN KEY ("competition_id") REFERENCES "public"."competitions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "departs" ADD CONSTRAINT "departs_competition_id_competitions_id_fk" FOREIGN KEY ("competition_id") REFERENCES "public"."competitions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "entries" ADD CONSTRAINT "entries_archer_id_archers_id_fk" FOREIGN KEY ("archer_id") REFERENCES "public"."archers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "entries" ADD CONSTRAINT "entries_depart_id_departs_id_fk" FOREIGN KEY ("depart_id") REFERENCES "public"."departs"("id") ON DELETE cascade ON UPDATE no action;