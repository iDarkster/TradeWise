import { describe, expect, it, vi } from 'vitest';
import { formatQuantity } from './format.js';
import { compareDecimal, isWithinPriceBand, priceBandBounds, toScaled } from './decimal.js';
import {
  createClientOrderId,
  formatRelativeExpiry,
  orderReasonLabel,
  orderStatusLabel,
  previewToBreakdown,
} from './trading.js';

const preview = {
  side: 'BUY',
  quantity: 10,
  turnover: '10000.0000',
  referencePrice: '1000.0000',
  charges: {
    turnover: '10000.0000',
    charges: [{ code: 'BROKERAGE', side: 'BUY', label: 'Brokerage', amount: '5.0000' }],
    gstBase: '5.0000',
    totalCharges: '5.9000',
    netPayable: '10005.9000',
    schedule: { id: 's1', version: 3, name: 'NSE Delivery' },
    warnings: [],
  },
};

describe('decimal helpers', () => {
  it('parses and compares money strings exactly', () => {
    expect(compareDecimal('1000.0000', '999.9999')).toBe(1);
    expect(compareDecimal('0.1', '0.10')).toBe(0);
    expect(compareDecimal('-1.0000', '0.0000')).toBe(-1);
    expect(toScaled('1.23455')).toBe(12346n);
  });

  it('computes the ± price band at 4dp, matching the server', () => {
    expect(priceBandBounds('1000.0000', '20')).toEqual({ min: '800.0000', max: '1200.0000' });
    expect(priceBandBounds('2677.9000', '20')).toEqual({ min: '2142.3200', max: '3213.4800' });
    expect(isWithinPriceBand('800.0000', '1000.0000', '20')).toBe(true);
    expect(isWithinPriceBand('799.9999', '1000.0000', '20')).toBe(false);
  });

  it('formats whole quantities with Indian grouping', () => {
    expect(formatQuantity(125000)).toBe('1,25,000');
    expect(formatQuantity(14)).toBe('14');
    expect(formatQuantity(null)).toBe('—');
  });
});

describe('status and reason labels', () => {
  it('maps every engine status to friendly copy', () => {
    expect(orderStatusLabel('PENDING')).toBe('Pending');
    expect(orderStatusLabel('EXECUTED')).toBe('Executed');
    expect(orderStatusLabel('CANCELLED')).toBe('Cancelled');
    expect(orderStatusLabel('REJECTED')).toBe('Rejected');
  });

  it('maps reason codes, including the cancelled/expired pair', () => {
    expect(orderReasonLabel('MARKET_CLOSED')).toBe('The market was closed.');
    expect(orderReasonLabel('INSUFFICIENT_FUNDS')).toMatch(/virtual funds/);
    expect(orderReasonLabel('EXPIRED')).toMatch(/expired/);
    expect(orderReasonLabel('SOMETHING_NEW')).toBe('SOMETHING_NEW');
    expect(orderReasonLabel(null)).toBeNull();
  });
});

describe('previewToBreakdown', () => {
  it('adapts a BUY preview to the ChargeBreakdown contract', () => {
    expect(previewToBreakdown(preview)).toMatchObject({
      side: 'BUY',
      turnover: '10000.0000',
      totalCharges: '5.9000',
      netPayable: '10005.9000',
      schedule: { version: 3 },
    });
  });

  it('uses netProceeds for a SELL preview', () => {
    const sell = {
      ...preview,
      side: 'SELL',
      charges: { ...preview.charges, netProceeds: '9940.1000' },
    };
    const adapted = previewToBreakdown(sell);
    expect(adapted.netProceeds).toBe('9940.1000');
    expect(adapted.netPayable).toBeUndefined();
  });

  it('returns null when the preview has no charge block yet', () => {
    expect(previewToBreakdown(null)).toBeNull();
    expect(previewToBreakdown({ side: 'BUY', charges: null })).toBeNull();
  });
});

describe('clientOrderId lifecycle', () => {
  it('generates a fresh, distinct id for each review', () => {
    const first = createClientOrderId();
    const second = createClientOrderId();
    expect(first).toMatch(/^tw-/);
    expect(first.length).toBeGreaterThanOrEqual(8);
    expect(first).not.toBe(second);
  });

  it('falls back to a random generator without crypto.randomUUID', () => {
    const original = globalThis.crypto;
    vi.stubGlobal('crypto', {});
    try {
      const id = createClientOrderId();
      expect(id).toMatch(/^tw-[a-z0-9]+-[a-z0-9]+$/);
      expect(id.length).toBeGreaterThanOrEqual(8);
    } finally {
      vi.stubGlobal('crypto', original);
    }
  });
});

describe('formatRelativeExpiry', () => {
  const now = new Date('2026-11-23T10:00:00.000Z').getTime();

  it('describes days, hours and expiry', () => {
    expect(formatRelativeExpiry('2026-11-29T10:00:00.000Z', now)).toBe('in 6 days');
    expect(formatRelativeExpiry('2026-11-23T13:00:00.000Z', now)).toBe('in 3 hours');
    expect(formatRelativeExpiry('2026-11-23T10:30:00.000Z', now)).toBe('in 30 min');
    expect(formatRelativeExpiry('2026-11-22T10:00:00.000Z', now)).toBe('expired');
    expect(formatRelativeExpiry(null, now)).toBe('—');
  });
});
