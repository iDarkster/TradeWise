-- Up Migration
-- Gives every pre-existing account (including the seeded admin) the same wallet
-- and INITIAL_CREDIT entry a new registration would get. Idempotent: wallets are
-- matched by user_id and the ledger entry by its `initial-credit:<userId>` key,
-- so running the migration again changes nothing. `npm run wallet:backfill`
-- performs the same work through wallet.service for environments that need it.

INSERT INTO wallets (user_id, currency, available_balance)
SELECT
  u.id,
  COALESCE(s.value ->> 'currency', 'INR'),
  COALESCE(s.value ->> 'amount', '1000000.0000')::NUMERIC(18,4)
FROM public."User" u
LEFT JOIN wallets w ON w.user_id = u.id
LEFT JOIN platform_settings s ON s.key = 'initial_virtual_balance'
WHERE w.id IS NULL
ON CONFLICT (user_id) DO NOTHING;

-- Only brand-new, still-empty wallets are credited here; any wallet that already
-- has history is left untouched so a partial/manual state is never doubled.
INSERT INTO wallet_transactions (
  wallet_id,
  entry_type,
  available_delta,
  reserved_delta,
  available_after,
  reserved_after,
  description,
  reference_type,
  idempotency_key
)
SELECT
  w.id,
  'INITIAL_CREDIT',
  w.available_balance,
  0,
  w.available_balance,
  0,
  'Initial virtual balance',
  'system',
  'initial-credit:' || w.user_id
FROM wallets w
WHERE NOT EXISTS (
    SELECT 1 FROM wallet_transactions t WHERE t.wallet_id = w.id
  )
ON CONFLICT DO NOTHING;

-- Down Migration
-- Deliberately a no-op: the following down migration drops the wallet tables and
-- the ledger is append-only, so backfilled rows cannot be removed individually.
SELECT 1;
