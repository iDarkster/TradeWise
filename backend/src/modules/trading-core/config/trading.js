/**
 * Trading engine configuration (Module 4/5/6).
 *
 * Everything here is simulated: TradeWise never sends an order to a broker and
 * never moves real money. Only NSE-style DELIVERY equity trades exist — no
 * intraday, margin or short selling — and every fill is all-or-none.
 */
export const TRADING_CONFIG_KEY = 'trading_config';

export const TRADING_MODES = Object.freeze(['PRACTICE', 'REALISTIC']);

/** Used only if the setting row is somehow missing. */
export const DEFAULT_TRADING_CONFIG = Object.freeze({
  mode: 'PRACTICE',
  priceBandPercent: '20',
  maxOrderValue: '10000000.0000',
  pendingOrderExpiryDays: 7,
  maxPendingOrdersPerUser: 50,
});

/** Ranges an admin may configure. */
export const TRADING_CONFIG_LIMITS = Object.freeze({
  minPriceBandPercent: '0.01',
  maxPriceBandPercent: '100',
  minMaxOrderValue: '1000.0000',
  maxMaxOrderValue: '100000000.0000',
  minExpiryDays: 1,
  maxExpiryDays: 365,
  minPendingOrders: 1,
  maxPendingOrders: 1000,
});

/** The trading config is cached for this long on the read path. */
export const TRADING_CONFIG_CACHE_TTL_MS = 30_000;

/**
 * Worker-side bounds. They keep one matching/expiry pass bounded so a backlog
 * cannot hold a connection for minutes.
 */
export const MATCHING_MAX_ORDERS_PER_RUN = 500;
export const EXPIRY_MAX_ORDERS_PER_RUN = 500;

export const ORDERS_DEFAULT_PAGE_SIZE = 20;
export const ORDERS_MAX_PAGE_SIZE = 50;

export const TRADES_DEFAULT_PAGE_SIZE = 20;
export const TRADES_MAX_PAGE_SIZE = 50;

export const POSITIONS_DEFAULT_PAGE_SIZE = 20;
export const POSITIONS_MAX_PAGE_SIZE = 50;

export const CLIENT_ORDER_ID_MIN = 8;
export const CLIENT_ORDER_ID_MAX = 100;

/** Rejection reasons stored in orders.status_reason (max 40 characters). */
export const REJECTION_REASONS = Object.freeze({
  INSTRUMENT_NOT_TRADABLE: 'INSTRUMENT_NOT_TRADABLE',
  PRICE_UNAVAILABLE: 'PRICE_UNAVAILABLE',
  PRICE_OUT_OF_RANGE: 'PRICE_OUT_OF_RANGE',
  ORDER_VALUE_LIMIT: 'ORDER_VALUE_LIMIT',
  TOO_MANY_PENDING_ORDERS: 'TOO_MANY_PENDING_ORDERS',
  MARKET_CLOSED: 'MARKET_CLOSED',
  PROCEEDS_BELOW_CHARGES: 'PROCEEDS_BELOW_CHARGES',
  INSUFFICIENT_FUNDS: 'INSUFFICIENT_FUNDS',
  INSUFFICIENT_SHARES: 'INSUFFICIENT_SHARES',
  RESERVE_SHORTFALL: 'RESERVE_SHORTFALL',
});

/** User-facing explanation for each rejection reason. */
export const REJECTION_MESSAGES = Object.freeze({
  INSTRUMENT_NOT_TRADABLE: 'This instrument cannot be traded on TradeWise.',
  PRICE_UNAVAILABLE:
    'A current price is not available for this instrument, so the order was not placed.',
  PRICE_OUT_OF_RANGE: 'The limit price is too far from the current market price.',
  ORDER_VALUE_LIMIT: 'This order is larger than the maximum order value allowed.',
  TOO_MANY_PENDING_ORDERS: 'You have too many pending orders. Cancel or wait for some to expire.',
  MARKET_CLOSED: 'The market is closed, so market orders cannot be placed right now.',
  PROCEEDS_BELOW_CHARGES: 'The charges are higher than the value of this sale.',
  INSUFFICIENT_FUNDS: 'You do not have enough available balance for this order.',
  INSUFFICIENT_SHARES: 'You do not have enough unreserved shares for this order.',
  RESERVE_SHORTFALL: 'The reserved amount no longer covers this order.',
  USER_CANCELLED: 'You cancelled this order.',
  EXPIRED: 'This order expired before it could be executed.',
});

export function rejectionMessage(reason) {
  return REJECTION_MESSAGES[reason] ?? 'This order could not be placed.';
}

/** A reason without a record, used for 4xx API failures that write nothing. */
export function noQuoteError() {
  return { statusCode: 503, code: 'MARKET_DATA_UNAVAILABLE' };
}

export const TRADING_LOCK_ORDER_COMMENT =
  'LOCK ORDER (project-wide): orders -> wallets -> holdings. Never take them in another order.';
