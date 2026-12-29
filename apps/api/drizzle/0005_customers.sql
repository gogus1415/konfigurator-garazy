CREATE TABLE "customers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"demo_session" text,
	"name" text DEFAULT '' NOT NULL,
	"email" text DEFAULT '' NOT NULL,
	"phone" text DEFAULT '' NOT NULL,
	"phone_key" text DEFAULT '' NOT NULL,
	"address" text DEFAULT '' NOT NULL,
	"tax_id" text DEFAULT '' NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "inquiries" ADD COLUMN "customer_id" uuid;--> statement-breakpoint
ALTER TABLE "quotes" ADD COLUMN "customer_id" uuid;--> statement-breakpoint
ALTER TABLE "customers" ADD CONSTRAINT "customers_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customers" ADD CONSTRAINT "customers_demo_session_sessions_id_fk" FOREIGN KEY ("demo_session") REFERENCES "public"."sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "customers_email_idx" ON "customers" USING btree ("tenant_id",lower("email"));--> statement-breakpoint
CREATE INDEX "customers_phone_idx" ON "customers" USING btree ("tenant_id","phone_key");--> statement-breakpoint
CREATE INDEX "customers_demo_idx" ON "customers" USING btree ("demo_session");--> statement-breakpoint
ALTER TABLE "inquiries" ADD CONSTRAINT "inquiries_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quotes" ADD CONSTRAINT "quotes_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "inquiries_customer_idx" ON "inquiries" USING btree ("customer_id");--> statement-breakpoint
CREATE INDEX "quotes_customer_idx" ON "quotes" USING btree ("customer_id");--> statement-breakpoint
-- Client base from the inquiries and offers that already exist. Same rules as src/lib/customers.ts:
-- one customer per e-mail or phone number (last 9 digits), oldest record first.
DO $$
DECLARE
	r record;
	k text;
	c uuid;
BEGIN
	FOR r IN
		SELECT 'i' AS kind, i."id", i."tenant_id", i."demo_session", i."created_at",
			trim(i."name") AS name, trim(i."email") AS email, trim(i."phone") AS phone, trim(i."postal_code") AS address, '' AS tax_id
		FROM "inquiries" i
		UNION ALL
		SELECT 'q', q."id", q."tenant_id", q."demo_session", q."created_at",
			trim(coalesce(q."data"->'customer'->>'name', '')), trim(coalesce(q."data"->'customer'->>'email', '')),
			trim(coalesce(q."data"->'customer'->>'phone', '')), trim(coalesce(q."data"->'customer'->>'address', '')),
			trim(coalesce(q."data"->'customer'->>'taxId', ''))
		FROM "quotes" q WHERE q."inquiry_id" IS NULL
		ORDER BY 5, 2
	LOOP
		CONTINUE WHEN r.name = '' AND r.email = '' AND r.phone = '';
		k := regexp_replace(r.phone, '\D', '', 'g');
		k := CASE WHEN length(k) >= 9 THEN right(k, 9) ELSE '' END;
		SELECT x."id" INTO c FROM "customers" x
		WHERE x."tenant_id" = r.tenant_id AND x."demo_session" IS NOT DISTINCT FROM r.demo_session
			AND ((r.email LIKE '%_@_%._%' AND lower(x."email") = lower(r.email)) OR (k <> '' AND x."phone_key" = k))
		ORDER BY (r.email <> '' AND lower(x."email") = lower(r.email)) DESC, x."created_at", x."id" LIMIT 1;
		IF c IS NULL THEN
			INSERT INTO "customers" ("tenant_id", "demo_session", "name", "email", "phone", "phone_key", "address", "tax_id", "created_at", "updated_at")
			VALUES (r.tenant_id, r.demo_session, r.name, r.email, r.phone, k, r.address, r.tax_id, r.created_at, r.created_at)
			RETURNING "id" INTO c;
		END IF;
		IF r.kind = 'i' THEN
			UPDATE "inquiries" SET "customer_id" = c WHERE "id" = r.id;
		ELSE
			UPDATE "quotes" SET "customer_id" = c WHERE "id" = r.id;
		END IF;
	END LOOP;
	UPDATE "quotes" q SET "customer_id" = i."customer_id" FROM "inquiries" i WHERE q."inquiry_id" = i."id";
END $$;
