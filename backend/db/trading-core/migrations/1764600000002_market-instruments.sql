-- Up Migration
-- Trigram search for instrument symbol/name lookups.
CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA public;

CREATE TYPE instrument_type AS ENUM ('equity', 'index', 'etf');
CREATE TYPE exchange_code AS ENUM ('NSE', 'BSE');

CREATE TABLE instruments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  exchange exchange_code NOT NULL,
  symbol varchar(40) NOT NULL,
  provider_symbol varchar(40) NOT NULL,
  name varchar(200),
  instrument_type instrument_type NOT NULL,
  sector varchar(100),
  industry varchar(100),
  description text,
  website varchar(255),
  logo_url varchar(500),
  currency char(3) NOT NULL DEFAULT 'INR',
  is_active boolean NOT NULL DEFAULT true,
  is_tradable boolean NOT NULL DEFAULT true,
  profile_synced_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT instruments_exchange_symbol_key UNIQUE (exchange, symbol),
  CONSTRAINT instruments_provider_symbol_key UNIQUE (provider_symbol),
  -- Indices are reference data only and can never be traded.
  CONSTRAINT instruments_index_not_tradable CHECK (instrument_type <> 'index' OR is_tradable = false)
);

CREATE TRIGGER instruments_set_updated_at
BEFORE UPDATE ON instruments
FOR EACH ROW
EXECUTE FUNCTION set_updated_at();

CREATE INDEX instruments_active_type_idx ON instruments (is_active, instrument_type);
CREATE INDEX instruments_name_trgm_idx ON instruments USING gin (name gin_trgm_ops);
CREATE INDEX instruments_symbol_trgm_idx ON instruments USING gin (symbol gin_trgm_ops);
CREATE INDEX instruments_provider_symbol_idx ON instruments (provider_symbol);

-- Down Migration
DROP INDEX IF EXISTS instruments_provider_symbol_idx;
DROP INDEX IF EXISTS instruments_symbol_trgm_idx;
DROP INDEX IF EXISTS instruments_name_trgm_idx;
DROP INDEX IF EXISTS instruments_active_type_idx;
DROP TRIGGER IF EXISTS instruments_set_updated_at ON instruments;
DROP TABLE IF EXISTS instruments;
DROP TYPE IF EXISTS exchange_code;
DROP TYPE IF EXISTS instrument_type;
DROP EXTENSION IF EXISTS pg_trgm;
