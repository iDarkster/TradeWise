import { describe, expect, it } from 'vitest';
import { describeRule } from './describeRule.js';

const brokerage = {
  code: 'BROKERAGE',
  label: 'Brokerage',
  side: 'BOTH',
  calcType: 'PERCENT',
  rate: '0.10000000',
  minAmount: '5.0000',
  maxAmount: '20.0000',
  isGstBase: true,
};

const stt = {
  code: 'STT',
  label: 'STT',
  side: 'BOTH',
  calcType: 'PERCENT',
  rate: '0.10000000',
  minAmount: null,
  maxAmount: null,
  isGstBase: false,
};

const exchange = {
  code: 'EXCHANGE_TXN',
  label: 'Exchange charges',
  side: 'BOTH',
  calcType: 'PERCENT',
  rate: '0.00297000',
  minAmount: null,
  maxAmount: null,
  isGstBase: true,
};

const sebi = {
  code: 'SEBI_FEE',
  label: 'SEBI fee',
  side: 'BOTH',
  calcType: 'PERCENT',
  rate: '0.00010000',
  minAmount: null,
  maxAmount: null,
  isGstBase: true,
};

const stamp = {
  code: 'STAMP_DUTY',
  label: 'Stamp duty',
  side: 'BUY',
  calcType: 'PERCENT',
  rate: '0.01500000',
  minAmount: null,
  maxAmount: null,
  isGstBase: false,
};

const dp = {
  code: 'DP_CHARGES',
  label: 'DP charges',
  side: 'SELL',
  calcType: 'FLAT',
  flatAmount: '13.5000',
  minAmount: null,
  maxAmount: null,
  isGstBase: true,
};

const gst = {
  code: 'GST',
  label: 'GST',
  side: 'BOTH',
  calcType: 'GST',
  rate: '18.00000000',
  minAmount: null,
  maxAmount: null,
  isGstBase: false,
};

const allRules = [brokerage, stt, exchange, sebi, stamp, dp, gst];

describe('describeRule', () => {
  it('describes a percentage with a minimum and maximum', () => {
    expect(describeRule(brokerage, allRules)).toBe('0.1% of order value, min ₹5, max ₹20');
  });

  it('describes a plain percentage and trims trailing zeros', () => {
    expect(describeRule(stamp, allRules)).toBe('0.015% of order value');
    expect(describeRule(exchange, allRules)).toBe('0.00297% of order value');
    expect(describeRule({ ...stt, rate: '1.00000000' }, allRules)).toBe('1% of order value');
  });

  it('describes a flat per-order charge', () => {
    expect(describeRule(dp, allRules)).toBe('₹13.50 flat per order');
  });

  it('derives the GST base from the rules flagged isGstBase', () => {
    expect(describeRule(gst, allRules)).toBe(
      '18% of brokerage + exchange charges + SEBI fee + DP charges',
    );

    expect(describeRule(gst, allRules)).not.toContain('STT');
    expect(describeRule(gst, allRules)).not.toContain('stamp duty');
  });

  it('adapts the GST description when the schedule changes', () => {
    expect(describeRule(gst, [brokerage, gst])).toBe('18% of brokerage');
    expect(describeRule(gst, [brokerage, exchange, gst])).toBe(
      '18% of brokerage + exchange charges',
    );
  });

  it('falls back when no rule is flagged as a GST base', () => {
    expect(describeRule({ ...gst, rate: '18.00000000' }, [stt, gst])).toBe(
      '18% of GST-applicable charges',
    );
  });
});
