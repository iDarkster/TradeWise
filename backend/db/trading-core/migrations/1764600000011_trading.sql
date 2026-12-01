-- Up Migration
-- Trading engine: orders, trades, holdings, positions and the permanent
-- portfolio ledger, plus the transactional outbox.
--
-- The separation is deliberate:
--   orders              what the user asked for (mutable only between PENDING
--                       and one terminal status)
--   trades              what actually executed (append-only, carries the charge
--                       schedule + full breakdown snapshot)
--   holdings            the CURRENT share balance and cost basis per
--                       user+instrument (one row, never deleted)
--   holding_transactions the permanent portfolio ledger behind holdings
--   positions           buy-to-sell lifecycle records (P&L per round trip)
--   wallet_transactions the permanent cash ledger (Module 3)
--
-- Every mutation happens in ONE database transaction so cash, shares, ledgers,
-- the order and the outbox event can never disagree.

-- Ledger rows written inside ONE transaction all shared now()'s transaction
-- timestamp, so (created_at, id) was not a reliable chain order (ids are random
-- UUIDs). A clock timestamp advances per statement, which makes the ledger
-- chain — and the reconciliation that walks it — deterministic.
ALTER TABLE wallet_transactions ALTER COLUMN created_at SET DEFAULT clock_timestamp();

CREATE TYPE order_side AS ENUM ('BUY', 'SELL');
CREATE TYPE order_type AS ENUM ('MARKET', 'LIMIT');
CREATE TYPE order_status AS ENUM ('PENDING', 'EXECUTED', 'CANCELLED', 'REJECTED');
CREATE TYPE reservation_state AS ENUM ('NONE', 'HELD', 'CONSUMED', 'RELEASED');
CREATE TYPE position_status AS ENUM ('OPEN', 'CLOSED');
CREATE TYPE holding_entry_type AS ENUM ('SELL_RESERVE', 'SELL_RELEASE', 'BUY_FILL', 'SELL_FILL');

-- ---------------------------------------------------------------------------
-- positions: one row per buy-to-sell round trip.
-- ---------------------------------------------------------------------------
CREATE TABLE positions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public."User"(id) ON DELETE RESTRICT,
  instrument_id uuid NOT NULL REFERENCES instruments (id) ON DELETE RESTRICT,
  status position_status NOT NULL DEFAULT 'OPEN',
  opened_at timestamptz NOT NULL,
  closed_at timestamptz,
  bought_quantity int NOT NULL DEFAULT 0 CHECK (bought_quantity >= 0),
  sold_quantity int NOT NULL DEFAULT 0 CHECK (sold_quantity >= 0),
  buy_value NUMERIC(18,4) NOT NULL DEFAULT 0 CHECK (buy_value >= 0),
  sell_value NUMERIC(18,4) NOT NULL DEFAULT 0 CHECK (sell_value >= 0),
  buy_charges NUMERIC(18,4) NOT NULL DEFAULT 0 CHECK (buy_charges >= 0),
  sell_charges NUMERIC(18,4) NOT NULL DEFAULT 0 CHECK (sell_charges >= 0),
  gross_realized_pnl NUMERIC(18,4) NOT NULL DEFAULT 0,
  -- NET of every charge: accumulated on each sell.
  realized_pnl NUMERIC(18,4) NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT positions_sold_within_bought CHECK (sold_quantity <= bought_quantity),
  CONSTRAINT positions_closed_has_closed_at
    CHECK ((status = 'CLOSED') = (closed_at IS NOT NULL)),
  CONSTRAINT positions_closed_after_opened
    CHECK (closed_at IS NULL OR closed_at >= opened_at)
);

CREATE TRIGGER positions_set_updated_at
BEFORE UPDATE ON positions
FOR EACH ROW
EXECUTE FUNCTION set_updated_at();

-- One open position per user+instrument at a time; closed history is unlimited.
CREATE UNIQUE INDEX positions_one_open_idx
  ON positions (user_id, instrument_id)
  WHERE status = 'OPEN';

CREATE INDEX positions_user_status_opened_idx
  ON positions (user_id, status, opened_at DESC, id DESC);
