CREATE TABLE "archers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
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
	CONSTRAINT "archers_licence_unique" UNIQUE("licence")
);
--> statement-breakpoint
CREATE TABLE "departs" (
	"id" serial PRIMARY KEY NOT NULL,
	"position" integer NOT NULL,
	"label" text NOT NULL,
	"buttes" integer DEFAULT 15 NOT NULL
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
CREATE TABLE "settings" (
	"id" integer PRIMARY KEY DEFAULT 1 NOT NULL,
	"name" text DEFAULT 'Concours salle 18 m' NOT NULL,
	"location" text DEFAULT '' NOT NULL,
	"dates" text DEFAULT '' NOT NULL,
	"info" text DEFAULT '' NOT NULL,
	"registration_open" boolean DEFAULT false NOT NULL,
	"price_youth" integer DEFAULT 700,
	"price_adult" integer DEFAULT 1000,
	"price_beginner" integer
);
--> statement-breakpoint
ALTER TABLE "entries" ADD CONSTRAINT "entries_archer_id_archers_id_fk" FOREIGN KEY ("archer_id") REFERENCES "public"."archers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "entries" ADD CONSTRAINT "entries_depart_id_departs_id_fk" FOREIGN KEY ("depart_id") REFERENCES "public"."departs"("id") ON DELETE cascade ON UPDATE no action;