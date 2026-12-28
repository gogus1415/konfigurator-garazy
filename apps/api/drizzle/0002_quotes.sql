CREATE TABLE "quotes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"inquiry_id" uuid,
	"demo_session" text,
	"number" text NOT NULL,
	"seq" integer NOT NULL,
	"order_number" text,
	"order_seq" integer,
	"ordered_at" timestamp with time zone,
	"status" text DEFAULT 'draft' NOT NULL,
	"data" jsonb NOT NULL,
	"config" jsonb,
	"name" text DEFAULT '' NOT NULL,
	"gross_cents" bigint DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "files" ADD COLUMN "quote_id" uuid;--> statement-breakpoint
ALTER TABLE "sessions" ADD COLUMN "brand" jsonb;--> statement-breakpoint
ALTER TABLE "tenants" ADD COLUMN "quote_settings" jsonb;--> statement-breakpoint
ALTER TABLE "quotes" ADD CONSTRAINT "quotes_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quotes" ADD CONSTRAINT "quotes_inquiry_id_inquiries_id_fk" FOREIGN KEY ("inquiry_id") REFERENCES "public"."inquiries"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quotes" ADD CONSTRAINT "quotes_demo_session_sessions_id_fk" FOREIGN KEY ("demo_session") REFERENCES "public"."sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "quotes_tenant_seq_idx" ON "quotes" USING btree ("tenant_id","seq") WHERE "quotes"."demo_session" is null;--> statement-breakpoint
CREATE UNIQUE INDEX "quotes_tenant_order_seq_idx" ON "quotes" USING btree ("tenant_id","order_seq") WHERE "quotes"."demo_session" is null;--> statement-breakpoint
CREATE INDEX "quotes_tenant_created_idx" ON "quotes" USING btree ("tenant_id","created_at");--> statement-breakpoint
CREATE INDEX "quotes_inquiry_idx" ON "quotes" USING btree ("inquiry_id");--> statement-breakpoint
CREATE INDEX "quotes_demo_idx" ON "quotes" USING btree ("demo_session");--> statement-breakpoint
ALTER TABLE "files" ADD CONSTRAINT "files_quote_id_quotes_id_fk" FOREIGN KEY ("quote_id") REFERENCES "public"."quotes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "files_quote_idx" ON "files" USING btree ("quote_id");