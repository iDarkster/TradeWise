import { Decimal } from '../../utils/money.js';

/** 2dp percentage string, or null when the denominator is zero. */
export function percent2(numerator, denominator) {
  if (denominator === null || denominator === undefined) return null;
  const base = new Decimal(denominator);
  if (base.isZero()) return null;
  return new Decimal(numerator).div(base).times(100).toFixed(2);
}

export function isNegative(value) {
  return new Decimal(value).lessThan(0);
}

export function toNumber(value) {
  if (value === null || value === undefined || value === '') return null;
  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric : null;
}

/**
 * Best/worst IST day and maximum peak-to-trough fall of the cumulative P&L
 * series. Day changes are cash-flow adjusted because `pnl` already excludes
 * contributions. The first tracked day is compared with 0.
 */
export function performanceExtremes(series) {
  if (series.length === 0) {
    return { bestDay: null, worstDay: null, maxDrawdown: null };
  }

  let bestDay = null;
  let worstDay = null;
  let previousPnl = new Decimal(0);

  let peakPnl = null;
  let peakDate = null;
  let peakNetWorth = null;
  let maxDrawdown = null;

  for (const point of series) {
    const pnl = new Decimal(point.pnl);
    const change = pnl.minus(previousPnl);
    previousPnl = pnl;

    if (bestDay === null || change.greaterThan(bestDay.change)) {
      bestDay = { date: point.date, change };
    }
    if (worstDay === null || change.lessThan(worstDay.change)) {
      worstDay = { date: point.date, change };
    }

    if (peakPnl === null || pnl.greaterThanOrEqualTo(peakPnl)) {
      peakPnl = pnl;
      peakDate = point.date;
      peakNetWorth = new Decimal(point.netWorth);
    } else {
      const amount = peakPnl.minus(pnl);
      if (maxDrawdown === null || amount.greaterThan(maxDrawdown.amount)) {
        maxDrawdown = {
          amount,
          peakDate,
          troughDate: point.date,
          peakNetWorth,
        };
      }
    }
  }

  return {
    bestDay,
    worstDay,
    maxDrawdown:
      maxDrawdown === null
        ? null
        : {
            amount: maxDrawdown.amount,
            // A true zero fall is not a drawdown.
            percent: maxDrawdown.peakNetWorth.isZero()
              ? '0.00'
              : maxDrawdown.amount.div(maxDrawdown.peakNetWorth).times(100).toFixed(2),
            peakDate: maxDrawdown.peakDate,
            troughDate: maxDrawdown.troughDate,
          },
  };
}
