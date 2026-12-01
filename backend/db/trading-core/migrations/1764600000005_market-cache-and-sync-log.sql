-- Up Migration
-- Cached chart payloads (per instrument and range) and market sync run log.
CREATE TABLE market_chart_cache (
  instrument_id uuid NOT NULL REFERENCES instruments (id) ON DELETE CASCADE,
  range varchar(5) NOT NULL,
  interval varchar(5) NOT NULL,
  payload jsonb NOT NULL,
  fetched_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL,
  PRIMARY KEY (instrument_id, range)
);

CREATE INDEX market_chart_cache_expires_at_idx ON market_chart_cache (expires_at);

CREATE TABLE market_sync_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  job varchar(30) NOT NULL,
  started_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  status varchar(10) NOT NULL DEFAULT 'running',
  details jsonb,
  error text,
  CONSTRAINT market_sync_log_status_check CHECK (
    status IN ('running', 'success', 'partial', 'failed')
  )
);

CREATE INDEX market_sync_log_job_started_idx ON market_sync_log (job, started_at DESC);

-- Down Migration
DROP INDEX IF EXISTS market_sync_log_job_started_idx;
DROP TABLE IF EXISTS market_sync_log;
DROP INDEX IF EXISTS market_chart_cache_expires_at_idx;
DROP TABLE IF EXISTS market_chart_cache;