CREATE INDEX positions_instrument_idx ON positions (instrument_id);

-- ---------------------------------------------------------------------------
-- holdings: the current balance row per user+instrument.
-- ---------------------------------------------------------------------------
CREATE TABLE holdings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public."User"(id) ON DELETE RESTRICT,
  instrument_id uuid NOT NULL REFERENCES instruments (id) ON DELETE RESTRICT,
  quantity int NOT NULL DEFAULT 0 CHECK (quantity >= 0),
  reserved_quantity int NOT NULL DEFAULT 0 CHECK (reserved_quantity >= 0),
  -- Cost basis of the shares currently held, EXCLUDING charges.
  invested_amount NUMERIC(18,4) NOT NULL DEFAULT 0 CHECK (invested_amount >= 0),
  -- Buy-side charges attributable to the shares currently held.
  buy_charges_basis NUMERIC(18,4) NOT NULL DEFAULT 0 CHECK (buy_charges_basis >= 0),
  current_position_id uuid REFERENCES positions (id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT holdings_user_instrument_key UNIQUE (user_id, instrument_id),
  CONSTRAINT holdings_reserved_within_quantity CHECK (reserved_quantity <= quantity),
  -- An empty holding carries no cost basis and no reservation.
  CONSTRAINT holdings_empty_is_zero
    CHECK (
      quantity > 0
      OR (invested_amount = 0 AND buy_charges_basis = 0 AND reserved_quantity = 0)
    )
);

CREATE TRIGGER holdings_set_updated_at
BEFORE UPDATE ON holdings
FOR EACH ROW
EXECUTE FUNCTION set_updated_at();

CREATE INDEX holdings_user_idx ON holdings (user_id);
CREATE INDEX holdings_instrument_idx ON holdings (instrument_id);
CREATE INDEX holdings_position_idx ON holdings (current_position_id);

-- ---------------------------------------------------------------------------
-- holding_transactions: the permanent portfolio ledger.
-- ---------------------------------------------------------------------------
CREATE TABLE holding_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  holding_id uuid NOT NULL REFERENCES holdings (id) ON DELETE RESTRICT,
  user_id uuid NOT NULL REFERENCES public."User"(id) ON DELETE RESTRICT,
  instrument_id uuid NOT NULL REFERENCES instruments (id) ON DELETE RESTRICT,
  entry_type holding_entry_type NOT NULL,
  quantity_delta int NOT NULL DEFAULT 0,
  reserved_quantity_delta int NOT NULL DEFAULT 0,
  invested_delta NUMERIC(18,4) NOT NULL DEFAULT 0,
  buy_charges_delta NUMERIC(18,4) NOT NULL DEFAULT 0,
  quantity_after int NOT NULL CHECK (quantity_after >= 0),
  reserved_quantity_after int NOT NULL CHECK (reserved_quantity_after >= 0),
  invested_after NUMERIC(18,4) NOT NULL CHECK (invested_after >= 0),
  buy_charges_after NUMERIC(18,4) NOT NULL CHECK (buy_charges_after >= 0),
  reference_type varchar(40) NOT NULL CHECK (reference_type IN ('order', 'trade')),
  reference_id uuid NOT NULL,
  description varchar(300) NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),

  CONSTRAINT holding_transactions_must_move_something
    CHECK (
      quantity_delta <> 0
      OR reserved_quantity_delta <> 0
      OR invested_delta <> 0
      OR buy_charges_delta <> 0
    ),
  -- An order can never write the same ledger event twice (e.g. two
  -- SELL_RESERVE rows for one order).
  CONSTRAINT holding_transactions_reference_entry_key
    UNIQUE (reference_type, reference_id, entry_type)
);

CREATE INDEX holding_transactions_holding_created_idx
  ON holding_transactions (holding_id, created_at, id);
CREATE INDEX holding_transactions_reference_idx
  ON holding_transactions (reference_type, reference_id);
CREATE INDEX holding_transactions_user_idx ON holding_transactions (user_id);

CREATE TRIGGER holding_transactions_no_update_delete
BEFORE UPDATE OR DELETE ON holding_transactions
FOR EACH ROW
EXECUTE FUNCTION forbid_update_delete();

