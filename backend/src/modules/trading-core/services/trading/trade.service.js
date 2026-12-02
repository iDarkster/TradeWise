import * as tradeRows from '../../repositories/trade.repository.js';
import { AppError } from '../../utils/AppError.js';
import { toTradeView } from './orderViews.js';

/** Completed trades (Module 6). */
export async function listTrades({ userId, query }) {
  const filters = {
    userId,
    side: query.side ?? null,
    instrumentId: query.instrumentId ?? null,
    from: query.from ?? null,
    to: query.to ?? null,
    limit: query.pageSize,
    offset: (query.page - 1) * query.pageSize,
  };

  const [rows, total] = await Promise.all([tradeRows.list(filters), tradeRows.count(filters)]);

  return {
    data: rows.map((row) =>
      toTradeView(row, {
        id: row.instrument_id,
        symbol: row.symbol,
        exchange: row.exchange,
        name: row.name,
      }),
    ),
    meta: { page: query.page, pageSize: query.pageSize, total },
  };
}

export async function getTrade({ userId, tradeId }) {
  const trade = await tradeRows.findByIdForUser(tradeId, userId);
  if (!trade) {
    throw AppError.notFound('Trade not found', undefined, 'TRADE_NOT_FOUND');
  }

  return toTradeView(trade, { id: trade.instrument_id });
}
