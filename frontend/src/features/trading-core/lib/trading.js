import { formatPrice, formatNumber } from './format.js';
import { priceBandBounds } from './decimal.js';

/** Trading presentation helpers shared by the panel, orders and holdings. */

export const ORDER_STATUS_LABELS = {
  PENDING: 'Pending',
  EXECUTED: 'Executed',
  CANCELLED: 'Cancelled',
  REJECTED: 'Rejected',
};

export const ORDER_STATUS_TONES = {
  PENDING: 'warning',
  EXECUTED: 'success',
  CANCELLED: 'neutral',
  REJECTED: 'danger',
};

/** Friendly text for every status_reason the engine can store. */
export const ORDER_REASON_LABELS = {
  MARKET_CLOSED: 'The market was closed.',
  INSUFFICIENT_FUNDS: 'Not enough available virtual funds.',
  INSUFFICIENT_SHARES: 'Not enough unreserved shares.',
  PRICE_OUT_OF_RANGE: 'The limit price was outside the allowed range.',
  ORDER_VALUE_LIMIT: 'The order was larger than the maximum order value.',
  TOO_MANY_PENDING_ORDERS: 'Too many pending orders.',
  PRICE_UNAVAILABLE: 'A current price was not available.',
  PROCEEDS_BELOW_CHARGES: 'Charges were higher than the sale value.',
  INSTRUMENT_NOT_TRADABLE: 'This stock is not tradable on TradeWise.',
  USER_CANCELLED: 'You cancelled this order.',
  EXPIRED: 'The order expired before it could execute.',
  RESERVE_SHORTFALL: 'The reserved amount no longer covered the order.',
};

export function orderStatusLabel(status) {
  return ORDER_STATUS_LABELS[status] ?? status ?? '';
}

export function orderStatusTone(status) {
  return ORDER_STATUS_TONES[status] ?? 'neutral';
}

export function orderReasonLabel(reason) {
  return ORDER_REASON_LABELS[reason] ?? (reason ? String(reason) : null);
}

export function orderTypeLabel(order) {
  if (!order) return '';
  if (order.orderType !== 'LIMIT') return 'Market';
  return `Limit @ ${formatPrice(order.limitPrice, { showCurrency: false })}`;
}

/**
 * Adapts the preview response's `charges` block to the shape ChargeBreakdown
 * already renders (the same shape POST /api/charges/estimate returns).
 */
export function previewToBreakdown(preview) {
  const charges = preview?.charges;
  if (!charges || !Array.isArray(charges.charges)) return null;

  const isBuy = preview.side === 'BUY';
  return {
    side: preview.side,
    quantity: preview.quantity,
    turnover: charges.turnover ?? preview.turnover ?? null,
    charges: charges.charges,
    gstBase: charges.gstBase ?? null,
    totalCharges: charges.totalCharges ?? null,
    ...(isBuy
      ? { netPayable: charges.netPayable ?? null }
      : { netProceeds: charges.netProceeds ?? null }),
    schedule: charges.schedule ?? null,
    warnings: charges.warnings ?? [],
  };
}

/** A new idempotency key for one review. Never reused after it is settled. */
export function createClientOrderId() {
  const cryptoApi = typeof globalThis !== 'undefined' ? globalThis.crypto : undefined;
  if (cryptoApi?.randomUUID) return `tw-${cryptoApi.randomUUID()}`;
  const random = () => Math.random().toString(36).slice(2, 10);
  return `tw-${Date.now().toString(36)}-${random()}${random()}`;
}

/** 'in 6 days', 'in 3 hours', 'expired'. */
export function formatRelativeExpiry(value, now = Date.now()) {
  if (!value) return '—';
  const target = new Date(value).getTime();
  if (Number.isNaN(target)) return '—';
  const diff = target - now;
  if (diff <= 0) return 'expired';

  const minutes = Math.round(diff / 60_000);
  if (minutes < 60) return `in ${minutes} min`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `in ${hours} ${hours === 1 ? 'hour' : 'hours'}`;
  const days = Math.round(hours / 24);
  return `in ${days} ${days === 1 ? 'day' : 'days'}`;
}

/** The limit range helper line for the panel. */
export function bandRangeLabel(referencePrice, bandPercent) {
  const { min, max } = priceBandBounds(referencePrice, bandPercent);
  if (min === null || max === null) return null;
  return `Allowed range ${formatPrice(min)} – ${formatPrice(max)} (±${formatNumber(
    bandPercent,
    String(bandPercent).includes('.') ? 2 : 0,
  )}% of last price)`;
}

/** Stable selection key for a holding/instrument pair: EXCHANGE:SYMBOL. */
export function instrumentKey(instrument) {
  if (!instrument) return '';
  return `${instrument.exchange}:${instrument.symbol}`;
}

/** A signed percentage for a return amount relative to a base. */
export function percentOf(amount, base) {
  const numericAmount = Number(amount);
  const numericBase = Number(base);
  if (!Number.isFinite(numericAmount) || !Number.isFinite(numericBase) || numericBase === 0) {
    return null;
  }
  return (numericAmount / numericBase) * 100;
}