CREATE TRIGGER holding_transactions_no_truncate
BEFORE TRUNCATE ON holding_transactions
FOR EACH STATEMENT
EXECUTE FUNCTION forbid_truncate();

-- ---------------------------------------------------------------------------
-- orders
-- ---------------------------------------------------------------------------
CREATE TABLE orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public."User"(id) ON DELETE RESTRICT,
  instrument_id uuid NOT NULL REFERENCES instruments (id) ON DELETE RESTRICT,
  side order_side NOT NULL,
  order_type order_type NOT NULL,
  quantity int NOT NULL CHECK (quantity > 0 AND quantity <= 1000000),
  limit_price NUMERIC(18,4),
  status order_status NOT NULL DEFAULT 'PENDING',
  status_reason varchar(40),
  -- Funds reserved for a BUY at placement; immutable after insert.
  reserved_amount NUMERIC(18,4) NOT NULL DEFAULT 0 CHECK (reserved_amount >= 0),
  -- Shares reserved for a SELL; immutable after insert.
  reserved_quantity int NOT NULL DEFAULT 0 CHECK (reserved_quantity >= 0),
  reservation_state reservation_state NOT NULL DEFAULT 'NONE',
  client_order_id varchar(100) NOT NULL
    CHECK (char_length(btrim(client_order_id)) BETWEEN 8 AND 100),
  placed_at timestamptz NOT NULL DEFAULT now(),
  valid_until timestamptz NOT NULL,
  executed_at timestamptz,
  cancelled_at timestamptz,
  rejected_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT orders_user_client_order_key UNIQUE (user_id, client_order_id),

  CONSTRAINT orders_limit_shape
    CHECK (
      (order_type = 'LIMIT' AND limit_price IS NOT NULL AND limit_price > 0)
      OR (order_type = 'MARKET' AND limit_price IS NULL)
    ),
  CONSTRAINT orders_valid_until_after_placed CHECK (valid_until > placed_at),

  -- Exactly the timestamp that belongs to the status is set.
  CONSTRAINT orders_status_timestamps
    CHECK (
      (status = 'PENDING'
        AND executed_at IS NULL AND cancelled_at IS NULL AND rejected_at IS NULL)
      OR (status = 'EXECUTED'
        AND executed_at IS NOT NULL AND cancelled_at IS NULL AND rejected_at IS NULL)
      OR (status = 'CANCELLED'
        AND cancelled_at IS NOT NULL AND executed_at IS NULL AND rejected_at IS NULL)
      OR (status = 'REJECTED'
        AND rejected_at IS NOT NULL AND executed_at IS NULL AND cancelled_at IS NULL)
    ),

  -- A BUY never reserves shares; a SELL never reserves cash.
  CONSTRAINT orders_side_reservations
    CHECK (
      (side = 'BUY' AND reserved_quantity = 0)
      OR (side = 'SELL' AND reserved_amount = 0)
    ),

  -- The reservation lifecycle is implied by the order status.
  CONSTRAINT orders_reservation_for_status
    CHECK (
      (status = 'PENDING' AND reservation_state = 'HELD')
      OR (status = 'EXECUTED' AND reservation_state = 'CONSUMED')
      OR (status = 'CANCELLED' AND reservation_state = 'RELEASED')
      OR (status = 'REJECTED' AND reservation_state IN ('NONE', 'RELEASED'))
    ),

  -- A reason exists only for a terminal non-executed order.
  CONSTRAINT orders_reason_shape
    CHECK (
      (status IN ('PENDING', 'EXECUTED') AND status_reason IS NULL)
      OR (status IN ('CANCELLED', 'REJECTED') AND status_reason IS NOT NULL)
    )
);

CREATE TRIGGER orders_set_updated_at
BEFORE UPDATE ON orders
FOR EACH ROW
EXECUTE FUNCTION set_updated_at();

CREATE INDEX orders_user_placed_idx ON orders (user_id, placed_at DESC, id DESC);
CREATE INDEX orders_status_instrument_idx
  ON orders (status, instrument_id)
  WHERE status = 'PENDING';
