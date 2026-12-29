-- Preparing an offer now moves a new inquiry to "contacted" (shown as "W trakcie"); catch up with existing ones.
WITH moved AS (
	UPDATE "inquiries" i SET "status" = 'contacted', "updated_at" = now()
	WHERE i."status" = 'new' AND EXISTS (
		SELECT 1 FROM "quotes" q WHERE q."inquiry_id" = i."id" AND q."status" IN ('draft', 'ready')
	)
	RETURNING i."id"
)
INSERT INTO "inquiry_events" ("inquiry_id", "type", "data")
SELECT "id", 'status', '{"from":"new","to":"contacted"}'::jsonb FROM moved;
