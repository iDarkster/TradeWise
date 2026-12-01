-- Up Migration
-- Latest provider quote per instrument (1:1). Reference data only; never mixed
-- with simulated trading records.
CREATE TABLE market_quotes (
  instrument_id uuid PRIMARY KEY REFERENCES instruments (id) ON DELETE CASCADE,
  price numeric(18,4) NOT NULL,
  previous_close numeric(18,4),
  open numeric(18,4),
  high numeric(18,4),
  low numeric(18,4),
  change numeric(18,4),
  change_percent numeric(10,4),
  volume bigint,
  market_state varchar(12) NOT NULL DEFAULT 'unknown',
  provider_time timestamptz NOT NULL,
  fetched_at timestamptz NOT NULL,
  source varchar(20) NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT market_quotes_price_positive CHECK (price > 0),
  CONSTRAINT market_quotes_market_state_check CHECK (
    market_state IN ('open', 'closed', 'pre', 'post', 'unknown')
  )
);

CREATE TRIGGER market_quotes_set_updated_at
BEFORE UPDATE ON market_quotes
FOR EACH ROW
EXECUTE FUNCTION set_updated_at();

CREATE INDEX market_quotes_change_percent_idx ON market_quotes (change_percent DESC);
CREATE INDEX market_quotes_volume_idx ON market_quotes (volume DESC);

-- Down Migration
DROP INDEX IF EXISTS market_quotes_volume_idx;
DROP INDEX IF EXISTS market_quotes_change_percent_idx;
DROP TRIGGER IF EXISTS market_quotes_set_updated_at ON market_quotes;
DROP TABLE IF EXISTS market_quotes;
