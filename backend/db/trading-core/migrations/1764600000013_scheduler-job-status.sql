-- Up Migration
-- ONE ROW PER BACKGROUND JOB, upserted by runScheduledJob. This is a status
-- table, not a run log: it keeps the latest run and lifetime counters only.

CREATE TABLE scheduler_job_status (
  job_name varchar(60) PRIMARY KEY,
  expected_interval_seconds int NOT NULL,
  last_started_at timestamptz,
  last_finished_at timestamptz,
  last_success_at timestamptz,
  last_status varchar(10) CHECK (last_status IN ('running', 'success', 'failed')),
  last_duration_ms int,
  last_details jsonb NOT NULL DEFAULT '{}'::jsonb,
  last_error varchar(300),
  run_count bigint NOT NULL DEFAULT 0,
  failure_count bigint NOT NULL DEFAULT 0,
  consecutive_failures int NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TRIGGER scheduler_job_status_set_updated_at
BEFORE UPDATE ON scheduler_job_status
FOR EACH ROW
EXECUTE FUNCTION set_updated_at();

-- Down Migration
DROP TABLE IF EXISTS scheduler_job_status;
