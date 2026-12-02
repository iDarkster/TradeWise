-- Up Migration
-- Index instruments have no company profile, so their display names were left
-- null by the seed. Backfill only the three known indices and only when the
-- name is still missing (idempotent).
UPDATE instruments
   SET name = CASE symbol
                WHEN 'NIFTY50' THEN 'NIFTY 50'
                WHEN 'BANKNIFTY' THEN 'BANK NIFTY'
                WHEN 'SENSEX' THEN 'SENSEX'
              END
 WHERE instrument_type = 'index'
   AND name IS NULL
   AND symbol IN ('NIFTY50', 'BANKNIFTY', 'SENSEX');

-- Down Migration
UPDATE instruments
   SET name = NULL
 WHERE instrument_type = 'index'
   AND name IN ('NIFTY 50', 'BANK NIFTY', 'SENSEX');
