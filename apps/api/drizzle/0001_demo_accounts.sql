DROP INDEX "inquiries_tenant_seq_idx";--> statement-breakpoint
ALTER TABLE "inquiries" ADD COLUMN "demo_session" text;--> statement-breakpoint
ALTER TABLE "inquiries" ADD CONSTRAINT "inquiries_demo_session_sessions_id_fk" FOREIGN KEY ("demo_session") REFERENCES "public"."sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "inquiries_demo_seq_idx" ON "inquiries" USING btree ("demo_session","seq") WHERE "inquiries"."demo_session" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "inquiries_tenant_seq_idx" ON "inquiries" USING btree ("tenant_id","seq") WHERE "inquiries"."demo_session" is null;