CREATE INDEX orders_instrument_idx ON orders (instrument_id);
-- Expiry scans only pending orders.
CREATE INDEX orders_valid_until_idx
  ON orders (valid_until)
  WHERE status = 'PENDING';
-- Reconciliation and admin filters look at live reservations.
CREATE INDEX orders_reservation_idx
  ON orders (user_id, side, reservation_state)
  WHERE reservation_state = 'HELD';

-- Only PENDING -> EXECUTED|CANCELLED|REJECTED is legal. A terminal order is
-- frozen, and the columns that define what the user asked for can never change.
-- DELETE is forbidden (orders are history).
CREATE OR REPLACE FUNCTION orders_enforce_state_machine()
RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'orders are never deleted'
      USING ERRCODE = 'restrict_violation';
  END IF;

  IF NEW.user_id <> OLD.user_id
     OR NEW.instrument_id <> OLD.instrument_id
     OR NEW.side <> OLD.side
     OR NEW.order_type <> OLD.order_type
     OR NEW.quantity <> OLD.quantity
     OR NEW.limit_price IS DISTINCT FROM OLD.limit_price
     OR NEW.reserved_amount <> OLD.reserved_amount
     OR NEW.reserved_quantity <> OLD.reserved_quantity
     OR NEW.client_order_id <> OLD.client_order_id
     OR NEW.placed_at <> OLD.placed_at
     OR NEW.valid_until <> OLD.valid_until THEN
    RAISE EXCEPTION 'order terms are immutable'
      USING ERRCODE = 'restrict_violation';
  END IF;

  IF OLD.status <> 'PENDING' THEN
    -- Terminal orders are frozen. Compare every business column (updated_at is
    -- allowed to move because of the set_updated_at trigger).
    IF NEW.status IS DISTINCT FROM OLD.status
       OR NEW.status_reason IS DISTINCT FROM OLD.status_reason
       OR NEW.reservation_state IS DISTINCT FROM OLD.reservation_state
       OR NEW.executed_at IS DISTINCT FROM OLD.executed_at
       OR NEW.cancelled_at IS DISTINCT FROM OLD.cancelled_at
       OR NEW.rejected_at IS DISTINCT FROM OLD.rejected_at THEN
      RAISE EXCEPTION 'a terminal order is immutable'
        USING ERRCODE = 'restrict_violation';
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.status = 'PENDING' THEN
    IF NEW.status_reason IS NOT NULL
       OR NEW.executed_at IS NOT NULL
       OR NEW.cancelled_at IS NOT NULL
       OR NEW.rejected_at IS NOT NULL
       OR NEW.reservation_state <> 'HELD' THEN
      RAISE EXCEPTION 'a pending order cannot change its reservation or timestamps'
        USING ERRCODE = 'restrict_violation';
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.status NOT IN ('EXECUTED', 'CANCELLED', 'REJECTED') THEN
    RAISE EXCEPTION 'invalid order status transition: % -> %', OLD.status, NEW.status
      USING ERRCODE = 'restrict_violation';
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER orders_enforce_state_machine
BEFORE UPDATE OR DELETE ON orders
FOR EACH ROW
EXECUTE FUNCTION orders_enforce_state_machine();

-- Holdings rows are never deleted either.
CREATE OR REPLACE FUNCTION holdings_forbid_delete()
RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'holdings rows are never deleted'
    USING ERRCODE = 'restrict_violation';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER holdings_no_delete
BEFORE DELETE ON holdings
FOR EACH ROW
EXECUTE FUNCTION holdings_forbid_delete();

CREATE TRIGGER holdings_no_truncate
BEFORE TRUNCATE ON holdings
FOR EACH STATEMENT
EXECUTE FUNCTION forbid_truncate();

