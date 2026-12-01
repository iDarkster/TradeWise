import { logger } from '../config/logger.js';
import { pool } from '../db/pool.js';
import * as reconciliation from '../repositories/walletReconciliation.repository.js';

/**
 * Verifies every wallet against its ledger:
 *  1. available/reserved balance == SUM(deltas) for the wallet
 *  2. the ledger is a continuous chain: each entry's *_after equals the
 *     previous entry's *_after + this entry's delta (starting from 0)
 *  3. the newest entry's *_after equals the wallet's stored balance
 *
 * `problems` only carries wallet/entry ids and amounts — never user details.
 */
export async function reconcileWallets({ client = pool } = {}) {
  const [walletsChecked, mismatches, breaks, lastEntries, wallets] = await Promise.all([
    reconciliation.countWallets(client),
    reconciliation.findBalanceMismatches(client),
    reconciliation.findChainBreaks(client),
    reconciliation.findLastEntries(client),
    reconciliation.findWalletBalances(client),
  ]);

  const problems = [];

  for (const row of mismatches) {
    problems.push({
      type: 'WALLET_BALANCE_MISMATCH',
      walletId: row.wallet_id,
      availableBalance: row.available_balance,
      reservedBalance: row.reserved_balance,
      ledgerAvailable: row.ledger_available,
      ledgerReserved: row.ledger_reserved,
    });
  }

  for (const row of breaks) {
    problems.push({
      type: 'LEDGER_CHAIN_BROKEN',
      walletId: row.wallet_id,
      entryId: row.id,
      availableAfter: row.available_after,
      expectedAvailableAfter: row.previous_available_after,
      reservedAfter: row.reserved_after,
      expectedReservedAfter: row.previous_reserved_after,
    });
  }

  const walletsById = new Map(wallets.map((row) => [row.id, row]));

  for (const entry of lastEntries) {
    const wallet = walletsById.get(entry.wallet_id);
    if (!wallet) continue;
    if (
      String(entry.available_after) !== String(wallet.available_balance) ||
      String(entry.reserved_after) !== String(wallet.reserved_balance)
    ) {
      problems.push({
        type: 'WALLET_LAST_ENTRY_MISMATCH',
        walletId: entry.wallet_id,
        entryId: entry.id,
        availableBalance: wallet.available_balance,
        lastAvailableAfter: entry.available_after,
        reservedBalance: wallet.reserved_balance,
        lastReservedAfter: entry.reserved_after,
      });
    }
  }

  const result = { ok: problems.length === 0, walletsChecked, problems };

  if (!result.ok) {
    logger.error(
      { walletCount: walletsChecked, problemCount: problems.length },
      'Wallet reconciliation found problems',
    );
  } else {
    logger.info({ walletCount: walletsChecked }, 'Wallet reconciliation passed');
  }

  return result;
}
