-- Up Migration
-- Permanent daily candles used later for portfolio valuation history.
CREATE TABLE price_history (
  instrument_id uuid NOT NULL REFERENCES instruments (id) ON DELETE CASCADE,
  trade_date date NOT NULL,
  open numeric(18,4),
  high numeric(18,4),
  low numeric(18,4),
  close numeric(18,4) NOT NULL,
  volume bigint,
  source varchar(20) NOT NULL,
  PRIMARY KEY (instrument_id, trade_date)
);

CREATE INDEX price_history_trade_date_idx ON price_history (trade_date DESC);

-- Down Migration
DROP INDEX IF EXISTS price_history_trade_date_idx;
DROP TABLE IF EXISTS price_history;