-- ---------------------------------------------------------------------------
-- trades: immutable execution records.
-- ---------------------------------------------------------------------------
CREATE TABLE trades (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  -- Fills are all-or-none today, so one order produces at most one trade.
  -- Relax this to a non-unique FK if partial fills are ever introduced.
  order_id uuid NOT NULL UNIQUE REFERENCES orders (id) ON DELETE RESTRICT,
  user_id uuid NOT NULL REFERENCES public."User"(id) ON DELETE RESTRICT,
  instrument_id uuid NOT NULL REFERENCES instruments (id) ON DELETE RESTRICT,
  position_id uuid NOT NULL REFERENCES positions (id) ON DELETE RESTRICT,
  side order_side NOT NULL,
  quantity int NOT NULL CHECK (quantity > 0),
  price NUMERIC(18,4) NOT NULL CHECK (price > 0),
  turnover NUMERIC(18,4) NOT NULL CHECK (turnover >= 0),
  charge_schedule_id uuid NOT NULL REFERENCES charge_schedules (id) ON DELETE RESTRICT,
  -- The FULL breakdown returned by computeCharges at execution time.
  charges jsonb NOT NULL,
  total_charges NUMERIC(18,4) NOT NULL CHECK (total_charges >= 0),
  net_amount NUMERIC(18,4) NOT NULL CHECK (net_amount > 0),
  price_as_of timestamptz,
  price_source varchar(20),
  executed_while_market_closed boolean NOT NULL,
  wallet_entry_id uuid NOT NULL REFERENCES wallet_transactions (id) ON DELETE RESTRICT,
  holding_entry_id uuid NOT NULL REFERENCES holding_transactions (id) ON DELETE RESTRICT,
  cost_basis NUMERIC(18,4),
  allocated_buy_charges NUMERIC(18,4),
  gross_pnl NUMERIC(18,4),
  net_pnl NUMERIC(18,4),
  executed_at timestamptz NOT NULL DEFAULT now(),

  -- BUY: net_amount is the net payable and there is no P&L.
  -- SELL: net_amount is the net proceeds and cost basis / P&L are mandatory.
  CONSTRAINT trades_pnl_shape
    CHECK (
      (side = 'BUY'
        AND cost_basis IS NULL
        AND allocated_buy_charges IS NULL
        AND gross_pnl IS NULL
        AND net_pnl IS NULL)
      OR (side = 'SELL'
        AND cost_basis IS NOT NULL
        AND allocated_buy_charges IS NOT NULL
        AND gross_pnl IS NOT NULL
        AND net_pnl IS NOT NULL)
    )
);

CREATE INDEX trades_user_executed_idx
  ON trades (user_id, executed_at DESC, id DESC);
CREATE INDEX trades_position_idx ON trades (position_id);
CREATE INDEX trades_instrument_idx ON trades (instrument_id);
CREATE INDEX trades_schedule_idx ON trades (charge_schedule_id);

CREATE TRIGGER trades_no_update_delete
BEFORE UPDATE OR DELETE ON trades
FOR EACH ROW
EXECUTE FUNCTION forbid_update_delete();

CREATE TRIGGER trades_no_truncate
BEFORE TRUNCATE ON trades
FOR EACH STATEMENT
EXECUTE FUNCTION forbid_truncate();

-- A CLOSED position is a historical record: only the OPEN -> CLOSED transition
-- may touch it, and closed rows can never be deleted.
CREATE OR REPLACE FUNCTION positions_freeze_when_closed()
RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.status <> 'OPEN' THEN
      RAISE EXCEPTION 'a closed position is immutable'
        USING ERRCODE = 'restrict_violation';
    END IF;
    RETURN OLD;
  END IF;

  IF OLD.status = 'CLOSED' THEN
    IF NEW.status IS DISTINCT FROM OLD.status
       OR NEW.closed_at IS DISTINCT FROM OLD.closed_at
       OR NEW.bought_quantity <> OLD.bought_quantity
       OR NEW.sold_quantity <> OLD.sold_quantity
       OR NEW.buy_value <> OLD.buy_value
       OR NEW.sell_value <> OLD.sell_value
       OR NEW.buy_charges <> OLD.buy_charges
       OR NEW.sell_charges <> OLD.sell_charges
       OR NEW.gross_realized_pnl <> OLD.gross_realized_pnl
       OR NEW.realized_pnl <> OLD.realized_pnl THEN
      RAISE EXCEPTION 'a closed position is immutable'
        USING ERRCODE = 'restrict_violation';
    END IF;
    RETURN NEW;
  END IF;

  IF OLD.user_id <> NEW.user_id
     OR OLD.instrument_id <> NEW.instrument_id
     OR OLD.opened_at <> NEW.opened_at THEN
    RAISE EXCEPTION 'position identity is immutable'
      USING ERRCODE = 'restrict_violation';
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER positions_freeze_when_closed
BEFORE UPDATE OR DELETE ON positions
FOR EACH ROW
EXECUTE FUNCTION positions_freeze_when_closed();

