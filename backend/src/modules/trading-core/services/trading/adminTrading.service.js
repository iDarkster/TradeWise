import { env } from '../../config/tradingConfig.js';
import * as orderRows from '../../repositories/order.repository.js';
import * as tradeRows from '../../repositories/trade.repository.js';
import { getTradingConfig, toTradingConfigView } from './tradingConfig.service.js';
import { listOrders } from './order.service.js';
import { getTradingJobState, runMatchingPass } from './matching.service.js';
import { reconcileTrading } from './tradingReconciliation.service.js';

/**
 * Admin trading monitoring. Read-only except for the config update (audited in
 * tradingConfig.service) and the manual job triggers.
 */

const IST_DAY = new Intl.DateTimeFormat('en-CA', {
  timeZone: env.MARKET_TIMEZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** Start of the current trading day in the market timezone. */
function startOfTradingDay(now = new Date()) {
  const day = IST_DAY.format(now);
  return new Date(`${day}T00:00:00+05:30`);
}

export async function listAllOrders({ query }) {
  return listOrders({ userId: query.userId ?? null, query });
}

export async function getTradingStats({ now = new Date() } = {}) {
  const since = startOfTradingDay(now);
  const [statusRows, stats, config] = await Promise.all([
    orderRows.countByStatus(),
    orderRows.tradingStats({ since }),
    getTradingConfig(),
  ]);

  const ordersByStatus = {
    PENDING: 0,
    EXECUTED: 0,
    CANCELLED: 0,
    REJECTED: 0,
  };
  for (const row of statusRows) {
    const status = row.status.toUpperCase();
    if (status in ordersByStatus) ordersByStatus[status] = row.count;
  }

  const jobs = getTradingJobState();

  return {
    ordersByStatus,
    tradesToday: stats.trades_today,
    turnoverToday: stats.turnover_today,
    pendingOrders: stats.pending_orders,
    activeTraders: stats.active_traders,
    lastMatchingRun: jobs.matching,
    lastExpiryRun: jobs.expiry,
    tradingMode: config.mode,
    since: since.toISOString(),
  };
}

export async function listTrades({ query }) {
  const filters = {
    userId: query.userId ?? null,
    instrumentId: query.instrumentId ?? null,
    side: query.side ?? null,
    from: query.from ?? null,
    to: query.to ?? null,
  };
  const [rows, total] = await Promise.all([
    tradeRows.listAdmin({
      ...filters,
      limit: query.pageSize,
      offset: (query.page - 1) * query.pageSize,
    }),
    tradeRows.count(filters),
  ]);

  return {
    data: rows.map((row) => ({
      id: row.id,
      orderId: row.order_id,
      executedAt: row.executed_at,
      user: { id: row.user_id, fullName: row.user_full_name, email: row.user_email },
      instrument: {
        id: row.instrument_id,
        symbol: row.symbol,
        exchange: row.exchange,
        name: row.instrument_name ?? row.symbol,
      },
      side: row.side,
      quantity: row.quantity,
      price: row.price,
      turnover: row.turnover,
      totalCharges: row.total_charges,
      netAmount: row.net_amount,
      netPnl: row.side === 'SELL' ? row.net_pnl : null,
      executedWhileMarketClosed: row.executed_while_market_closed,
    })),
    meta: { page: query.page, pageSize: query.pageSize, total },
  };
}

export async function getConfig() {
  return toTradingConfigView(await getTradingConfig());
}

/** Manual trigger used by the admin dashboard and the tests. */
export async function runMatchingNow() {
  return runMatchingPass();
}

export async function runReconciliationNow() {
  return reconcileTrading();
}
