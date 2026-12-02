import { pool } from '../db/pool.js';

/**
 * Reconciliation queries. Window functions check the ledger as a chain without
 * materialising every wallet in JS.
 */

export async function countWallets(client = pool) {
  const { rows } = await client.query('SELECT COUNT(*)::int AS count FROM wallets');
  return rows[0].count;
}

export async function findWalletBalances(client = pool) {
  const { rows } = await client.query(
    'SELECT id, available_balance, reserved_balance FROM wallets ORDER BY id',
  );
  return rows;
}

/** Wallets whose stored balances disagree with the SUM of their ledger deltas. */
export async function findBalanceMismatches(client = pool) {
  const { rows } = await client.query(
    `SELECT w.id AS wallet_id,
            w.available_balance,
            w.reserved_balance,
            COALESCE(SUM(t.available_delta), 0) AS ledger_available,
            COALESCE(SUM(t.reserved_delta), 0) AS ledger_reserved
       FROM wallets w
       LEFT JOIN wallet_transactions t ON t.wallet_id = w.id
      GROUP BY w.id
     HAVING w.available_balance <> COALESCE(SUM(t.available_delta), 0)
         OR w.reserved_balance <> COALESCE(SUM(t.reserved_delta), 0)
      ORDER BY w.id`,
  );
  return rows;
}

/**
 * Entries where `*_after` does not equal the previous entry's `*_after` plus the
 * delta (the first entry of a wallet chains from 0). A missing row, a tampered
 * `*_after` or an out-of-order insert all break this.
 */
export async function findChainBreaks(client = pool) {
  const { rows } = await client.query(
    `WITH chain AS (
       SELECT id,
              wallet_id,
              available_delta,
              reserved_delta,
              available_after,
              reserved_after,
              COALESCE(LAG(available_after) OVER w, 0) AS previous_available_after,
              COALESCE(LAG(reserved_after) OVER w, 0) AS previous_reserved_after
         FROM wallet_transactions
       WINDOW w AS (PARTITION BY wallet_id ORDER BY created_at, id)
     )
     SELECT id, wallet_id, available_delta, reserved_delta,
            available_after, reserved_after,
            previous_available_after, previous_reserved_after
       FROM chain
      WHERE previous_available_after + available_delta <> available_after
         OR previous_reserved_after + reserved_delta <> reserved_after
      ORDER BY wallet_id, id`,
  );
  return rows;
}

/** The newest entry of each wallet, used to confirm the wallet ends the chain. */
export async function findLastEntries(client = pool) {
  const { rows } = await client.query(
    `SELECT DISTINCT ON (wallet_id)
            wallet_id, id, available_after, reserved_after
       FROM wallet_transactions
      ORDER BY wallet_id, created_at DESC, id DESC`,
  );
  return rows;
}
