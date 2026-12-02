import { describe, expect, it } from 'vitest';
import {
  entryLabel,
  filterById,
  formatDateTimeIST,
  isZeroMoney,
  typesParamForFilter,
} from './wallet.js';

describe('wallet helpers', () => {
  it('maps entry types to human labels', () => {
    expect(entryLabel('INITIAL_CREDIT')).toBe('Initial virtual funds');
    expect(entryLabel('ADMIN_CREDIT')).toBe('Funds added by admin');
    expect(entryLabel('ADMIN_DEBIT')).toBe('Funds removed by admin');
    expect(entryLabel('ORDER_RESERVE')).toBe('Reserved for order');
    expect(entryLabel('ORDER_RELEASE')).toBe('Released from order');
    expect(entryLabel('BUY_SETTLEMENT')).toBe('Stock purchase');
    expect(entryLabel('SELL_SETTLEMENT')).toBe('Stock sale');
    expect(entryLabel('SOMETHING_NEW')).toBe('SOMETHING_NEW');
  });

  it('maps filter chips to server-side type groups', () => {
    expect(filterById('all').types).toBeNull();
    expect(typesParamForFilter('all')).toBeUndefined();
    expect(typesParamForFilter('added')).toBe('INITIAL_CREDIT,ADMIN_CREDIT');
    expect(typesParamForFilter('removed')).toBe('ADMIN_DEBIT');
    expect(typesParamForFilter('orders')).toBe(
      'ORDER_RESERVE,ORDER_RELEASE,BUY_SETTLEMENT,SELL_SETTLEMENT',
    );
    expect(filterById('unknown').id).toBe('all');
  });

  it('formats timestamps in IST and rejects bad input', () => {
    // 09:30 UTC is 15:00 IST.
    expect(formatDateTimeIST('2026-11-21T09:30:00.000Z')).toBe('21 Nov 2026, 15:00');
    expect(formatDateTimeIST(null)).toBe('—');
    expect(formatDateTimeIST('not-a-date')).toBe('—');
  });

  it('detects zero money strings', () => {
    expect(isZeroMoney('0.0000')).toBe(true);
    expect(isZeroMoney('0')).toBe(true);
    expect(isZeroMoney(null)).toBe(true);
    expect(isZeroMoney('0.0001')).toBe(false);
    expect(isZeroMoney('-1.0000')).toBe(false);
  });
});
