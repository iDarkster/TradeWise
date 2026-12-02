import { rejectionMessage } from '../../config/trading.js';
import { averagePrice } from '../../domain/trading/orderRules.js';

/**
 * API view mappers for the trading module. Repositories return snake_case rows;
 * every response is built here so the wire shape lives in one place.
 */

export function toInstrumentView(row) {
  if (!row) return null;
  return {
    id: row.instrument_id ?? row.id,
    symbol: row.symbol,
    exchange: row.exchange,
    name: row.name ?? row.symbol,
  };
}

export function orderStatusMessage(order) {
  switch (order.status) {
    case 'PENDING':
      return order.order_type === 'LIMIT'
        ? 'Pending until the market price reaches your limit.'
        : 'Pending — waiting for the next matching run.';
    case 'EXECUTED':
      return 'Executed.';
    case 'CANCELLED':
      return order.status_reason === 'EXPIRED'
        ? 'Expired before it could be executed.'
        : rejectionMessage(order.status_reason ?? 'USER_CANCELLED');
    case 'REJECTED':
      return rejectionMessage(order.status_reason);
    default:
      return '';
  }
}

export function toOrderView(order, { instrument = null, trade = null } = {}) {
  const view = {
    id: order.id,
    instrument: instrument
      ? {
          id: instrument.id,
          symbol: instrument.symbol,
          exchange: instrument.exchange,
          name: instrument.name ?? instrument.symbol,
          logoUrl: instrument.logoUrl ?? instrument.logo_url ?? null,
        }
      : null,
    side: order.side,
    orderType: order.order_type,
    quantity: order.quantity,
    limitPrice: order.limit_price,
    status: order.status,
    statusReason: order.status_reason,
    statusMessage: orderStatusMessage(order),
    reservedAmount: order.reserved_amount,
    reservedQuantity: order.reserved_quantity,
    reservationState: order.reservation_state,
    clientOrderId: order.client_order_id,
    placedAt: order.placed_at,
    validUntil: order.valid_until,
    executedAt: order.executed_at,
    cancelledAt: order.cancelled_at,
    rejectedAt: order.rejected_at,
  };

  if (trade) {
    view.executionPrice = trade.price;
    view.netAmount = trade.net_amount;
    view.totalCharges = trade.total_charges;
    view.executedWhileMarketClosed = trade.executed_while_market_closed;
  }

  return view;
}

export function toTradeView(trade, instrument = null) {
  return {
    id: trade.id,
    orderId: trade.order_id,
    instrument: instrument
      ? {
          id: instrument.id,
          symbol: instrument.symbol,
          exchange: instrument.exchange,
          name: instrument.name ?? instrument.symbol,
          logoUrl: instrument.logoUrl ?? instrument.logo_url ?? null,
        }
      : null,
    side: trade.side,
    quantity: trade.quantity,
    price: trade.price,
    turnover: trade.turnover,
    charges: trade.charges?.charges ?? [],
    totalCharges: trade.total_charges,
    netAmount: trade.net_amount,
    chargeSchedule: trade.charges?.schedule ?? null,
    costBasis: trade.cost_basis,
    allocatedBuyCharges: trade.allocated_buy_charges,
    grossPnl: trade.gross_pnl,
    netPnl: trade.net_pnl,
    priceAsOf: trade.price_as_of,
    priceSource: trade.price_source,
    executedWhileMarketClosed: trade.executed_while_market_closed,
    executedAt: trade.executed_at,
  };
}

export function toPositionView(row) {
  const remainingQuantity = row.bought_quantity - row.sold_quantity;
  // Live valuation fields arrive camelCased from the service; stored columns
  // are snake_case. Accept both so a position row can be mapped directly.
  // A CLOSED position has no holding left to value, so these stay null instead
  // of reporting a meaningless average of zero.
  const investedAmount = row.investedAmount ?? row.invested_amount ?? null;
  const heldQuantity = row.holdingQuantity ?? row.holding_quantity ?? null;
  const avgPrice =
    row.avgPrice ??
    row.avg_price ??
    (investedAmount === null || heldQuantity === null
      ? null
      : averagePrice({ investedAmount, quantity: heldQuantity }));

  return {
    id: row.id,
    instrument: row.symbol
      ? {
          id: row.instrument_id,
          symbol: row.symbol,
          exchange: row.exchange,
          name: row.name ?? row.symbol,
          logoUrl: row.logo_url ?? null,
        }
      : { id: row.instrument_id },
    status: row.status,
    openedAt: row.opened_at,
    closedAt: row.closed_at,
    boughtQuantity: row.bought_quantity,
    soldQuantity: row.sold_quantity,
    remainingQuantity,
    avgPrice,
    investedAmount,
    currentPrice: row.currentPrice ?? row.current_price ?? null,
    unrealizedPnl: row.unrealizedPnl ?? row.unrealized_pnl ?? null,
    buyValue: row.buy_value,
    sellValue: row.sell_value,
    buyCharges: row.buy_charges,
    sellCharges: row.sell_charges,
    grossRealizedPnl: row.gross_realized_pnl,
    realizedPnl: row.realized_pnl,
    holdingDays: row.holding_days ?? row.holdingDays ?? null,
    returnPercent: row.return_percent ?? row.returnPercent ?? null,
  };
}
