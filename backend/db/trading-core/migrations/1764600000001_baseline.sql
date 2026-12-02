-- Up Migration
-- pgcrypto: gen_random_uuid() for UUID primary keys on every future table.
CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA public;

-- citext: case-insensitive text (emails, tickers) without lower() casts.
CREATE EXTENSION IF NOT EXISTS citext WITH SCHEMA public;

-- set_updated_at() is defined by the NEW project's users migration, which is out
-- of scope here (OLD owns identity). Every table below attaches it as a trigger,
-- so the helper is relocated into this baseline unchanged.
CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS trigger AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Down Migration
DROP FUNCTION IF EXISTS set_updated_at();
DROP EXTENSION IF EXISTS citext;
DROP EXTENSION IF EXISTS pgcrypto;
