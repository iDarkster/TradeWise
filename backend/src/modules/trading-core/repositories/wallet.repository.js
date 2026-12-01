import { pool } from '../db/pool.js';

const WALLET_COLUMNS = `id, user_id, currency, available_balance, reserved_balance,
                        total_balance, created_at, updated_at`;

export async function insertIfAbsent({ userId, currency }, client = pool) {
  const { rows } = await client.query(
    `INSERT INTO wallets (user_id, currency)
     VALUES ($1, $2)
     ON CONFLICT (user_id) DO NOTHING
     RETURNING ${WALLET_COLUMNS}`,
    [userId, currency],
  );
  return rows[0] ?? null;
}

export async function findByUserId(userId, client = pool) {
  const { rows } = await client.query(`SELECT ${WALLET_COLUMNS} FROM wallets WHERE user_id = $1`, [
    userId,
  ]);
  return rows[0] ?? null;
}

/**
 * Locks the wallet row for the rest of the caller's transaction. Every balance
 * movement goes through this lock, which serialises concurrent operations for
 * one wallet (and is why a single function never locks two wallets).
 */
export async function findByUserIdForUpdate(userId, client = pool) {
  const { rows } = await client.query(
    `SELECT ${WALLET_COLUMNS} FROM wallets WHERE user_id = $1 FOR UPDATE`,
    [userId],
  );
  return rows[0] ?? null;
}

export async function findByIdForUpdate(walletId, client = pool) {
  const { rows } = await client.query(
    `SELECT ${WALLET_COLUMNS} FROM wallets WHERE id = $1 FOR UPDATE`,
    [walletId],
  );
  return rows[0] ?? null;
}

export async function updateBalances(
  walletId,
  { availableBalance, reservedBalance },
  client = pool,
) {
  const { rows } = await client.query(
    `UPDATE wallets
        SET available_balance = $2,
            reserved_balance = $3
      WHERE id = $1
      RETURNING ${WALLET_COLUMNS}`,
    [walletId, availableBalance, reservedBalance],
  );
  return rows[0];
}

/** Users (including admins) that have no wallet yet — used by the backfill. */
export async function findUserIdsWithoutWallet(client = pool) {
  const { rows } = await client.query(
    `SELECT u.id
       FROM trading.user_directory u
       LEFT JOIN wallets w ON w.user_id = u.id
      WHERE w.id IS NULL
      ORDER BY u.created_at`,
  );
  return rows.map((row) => row.id);
}
