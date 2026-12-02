import * as holdingRows from '../../repositories/holding.repository.js';
import * as positionRows from '../../repositories/position.repository.js';
import * as tradeRows from '../../repositories/trade.repository.js';
import { AppError } from '../../utils/AppError.js';
import { toDecimal, toMoneyString } from '../../utils/money.js';
import { getQuotes } from '../marketData/quote.service.js';
import { averagePrice } from '../../domain/trading/orderRules.js';
import { toPositionView, toTradeView } from './orderViews.js';

/**
 * Positions (Module 6): buy-to-sell lifecycle records. An OPEN position's live
 * valuation comes from its holding (the balance) plus the current quote.
 */

/** Holding period in days at 1dp; open positions run up to now. */
export function holdingDaysFor(row, now = new Date()) {
  const opened = new Date(row.opened_at);
  const end = row.status === 'CLOSED' && row.closed_at ? new Date(row.closed_at) : now;
  if (Number.isNaN(opened.getTime()) || Number.isNaN(end.getTime())) return null;
  return Number(((end.getTime() - opened.getTime()) / 86_400_000).toFixed(1));
}

/**
 * Realised return on a closed round trip: net P&L over everything paid for the
 * shares (turnover + buy charges). OPEN positions return null; a zero
 * denominator returns null rather than dividing by zero.
 */
export function returnPercentFor(row) {
  if (row.status !== 'CLOSED') return null;
  const denominator = toDecimal(row.buy_value).plus(toDecimal(row.buy_charges));
  if (denominator.isZero()) return null;
  return toDecimal(row.realized_pnl).div(denominator).times(100).toFixed(2);
}

function withLifecycle(row) {
  return {
    ...row,
    holding_days: row.holding_days ?? holdingDaysFor(row),
    return_percent: returnPercentFor(row),
  };
}

async function openPositionValuation(rows) {
  const open = rows.filter((row) => row.status === 'OPEN');
  if (open.length === 0) return new Map();

  const instruments = [...new Set(open.map((row) => row.instrument_id))];
  const quotes = await getQuotes(instruments);
  const quotesById = new Map(quotes.map((quote) => [quote.instrumentId, quote]));
  const holdings = await Promise.all(
    open.map((row) => holdingRows.findByUserInstrument(row.user_id, row.instrument_id)),
  );

  const byPosition = new Map();
  open.forEach((row, index) => {
    const holding = holdings[index];
    const quote = quotesById.get(row.instrument_id);
    const quantity = holding?.quantity ?? 0;
    const invested = holding?.invested_amount ?? '0.0000';
    const currentPrice = quote?.price ?? null;
    let unrealized = null;
    if (currentPrice !== null) {
      const value = toDecimal(currentPrice).times(quantity);
      unrealized = toMoneyString(value.minus(invested));
    }

    byPosition.set(row.id, {
      instrumentId: row.instrument_id,
      avgPrice: averagePrice({ investedAmount: invested, quantity }),
      investedAmount: invested,
      holdingQuantity: quantity,
      currentPrice,
      unrealizedPnl: unrealized,
    });
  });

  return byPosition;
}

export async function listPositions({ userId, query }) {
  const status = query.status === 'all' ? null : (query.status ?? 'open').toUpperCase();
  const filters = {
    userId,
    status,
    from: query.from ?? null,
    to: query.to ?? null,
    instrumentId: query.instrumentId ?? null,
    sort: query.sort ?? 'openedAt',
    order: query.order ?? 'desc',
    limit: query.pageSize,
    offset: (query.page - 1) * query.pageSize,
  };

  const [rows, total] = await Promise.all([
    positionRows.list(filters),
    positionRows.count(filters),
  ]);

  const valuation = await openPositionValuation(rows);

  return {
    data: rows.map((row) => {
      const extra = valuation.get(row.id);
      return toPositionView(withLifecycle({ ...row, ...(extra ?? {}) }));
    }),
    meta: { page: query.page, pageSize: query.pageSize, total },
  };
}

export async function getPosition({ userId, positionId }) {
  const row = await positionRows.findByIdForUser(positionId, userId);
  if (!row) {
    throw AppError.notFound('Position not found', undefined, 'POSITION_NOT_FOUND');
  }

  const valuation = await openPositionValuation([row]);
  const tradeRowsForPosition = await tradeRows.listForPosition(row.id);

  return {
    position: toPositionView(withLifecycle({ ...row, ...(valuation.get(row.id) ?? {}) })),
    trades: tradeRowsForPosition.map((trade) =>
      toTradeView(trade, {
        id: row.instrument_id,
        symbol: row.symbol,
        exchange: row.exchange,
        name: row.name,
        logoUrl: row.logo_url ?? null,
      }),
    ),
  };
}

function summaryEntry(row) {
  if (!row) return null;
  return {
    positionId: row.id,
    instrument: {
      id: row.instrument_id,
      symbol: row.symbol,
      exchange: row.exchange,
      name: row.name ?? row.symbol,
      logoUrl: row.logo_url ?? null,
    },
    realizedPnl: row.realized_pnl,
    returnPercent: returnPercentFor(row),
  };
}

/** Positions summary strip (A2). SQL aggregates only, plus best/worst rows. */
export async function getPositionsSummary(userId) {
  const [totals, best, worst] = await Promise.all([
    positionRows.summaryForUser(userId),
    positionRows.bestClosedForUser(userId, 'best'),
    positionRows.bestClosedForUser(userId, 'worst'),
  ]);

  const closedCount = totals.closed_count;
  const winRatePercent =
    closedCount > 0 ? ((totals.closed_winners / closedCount) * 100).toFixed(2) : null;

  return {
    openCount: totals.open_count,
    closedCount,
    closedWinners: totals.closed_winners,
    closedLosers: totals.closed_losers,
    closedBreakeven: totals.closed_breakeven,
    winRatePercent,
    totalRealizedPnl: toMoneyString(totals.total_realized_pnl),
    avgHoldingDays: totals.avg_holding_days,
    best: summaryEntry(best),
    worst: summaryEntry(worst),
  };
}
