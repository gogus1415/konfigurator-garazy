CREATE TABLE "leads" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"company" text DEFAULT '' NOT NULL,
	"phone" text NOT NULL,
	"email" text DEFAULT '' NOT NULL,
	"kind" text NOT NULL,
	"day" date,
	"part" text NOT NULL,
	"message" text DEFAULT '' NOT NULL,
	"consent" text,
	"email_consent" text,
	"done_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "site_settings" (
	"id" integer PRIMARY KEY NOT NULL,
	"data" jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "leads_created_idx" ON "leads" USING btree ("created_at");
--> statement-breakpoint
INSERT INTO "site_settings" ("id", "data") VALUES (1, '{"phone":"603 197 643","hours":"","company":"Softberry Dawid Janus","pricing":{"visible":true,"setup":300,"monthly":400,"monthlyFrom":true,"net":true,"freeMonths":1,"freeFor":5,"note":""}}') ON CONFLICT DO NOTHING;
