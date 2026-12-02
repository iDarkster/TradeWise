-- Up Migration
-- Versioned charge schedules for simulated EQUITY_DELIVERY trades.
--
-- A schedule is a named, numbered set of rules. Exactly one schedule per
-- segment may be active at a time. Drafts are editable; once a draft is
-- activated its rules are frozen at the database level, and retiring it
-- freezes the schedule row too. That is what makes an old trade's charge
-- breakdown reproducible: the schedule it referenced never changes.

CREATE TYPE charge_schedule_status AS ENUM ('draft', 'active', 'retired');
CREATE TYPE charge_side AS ENUM ('BUY', 'SELL', 'BOTH');
CREATE TYPE charge_calc_type AS ENUM ('PERCENT', 'FLAT', 'GST');
CREATE TYPE charge_rounding AS ENUM ('PAISE', 'RUPEE');

CREATE TABLE charge_schedules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  segment varchar(30) NOT NULL DEFAULT 'EQUITY_DELIVERY'
    CHECK (segment IN ('EQUITY_DELIVERY')),
  version int NOT NULL CHECK (version >= 1),
  name varchar(100) NOT NULL
    CHECK (char_length(btrim(name)) BETWEEN 1 AND 100),
  notes varchar(500),
  status charge_schedule_status NOT NULL DEFAULT 'draft',
  effective_from timestamptz,
  effective_to timestamptz,
  created_by uuid REFERENCES public."User"(id) ON DELETE SET NULL,
  activated_by uuid REFERENCES public."User"(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT charge_schedules_segment_version_key UNIQUE (segment, version),

  -- A draft is "not live yet", so it cannot carry an effective date.
  CONSTRAINT charge_schedules_draft_not_effective
    CHECK (status <> 'draft' OR effective_from IS NULL),
  -- Active and retired schedules must record when they took effect.
  CONSTRAINT charge_schedules_live_has_effective_from
    CHECK (status = 'draft' OR effective_from IS NOT NULL),
  CONSTRAINT charge_schedules_retired_has_effective_to
    CHECK (status <> 'retired' OR effective_to IS NOT NULL),
  CONSTRAINT charge_schedules_effective_window
    CHECK (
      effective_to IS NULL
      OR (effective_from IS NOT NULL AND effective_to > effective_from)
    )
);

CREATE TRIGGER charge_schedules_set_updated_at
BEFORE UPDATE ON charge_schedules
FOR EACH ROW
EXECUTE FUNCTION set_updated_at();

-- At most one active schedule per segment. This is the last line of defence
-- behind the activation transaction.
CREATE UNIQUE INDEX charge_schedules_one_active_idx
  ON charge_schedules (segment)
  WHERE status = 'active';

CREATE INDEX charge_schedules_status_version_idx
  ON charge_schedules (status, version DESC);

CREATE TABLE charge_rules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  schedule_id uuid NOT NULL REFERENCES charge_schedules (id) ON DELETE CASCADE,
  component_code varchar(30) NOT NULL
    CHECK (component_code IN (
      'BROKERAGE', 'STT', 'EXCHANGE_TXN', 'SEBI_FEE', 'STAMP_DUTY', 'DP_CHARGES', 'GST'
    )),
  label varchar(80) NOT NULL CHECK (char_length(btrim(label)) BETWEEN 1 AND 80),
  side charge_side NOT NULL,
  calc_type charge_calc_type NOT NULL,
  -- A PERCENT/GST rate is a percentage: 0.10000000 means 0.1%.
  rate numeric(12,8),
  flat_amount numeric(18,4),
  min_amount numeric(18,4),
  max_amount numeric(18,4),
  rounding charge_rounding NOT NULL DEFAULT 'PAISE',
  is_gst_base boolean NOT NULL DEFAULT false,
  display_order smallint NOT NULL CHECK (display_order >= 1),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT charge_rules_component_side_key UNIQUE (schedule_id, component_code, side),

  -- Exactly one shape of amount per calculation type.
  CONSTRAINT charge_rules_rate_for_percent
    CHECK (
      (calc_type IN ('PERCENT', 'GST') AND rate IS NOT NULL AND rate >= 0 AND rate <= 100)
      OR (calc_type = 'FLAT' AND flat_amount IS NOT NULL AND flat_amount >= 0)
    ),
  CONSTRAINT charge_rules_flat_amount_only_for_flat
    CHECK (calc_type = 'FLAT' OR flat_amount IS NULL),
  CONSTRAINT charge_rules_rate_for_flat_is_null
    CHECK (calc_type <> 'FLAT' OR rate IS NULL),
  CONSTRAINT charge_rules_bounds_non_negative
    CHECK (
      (min_amount IS NULL OR min_amount >= 0)
      AND (max_amount IS NULL OR max_amount >= 0)
    ),
  -- A minimum/maximum clamp only makes sense on a percentage.
  CONSTRAINT charge_rules_bounds_only_for_percent
    CHECK (calc_type = 'PERCENT' OR (min_amount IS NULL AND max_amount IS NULL)),
  CONSTRAINT charge_rules_bounds_ordered
    CHECK (min_amount IS NULL OR max_amount IS NULL OR min_amount <= max_amount),
  -- GST is a single BOTH-side charge computed on other components.
  CONSTRAINT charge_rules_gst_shape
    CHECK (
      component_code <> 'GST'
      OR (calc_type = 'GST' AND side = 'BOTH' AND is_gst_base = false)
    ),
  CONSTRAINT charge_rules_gst_code
    CHECK ((component_code = 'GST') = (calc_type = 'GST'))
);

