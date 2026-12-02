-- Up Migration
-- Virtual wallet per user plus the permanent, append-only ledger that explains
-- every balance change. Balances are derived from the ledger, never set by an
-- API, and the CHECK constraints make a negative balance impossible even if a
-- caller bypasses wallet.service.

-- Later modules (Module 4+) add values such as DIVIDEND or FEE with their own
-- migration; PostgreSQL cannot remove enum values, so keep this list stable.
CREATE TYPE wallet_entry_type AS ENUM (
  'INITIAL_CREDIT',
  'ADMIN_CREDIT',
  'ADMIN_DEBIT',
  'ORDER_RESERVE',
  'ORDER_RELEASE',
  'BUY_SETTLEMENT',
  'SELL_SETTLEMENT'
);

CREATE TABLE wallets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL UNIQUE REFERENCES public."User"(id) ON DELETE RESTRICT,
  currency char(3) NOT NULL DEFAULT 'INR',
  available_balance NUMERIC(18,4) NOT NULL DEFAULT 0 CHECK (available_balance >= 0),
  reserved_balance NUMERIC(18,4) NOT NULL DEFAULT 0 CHECK (reserved_balance >= 0),
  total_balance NUMERIC(18,4) GENERATED ALWAYS AS (available_balance + reserved_balance) STORED,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TRIGGER wallets_set_updated_at
BEFORE UPDATE ON wallets
FOR EACH ROW
EXECUTE FUNCTION set_updated_at();

CREATE INDEX wallets_user_id_idx ON wallets (user_id);

CREATE TABLE wallet_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  wallet_id uuid NOT NULL REFERENCES wallets (id) ON DELETE RESTRICT,
  entry_type wallet_entry_type NOT NULL,
  available_delta NUMERIC(18,4) NOT NULL,
  reserved_delta NUMERIC(18,4) NOT NULL,
  available_after NUMERIC(18,4) NOT NULL CHECK (available_after >= 0),
  reserved_after NUMERIC(18,4) NOT NULL CHECK (reserved_after >= 0),
  description varchar(300) NOT NULL,
  reference_type varchar(40),
  reference_id uuid,
  idempotency_key varchar(100),
  created_by uuid REFERENCES public."User"(id) ON DELETE SET NULL,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT wallet_transactions_must_move_something
    CHECK (available_delta <> 0 OR reserved_delta <> 0)
);

-- One ledger entry per wallet + idempotency key (keys are optional).
CREATE UNIQUE INDEX wallet_transactions_idempotency_key_idx
  ON wallet_transactions (wallet_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

-- Stable paging order: newest first, id breaks timestamp ties.
CREATE INDEX wallet_transactions_wallet_created_idx
  ON wallet_transactions (wallet_id, created_at DESC, id DESC);
CREATE INDEX wallet_transactions_reference_idx
  ON wallet_transactions (reference_type, reference_id);
CREATE INDEX wallet_transactions_entry_type_idx
  ON wallet_transactions (entry_type);

CREATE TRIGGER wallet_transactions_no_update_delete
BEFORE UPDATE OR DELETE ON wallet_transactions
FOR EACH ROW
EXECUTE FUNCTION forbid_update_delete();

CREATE TRIGGER wallet_transactions_no_truncate
BEFORE TRUNCATE ON wallet_transactions
FOR EACH STATEMENT
EXECUTE FUNCTION forbid_truncate();

-- Down Migration
DROP TRIGGER IF EXISTS wallet_transactions_no_truncate ON wallet_transactions;
DROP TRIGGER IF EXISTS wallet_transactions_no_update_delete ON wallet_transactions;
DROP TABLE IF EXISTS wallet_transactions;
DROP TABLE IF EXISTS wallets;
DROP TYPE IF EXISTS wallet_entry_type;
