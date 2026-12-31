-- The fictional brand of the `demo` tenant turned out to be a real manufacturer's name.
-- Texts only: numbers, colours, logo and logins stay as they are.
DO $do$
DECLARE
  t uuid;
BEGIN
  SELECT id INTO t FROM tenants WHERE slug = 'demo';
  IF t IS NULL THEN RETURN; END IF;
  UPDATE tenants SET
    name = regexp_replace(name, 'Stalgar( – demo)?', 'Twoja Firma – demo', 'g'),
    theme = regexp_replace(theme::text, 'Stalgar( – demo)?', 'Twoja Firma – demo', 'g')::jsonb,
    quote_settings = regexp_replace(quote_settings::text, 'Stalgar( – demo)?', 'Twoja Firma – demo', 'g')::jsonb
    WHERE id = t;
  UPDATE catalogs SET data = regexp_replace(data::text, 'Stalgar( – demo)?', 'Twoja Firma – demo', 'g')::jsonb
    WHERE tenant_id = t AND data::text LIKE '%Stalgar%';
  UPDATE quotes SET data = regexp_replace(data::text, 'Stalgar( – demo)?', 'Twoja Firma – demo', 'g')::jsonb
    WHERE tenant_id = t AND data::text LIKE '%Stalgar%';
  UPDATE sessions SET brand = regexp_replace(brand::text, 'Stalgar( – demo)?', 'Twoja Firma – demo', 'g')::jsonb
    WHERE brand::text LIKE '%Stalgar%' AND user_id IN (SELECT id FROM users WHERE tenant_id = t);
END
$do$;