-- ---------------------------------------------------------------------------
-- outbox: written in the same transaction as the state change, drained by the
-- future notifications module.
-- ---------------------------------------------------------------------------
CREATE TABLE outbox_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES public."User"(id) ON DELETE RESTRICT,
  event_type varchar(40) NOT NULL
    CHECK (event_type IN ('ORDER_PLACED', 'ORDER_EXECUTED', 'ORDER_REJECTED', 'ORDER_CANCELLED')),
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  -- Same clock-timestamp reason as the ledgers: events of one transaction must
  -- keep their insertion order.
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  processed_at timestamptz
);

CREATE INDEX outbox_events_pending_idx
  ON outbox_events (created_at, id)
  WHERE processed_at IS NULL;
CREATE INDEX outbox_events_user_idx ON outbox_events (user_id);

-- ---------------------------------------------------------------------------
-- outbox retry/backoff columns. Extracted verbatim from the NEW project's
-- notifications migration (out of scope): the consumer belongs to the
-- notifications module, but its retry contract is part of this table.
-- ---------------------------------------------------------------------------
ALTER TABLE outbox_events
  ADD COLUMN attempts int NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  ADD COLUMN last_error varchar(300),
  ADD COLUMN next_attempt_at timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN failed_at timestamptz;

CREATE INDEX outbox_events_due_idx
  ON outbox_events (next_attempt_at, created_at)
  WHERE processed_at IS NULL AND failed_at IS NULL;

-- ---------------------------------------------------------------------------
-- Trading configuration (idempotent seed; never overwrites an admin's value).
-- ---------------------------------------------------------------------------
INSERT INTO platform_settings (key, value)
VALUES (
  'trading_config',
  '{
     "mode": "PRACTICE",
     "priceBandPercent": "20",
     "maxOrderValue": "10000000.0000",
     "pendingOrderExpiryDays": 7,
     "maxPendingOrdersPerUser": 50
   }'::jsonb
)
ON CONFLICT (key) DO NOTHING;

-- Down Migration
DROP TRIGGER IF EXISTS positions_freeze_when_closed ON positions;
DROP TRIGGER IF EXISTS holdings_no_truncate ON holdings;
DROP TRIGGER IF EXISTS holdings_no_delete ON holdings;
DROP TRIGGER IF EXISTS orders_enforce_state_machine ON orders;
DROP TRIGGER IF EXISTS trades_no_truncate ON trades;
DROP TRIGGER IF EXISTS trades_no_update_delete ON trades;
DROP TRIGGER IF EXISTS holding_transactions_no_truncate ON holding_transactions;
DROP TRIGGER IF EXISTS holding_transactions_no_update_delete ON holding_transactions;
DROP INDEX IF EXISTS outbox_events_due_idx;
DROP TABLE IF EXISTS outbox_events;
DROP TABLE IF EXISTS trades;
DROP TABLE IF EXISTS holding_transactions;
DROP TABLE IF EXISTS orders;
DROP TABLE IF EXISTS holdings;
DROP TABLE IF EXISTS positions;
DROP FUNCTION IF EXISTS positions_freeze_when_closed();
DROP FUNCTION IF EXISTS holdings_forbid_delete();
DROP FUNCTION IF EXISTS orders_enforce_state_machine();
ALTER TABLE wallet_transactions ALTER COLUMN created_at SET DEFAULT now();
DROP TYPE IF EXISTS holding_entry_type;
DROP TYPE IF EXISTS position_status;
DROP TYPE IF EXISTS reservation_state;
DROP TYPE IF EXISTS order_status;
DROP TYPE IF EXISTS order_type;
DROP TYPE IF EXISTS order_side;