CREATE TRIGGER charge_rules_set_updated_at
BEFORE UPDATE ON charge_rules
FOR EACH ROW
EXECUTE FUNCTION set_updated_at();

-- One GST rule per schedule, and one rule per display position.
CREATE UNIQUE INDEX charge_rules_one_gst_idx
  ON charge_rules (schedule_id)
  WHERE component_code = 'GST';

CREATE UNIQUE INDEX charge_rules_display_order_idx
  ON charge_rules (schedule_id, display_order);

CREATE INDEX charge_rules_schedule_idx ON charge_rules (schedule_id);

-- ---------------------------------------------------------------------------
-- Immutability
-- ---------------------------------------------------------------------------

-- Rules may change only while their schedule is a draft. The cascade delete
-- that runs when a draft schedule itself is deleted is allowed: by then the
-- parent row is gone and the lookup below finds nothing.
CREATE OR REPLACE FUNCTION charge_rules_only_in_draft()
RETURNS trigger AS $$
DECLARE
  target_schedule uuid;
  parent_status charge_schedule_status;
BEGIN
  target_schedule := COALESCE(NEW.schedule_id, OLD.schedule_id);

  IF TG_OP = 'UPDATE' AND NEW.schedule_id <> OLD.schedule_id THEN
    RAISE EXCEPTION 'charge_rules.schedule_id cannot be changed'
      USING ERRCODE = 'restrict_violation';
  END IF;

  SELECT status INTO parent_status FROM charge_schedules WHERE id = target_schedule;

  IF FOUND AND parent_status <> 'draft' THEN
    RAISE EXCEPTION 'charge rules are immutable once the schedule is %', parent_status
      USING ERRCODE = 'restrict_violation';
  END IF;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Resolves `charge_schedules` and `charge_schedule_status` by unqualified name,
-- so pin the search_path instead of relying on the caller's session.
ALTER FUNCTION charge_rules_only_in_draft() SET search_path = trading, public;

CREATE TRIGGER charge_rules_only_in_draft
BEFORE INSERT OR UPDATE OR DELETE ON charge_rules
FOR EACH ROW
EXECUTE FUNCTION charge_rules_only_in_draft();

-- Schedule rows move draft -> active -> retired and never backwards. Name,
-- notes and version are frozen once the schedule is live; only drafts can be
-- deleted.
CREATE OR REPLACE FUNCTION charge_schedules_enforce_lifecycle()
RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.status <> 'draft' THEN
      RAISE EXCEPTION 'only draft charge schedules can be deleted'
        USING ERRCODE = 'restrict_violation';
    END IF;
    RETURN OLD;
  END IF;

  IF NEW.id <> OLD.id
     OR NEW.segment <> OLD.segment
     OR NEW.version <> OLD.version
     OR NEW.created_by IS DISTINCT FROM OLD.created_by THEN
    RAISE EXCEPTION 'charge schedule identity (segment, version, created_by) is immutable'
      USING ERRCODE = 'restrict_violation';
  END IF;

  IF OLD.status = 'draft' THEN
    IF NEW.status NOT IN ('draft', 'active') THEN
      RAISE EXCEPTION 'a draft charge schedule can only become active'
        USING ERRCODE = 'restrict_violation';
    END IF;
    IF NEW.status = 'draft' AND NEW.activated_by IS NOT NULL THEN
      RAISE EXCEPTION 'a draft charge schedule cannot record an activator'
        USING ERRCODE = 'restrict_violation';
    END IF;
    RETURN NEW;
  END IF;

  IF OLD.status = 'active' THEN
    IF NEW.status <> 'retired' THEN
      RAISE EXCEPTION 'an active charge schedule can only be retired'
        USING ERRCODE = 'restrict_violation';
    END IF;
    IF NEW.name <> OLD.name
       OR NEW.notes IS DISTINCT FROM OLD.notes
       OR NEW.effective_from IS DISTINCT FROM OLD.effective_from
       OR NEW.activated_by IS DISTINCT FROM OLD.activated_by THEN
      RAISE EXCEPTION 'an active charge schedule is immutable except for its retirement'
        USING ERRCODE = 'restrict_violation';
    END IF;
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'a retired charge schedule is immutable'
    USING ERRCODE = 'restrict_violation';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER charge_schedules_enforce_lifecycle
BEFORE UPDATE OR DELETE ON charge_schedules
FOR EACH ROW
EXECUTE FUNCTION charge_schedules_enforce_lifecycle();

-- Down Migration
DROP TRIGGER IF EXISTS charge_schedules_enforce_lifecycle ON charge_schedules;
DROP TRIGGER IF EXISTS charge_rules_only_in_draft ON charge_rules;
DROP FUNCTION IF EXISTS charge_schedules_enforce_lifecycle();
DROP FUNCTION IF EXISTS charge_rules_only_in_draft();
DROP TABLE IF EXISTS charge_rules;
DROP TABLE IF EXISTS charge_schedules;
DROP TYPE IF EXISTS charge_rounding;
DROP TYPE IF EXISTS charge_calc_type;
DROP TYPE IF EXISTS charge_side;
DROP TYPE IF EXISTS charge_schedule_status;
