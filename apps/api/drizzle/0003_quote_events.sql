CREATE TABLE "quote_events" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"quote_id" uuid NOT NULL,
	"user_id" uuid,
	"action" text NOT NULL,
	"gross_cents" bigint,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "quote_events" ADD CONSTRAINT "quote_events_quote_id_quotes_id_fk" FOREIGN KEY ("quote_id") REFERENCES "public"."quotes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quote_events" ADD CONSTRAINT "quote_events_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "quote_events_quote_idx" ON "quote_events" USING btree ("quote_id");--> statement-breakpoint
-- History of offers written before this table existed.
INSERT INTO "quote_events" ("quote_id", "user_id", "action", "created_at")
SELECT "id", "user_id", "action", "at" FROM (
	SELECT q."id", e."user_id", e."data"->>'action' AS "action", e."created_at" AS "at", e."id" AS "ord"
	FROM "quotes" q
	JOIN "inquiry_events" e ON e."inquiry_id" = q."inquiry_id" AND e."type" = 'quote' AND e."data"->>'number' = q."number"
	UNION ALL
	SELECT "id", NULL, 'created', "created_at", 0 FROM "quotes" WHERE "inquiry_id" IS NULL
	UNION ALL
	SELECT "id", NULL, 'ordered', "ordered_at", 1 FROM "quotes" WHERE "inquiry_id" IS NULL AND "ordered_at" IS NOT NULL
	UNION ALL
	SELECT "id", NULL, 'sent', "updated_at", 2 FROM "quotes" WHERE "inquiry_id" IS NULL AND "status" = 'sent'
) h ORDER BY "at", "ord";
