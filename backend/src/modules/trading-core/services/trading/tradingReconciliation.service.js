import { logger } from '../../config/logger.js';
import { pool } from '../../db/pool.js';
import * as checks from '../../repositories/tradingReconciliation.repository.js';
import { reconcileWallets } from '../walletReconciliation.service.js';

/**
 * Trading reconciliation (Part E2).
 *
 * Verifies that orders, trades, holdings, holding ledger, positions and the
 * wallet ledger all agree. It also runs the wallet reconciliation, because a
 * trade problem is often visible there first. Problems reference ids and
 * amounts only.
 *
 *   npm run trading:reconcile            (exit 1 on problems)
 *   POST /api/admin/trading/reconcile
 */
export async function reconcileTrading({ client = pool } = {}) {
  const [
    holdingsChecked,
    ordersChecked,
    tradesChecked,
    holdingSums,
    chainBreaks,
    walletReservations,
    holdingReservations,
    executions,
    tradeWallets,
    investedBasis,
    positionBalances,
    positionPnl,
    closedPnl,
    reservationStates,
    netWorthResult,
    walletResult,
  ] = await Promise.all([
    checks.countHoldings(client),
    checks.countOrders(client),
    checks.countTrades(client),
    checks.findHoldingSumMismatches(client),
    checks.findHoldingChainBreaks(client),
    checks.findWalletReservationMismatches(client),
    checks.findHoldingReservationMismatches(client),
    checks.findExecutionMismatches(client),
    checks.findTradeWalletMismatches(client),
    checks.findInvestedBasisMismatches(client),
    checks.findPositionBalanceMismatches(client),
    checks.findPositionPnlMismatches(client),
    checks.findClosedPnlWalletMismatches(client),
    checks.findReservationStateMismatches(client),
    checks.findNetWorthInvariantMismatches(client),
    reconcileWallets({ client }),
  ]);

  const problems = [];

  for (const row of holdingSums) {
    problems.push({
      type: 'HOLDING_SUM_MISMATCH',
      holdingId: row.holding_id,
      quantity: row.quantity,
      ledgerQuantity: row.ledger_quantity,
      reservedQuantity: row.reserved_quantity,
      ledgerReserved: row.ledger_reserved,
      investedAmount: row.invested_amount,
      ledgerInvested: row.ledger_invested,
      buyChargesBasis: row.buy_charges_basis,
      ledgerBuyCharges: row.ledger_buy_charges,
    });
  }

  for (const row of chainBreaks) {
    problems.push({
      type: 'HOLDING_CHAIN_BROKEN',
      holdingId: row.holding_id,
      entryId: row.id,
      quantityAfter: row.quantity_after,
      expectedQuantityAfter: row.prev_quantity,
      reservedQuantityAfter: row.reserved_quantity_after,
      expectedReservedAfter: row.prev_reserved,
    });
  }

  for (const row of walletReservations) {
    problems.push({
      type: 'WALLET_RESERVATION_MISMATCH',
      walletId: row.wallet_id,
      userId: row.user_id,
      reservedBalance: row.reserved_balance,
      orderReserved: row.order_reserved,
    });
  }

  for (const row of holdingReservations) {
    problems.push({
      type: 'HOLDING_RESERVATION_MISMATCH',
      holdingId: row.holding_id,
      userId: row.user_id,
      instrumentId: row.instrument_id,
      reservedQuantity: row.reserved_quantity,
      orderReserved: row.order_reserved,
    });
  }

  for (const row of executions) {
    problems.push({
      type: 'EXECUTION_MISMATCH',
      orderId: row.order_id,
      status: row.status,
      tradeId: row.trade_id,
    });
  }

  for (const row of tradeWallets) {
    problems.push({
      type: 'TRADE_WALLET_MISMATCH',
      tradeId: row.trade_id,
      side: row.side,
      netAmount: row.net_amount,
      walletDelta: row.total_delta,
    });
  }

  for (const row of investedBasis) {
    problems.push({
      type: 'INVESTED_BASIS_MISMATCH',
      holdingId: row.holding_id,
      userId: row.user_id,
      instrumentId: row.instrument_id,
      investedAmount: row.invested_amount,
      expectedInvested: row.expected_invested,
    });
  }

  for (const row of positionBalances) {
    problems.push({
      type: 'POSITION_BALANCE_MISMATCH',
      positionId: row.position_id,
      status: row.status,
      boughtQuantity: row.bought_quantity,
      soldQuantity: row.sold_quantity,
      holdingQuantity: row.holding_quantity,
      currentPositionId: row.current_position_id,
    });
  }

  for (const row of positionPnl) {
    problems.push({
      type: 'POSITION_PNL_MISMATCH',
      positionId: row.position_id,
      realizedPnl: row.realized_pnl,
      tradePnl: row.trade_pnl,
    });
  }

  for (const row of closedPnl) {
    problems.push({
      type: 'CLOSED_PNL_WALLET_MISMATCH',
      userId: row.user_id,
      realizedPnl: row.pnl,
      walletDelta: row.delta,
    });
  }

  for (const row of reservationStates) {
    problems.push({
      type: 'RESERVATION_STATE_MISMATCH',
      orderId: row.order_id,
      status: row.status,
      reservationState: row.reservation_state,
    });
  }

  for (const row of netWorthResult.rows) {
    problems.push({
      type: 'NET_WORTH_INVARIANT_MISMATCH',
      userId: row.user_id,
      netWorthDelta: row.net_worth_delta,
      totalPnlAfterCharges: row.total_pnl_after_charges,
    });
  }

  for (const problem of walletResult.problems) {
    problems.push({ type: `WALLET_${problem.type}`, ...problem });
  }

  const result = {
    ok: problems.length === 0,
    checked: {
      holdings: holdingsChecked,
      orders: ordersChecked,
      trades: tradesChecked,
      wallets: walletResult.walletsChecked,
      netWorthUsers: netWorthResult.checked,
      netWorthSkipped: netWorthResult.skipped,
    },
    problems,
    walletOk: walletResult.ok,
  };

  if (result.ok) {
    logger.info(result.checked, 'Trading reconciliation passed');
  } else {
    logger.error(
      { ...result.checked, problemCount: problems.length },
      'Trading reconciliation found problems',
    );
  }

  return result;
}
