-- Up Migration
-- Key/value platform configuration (starting virtual balance, future feature
-- flags) and the append-only admin audit trail reused by later admin features.

CREATE TABLE platform_settings (
  key varchar(80) PRIMARY KEY,
  value jsonb NOT NULL,
  updated_by uuid REFERENCES public."User"(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TRIGGER platform_settings_set_updated_at
BEFORE UPDATE ON platform_settings
FOR EACH ROW
EXECUTE FUNCTION set_updated_at();

CREATE INDEX platform_settings_updated_by_idx ON platform_settings (updated_by);

-- Idempotent seed: re-running the migration never overwrites an admin's value.
INSERT INTO platform_settings (key, value)
VALUES ('initial_virtual_balance', '{"amount": "1000000.0000", "currency": "INR"}'::jsonb)
ON CONFLICT (key) DO NOTHING;

CREATE TABLE admin_audit_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id uuid REFERENCES public."User"(id) ON DELETE SET NULL,
  action varchar(60) NOT NULL,
  target_type varchar(40) NOT NULL,
  target_id uuid,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX admin_audit_log_actor_created_idx
  ON admin_audit_log (actor_id, created_at DESC);
CREATE INDEX admin_audit_log_target_idx
  ON admin_audit_log (target_type, target_id);

-- Append-only guard shared by the financial ledger and the audit trail.
-- Rows may be inserted but never updated or deleted (nor truncated).
CREATE OR REPLACE FUNCTION forbid_update_delete()
RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION '% is append-only: % is not allowed', TG_TABLE_NAME, TG_OP
    USING ERRCODE = 'restrict_violation';
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION forbid_truncate()
RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION '% is append-only: TRUNCATE is not allowed', TG_TABLE_NAME
    USING ERRCODE = 'restrict_violation';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER admin_audit_log_no_update_delete
BEFORE UPDATE OR DELETE ON admin_audit_log
FOR EACH ROW
EXECUTE FUNCTION forbid_update_delete();

CREATE TRIGGER admin_audit_log_no_truncate
BEFORE TRUNCATE ON admin_audit_log
FOR EACH STATEMENT
EXECUTE FUNCTION forbid_truncate();

-- Down Migration
DROP TRIGGER IF EXISTS admin_audit_log_no_truncate ON admin_audit_log;
DROP TRIGGER IF EXISTS admin_audit_log_no_update_delete ON admin_audit_log;
DROP TABLE IF EXISTS admin_audit_log;
DROP TABLE IF EXISTS platform_settings;
DROP FUNCTION IF EXISTS forbid_truncate();
DROP FUNCTION IF EXISTS forbid_update_delete();
