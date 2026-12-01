import Decimal from 'decimal.js';
import { describe, expect, it } from 'vitest';
import { DEFAULT_CHARGE_SCHEDULE } from '../../src/modules/trading-core/config/charges.js';
import { calculateCharges } from '../../src/modules/trading-core/domain/charges/calculator.js';

const ROUND_HALF_UP = Decimal.ROUND_HALF_UP;

/** Stored rules expose `code`; the calculator accepts that shape directly. */
function defaultRules() {
  return DEFAULT_CHARGE_SCHEDULE.rules.map((rule) => ({ ...rule, code: rule.componentCode }));
}

function amountOf(result, code) {
  return result.charges.find((charge) => charge.code === code)?.amount;
}

function money(value) {
  return new Decimal(value).toFixed(4);
}

describe('calculateCharges — golden values', () => {
  it('BUY 100 @ 1000.0000 matches the hand-computed breakdown exactly', () => {
    const result = calculateCharges({
      rules: defaultRules(),
      side: 'BUY',
      quantity: 100,
      price: '1000.0000',
    });

    expect(result.turnover).toBe('100000.0000');
    expect(amountOf(result, 'BROKERAGE')).toBe('20.0000');
    expect(amountOf(result, 'STT')).toBe('100.0000');
    expect(amountOf(result, 'EXCHANGE_TXN')).toBe('2.9700');
    expect(amountOf(result, 'SEBI_FEE')).toBe('0.1000');
    expect(amountOf(result, 'STAMP_DUTY')).toBe('15.0000');
    expect(amountOf(result, 'DP_CHARGES')).toBeUndefined();
    expect(result.gstBase).toBe('23.0700');
    expect(amountOf(result, 'GST')).toBe('4.1500');
    expect(result.totalCharges).toBe('142.2200');
    expect(result.netPayable).toBe('100142.2200');
    expect(result.netProceeds).toBeUndefined();
    expect(result.warnings).toEqual([]);

    // Independent recomputation with decimal.js, written from the spec — not
    // by calling the implementation under test.
    const turnover = new Decimal(100).times('1000');
    const brokerage = Decimal.min(Decimal.max(turnover.times('0.001'), 5), 20);
    const stt = turnover.times('0.001').toDecimalPlaces(0, ROUND_HALF_UP);
    const exchange = turnover.times('0.0000297').toDecimalPlaces(2, ROUND_HALF_UP);
    const sebi = turnover.times('0.000001').toDecimalPlaces(2, ROUND_HALF_UP);
    const stamp = turnover.times('0.00015').toDecimalPlaces(2, ROUND_HALF_UP);
    const gstBase = brokerage.plus(exchange).plus(sebi);
    const gst = gstBase.times('0.18').toDecimalPlaces(2, ROUND_HALF_UP);
    const total = brokerage.plus(stt).plus(exchange).plus(sebi).plus(stamp).plus(gst);

    expect(money(turnover)).toBe(result.turnover);
    expect(money(brokerage)).toBe(amountOf(result, 'BROKERAGE'));
    expect(money(stt)).toBe(amountOf(result, 'STT'));
    expect(money(exchange)).toBe(amountOf(result, 'EXCHANGE_TXN'));
    expect(money(sebi)).toBe(amountOf(result, 'SEBI_FEE'));
    expect(money(stamp)).toBe(amountOf(result, 'STAMP_DUTY'));
    expect(gstBase.toFixed(4)).toBe(result.gstBase);
    expect(money(gst)).toBe(amountOf(result, 'GST'));
    expect(money(total)).toBe(result.totalCharges);
    expect(money(turnover.plus(total))).toBe(result.netPayable);

    // Every monetary value is a 4dp string, never a float.
    expect(result.turnover).toMatch(/^\d+\.\d{4}$/);
    for (const charge of result.charges) {
      expect(charge.amount).toMatch(/^\d+\.\d{4}$/);
    }
  });

  it('SELL 100 @ 1000.0000 charges DP instead of stamp duty', () => {
    const result = calculateCharges({
      rules: defaultRules(),
      side: 'SELL',
      quantity: 100,
      price: '1000.0000',
    });

    expect(result.turnover).toBe('100000.0000');
    expect(amountOf(result, 'BROKERAGE')).toBe('20.0000');
    expect(amountOf(result, 'STT')).toBe('100.0000');
    expect(amountOf(result, 'EXCHANGE_TXN')).toBe('2.9700');
    expect(amountOf(result, 'SEBI_FEE')).toBe('0.1000');
    expect(amountOf(result, 'DP_CHARGES')).toBe('13.5000');
    expect(amountOf(result, 'STAMP_DUTY')).toBeUndefined();
    expect(result.gstBase).toBe('36.5700');
    expect(amountOf(result, 'GST')).toBe('6.5800');
    expect(result.totalCharges).toBe('143.1500');
    expect(result.netProceeds).toBe('99856.8500');
    expect(result.netPayable).toBeUndefined();

    const turnover = new Decimal('100000');
    const brokerage = new Decimal(20);
    const stt = new Decimal(100);
    const exchange = new Decimal('2.97');
    const sebi = new Decimal('0.10');
    const dp = new Decimal('13.50');
    const gstBase = brokerage.plus(exchange).plus(sebi).plus(dp);
    const gst = gstBase.times('0.18').toDecimalPlaces(2, ROUND_HALF_UP);
    const total = brokerage.plus(stt).plus(exchange).plus(sebi).plus(dp).plus(gst);

    expect(gstBase.toFixed(4)).toBe(result.gstBase);
    expect(money(total)).toBe(result.totalCharges);
    expect(money(turnover.minus(total))).toBe(result.netProceeds);
  });

  it('BUY 1 @ 500.0000 applies the brokerage minimum and rupee rounding to STT', () => {
    const result = calculateCharges({
      rules: defaultRules(),
      side: 'BUY',
      quantity: 1,
      price: '500.0000',
    });

    expect(result.turnover).toBe('500.0000');
    expect(amountOf(result, 'BROKERAGE')).toBe('5.0000');
    expect(amountOf(result, 'STT')).toBe('1.0000');
    expect(amountOf(result, 'EXCHANGE_TXN')).toBe('0.0100');
    expect(amountOf(result, 'SEBI_FEE')).toBe('0.0000');
    expect(amountOf(result, 'STAMP_DUTY')).toBe('0.0800');
    expect(result.gstBase).toBe('5.0100');
    expect(amountOf(result, 'GST')).toBe('0.9000');
    expect(result.totalCharges).toBe('6.9900');
    expect(result.netPayable).toBe('506.9900');

    // Accumulate the independent values in integer paise to avoid any doubt.
    const totalPaise = 500 + 100 + 1 + 0 + 8 + 90;
    expect(result.totalCharges).toBe((totalPaise / 100).toFixed(4));
  });
});

describe('calculateCharges — selection and rounding rules', () => {
  it('excludes rules that do not apply to the side', () => {
    const buy = calculateCharges({
      rules: defaultRules(),
      side: 'BUY',
      quantity: 10,
      price: '100.0000',
    });
    const sell = calculateCharges({
      rules: defaultRules(),
      side: 'SELL',
      quantity: 10,
      price: '100.0000',
    });

    expect(buy.charges.map((charge) => charge.code)).toEqual([
      'BROKERAGE',
      'STT',
      'EXCHANGE_TXN',
      'SEBI_FEE',
      'STAMP_DUTY',
      'GST',
    ]);
    expect(sell.charges.map((charge) => charge.code)).toEqual([
      'BROKERAGE',
      'STT',
      'EXCHANGE_TXN',
      'SEBI_FEE',
      'DP_CHARGES',
      'GST',
    ]);
  });

  it('computes GST on rounded components, not on raw amounts', () => {
    const rules = [
      {
        code: 'BROKERAGE',
        label: 'Brokerage',
        side: 'BOTH',
        calcType: 'PERCENT',
        rate: '0.00010000',
        rounding: 'PAISE',
        isGstBase: true,
        displayOrder: 1,
      },
      {
        code: 'GST',
        label: 'GST',
        side: 'BOTH',
        calcType: 'GST',
        rate: '18.00000000',
        rounding: 'PAISE',
        isGstBase: false,
        displayOrder: 2,
      },
    ];

    // Turnover 100 with a 5.5849% component gives a raw 5.5849, which rounds
    // to 5.58. GST must then be 18% of 5.58 = 1.0044 -> 1.00. Charging GST on
    // the raw 5.5849 would give 1.0052824 -> 1.01, so the two differ.
    const result = calculateCharges({
      rules: [{ ...rules[0], rate: '5.58490000' }, rules[1]],
      side: 'BUY',
      quantity: 1,
      price: '100.0000',
    });

    expect(amountOf(result, 'BROKERAGE')).toBe('5.5800');
    expect(result.gstBase).toBe('5.5800');
    expect(amountOf(result, 'GST')).toBe('1.0000');

    const rawGst = new Decimal('5.5849').times('0.18').toDecimalPlaces(2, ROUND_HALF_UP).toFixed(4);
    expect(rawGst).toBe('1.0100');
    expect(amountOf(result, 'GST')).not.toBe(rawGst);
  });

  it('produces no GST when the schedule has no GST rule', () => {
    const rules = defaultRules().filter((rule) => rule.code !== 'GST');
    const result = calculateCharges({ rules, side: 'BUY', quantity: 100, price: '1000.0000' });

    expect(result.charges.some((charge) => charge.code === 'GST')).toBe(false);
    expect(result.gstBase).toBe('23.0700');
    expect(result.totalCharges).toBe('138.0700');
    expect(result.netPayable).toBe('100138.0700');
  });

  it('clamps percentage amounts at the min and max boundaries before rounding', () => {
    const rule = {
      code: 'BROKERAGE',
      label: 'Brokerage',
      side: 'BOTH',
      calcType: 'PERCENT',
      rate: '0.10000000',
      minAmount: '5.0000',
      maxAmount: '20.0000',
      rounding: 'PAISE',
      isGstBase: false,
      displayOrder: 1,
    };

    // Exactly at the minimum.
    expect(
      amountOf(
        calculateCharges({ rules: [rule], side: 'BUY', quantity: 1, price: '5000.0000' }),
        'BROKERAGE',
      ),
    ).toBe('5.0000');
    // Exactly at the maximum.
    expect(
      amountOf(
        calculateCharges({ rules: [rule], side: 'BUY', quantity: 1, price: '20000.0000' }),
        'BROKERAGE',
      ),
    ).toBe('20.0000');
    // Inside the band.
    expect(
      amountOf(
        calculateCharges({ rules: [rule], side: 'BUY', quantity: 1, price: '10000.0000' }),
        'BROKERAGE',
      ),
    ).toBe('10.0000');
  });

  it('keeps 4dp prices exact and handles a large turnover', () => {
    const result = calculateCharges({
      rules: defaultRules(),
      side: 'BUY',
      quantity: 3,
      price: '123.4567',
    });

    expect(result.turnover).toBe('370.3701');

    const large = calculateCharges({
      rules: defaultRules(),
      side: 'SELL',
      quantity: 1_000_000,
      price: '10000.0000',
    });

    const turnover = new Decimal('10000000000');
    const brokerage = new Decimal(20);
    const stt = turnover.times('0.001').toDecimalPlaces(0, ROUND_HALF_UP);
    const exchange = turnover.times('0.0000297').toDecimalPlaces(2, ROUND_HALF_UP);
    const sebi = turnover.times('0.000001').toDecimalPlaces(2, ROUND_HALF_UP);
    const dp = new Decimal('13.50');
    const gst = brokerage
      .plus(exchange)
      .plus(sebi)
      .plus(dp)
      .times('0.18')
      .toDecimalPlaces(2, ROUND_HALF_UP);
    const total = brokerage.plus(stt).plus(exchange).plus(sebi).plus(dp).plus(gst);

    expect(large.turnover).toBe('10000000000.0000');
    expect(money(total)).toBe(large.totalCharges);
    expect(money(turnover.minus(total))).toBe(large.netProceeds);
  });

  it('returns a negative net proceeds with a warning for a tiny sell', () => {
    const rules = [
      {
        code: 'DP_CHARGES',
        label: 'DP',
        side: 'SELL',
        calcType: 'FLAT',
        flatAmount: '13.5000',
        rounding: 'PAISE',
        isGstBase: false,
        displayOrder: 1,
      },
    ];
    const result = calculateCharges({ rules, side: 'SELL', quantity: 1, price: '10.0000' });

    expect(result.turnover).toBe('10.0000');
    expect(result.totalCharges).toBe('13.5000');
    expect(result.netProceeds).toBe('-3.5000');
    expect(result.warnings).toEqual([
      { code: 'PROCEEDS_BELOW_CHARGES', message: expect.any(String) },
    ]);
  });
});

describe('calculateCharges — validation and purity', () => {
  const rules = defaultRules();

  it.each([
    [0, 'price', '100.0000'],
    [1_000_001, 'price', '100.0000'],
    [1.5, 'price', '100.0000'],
    [100, 'price', '0'],
    [100, 'price', '-1.0000'],
    [100, 'price', '1.23456'],
    [100, 'price', '10000001'],
    [100, 'price', 1000],
  ])('rejects quantity %s with price %s', (quantity, _field, price) => {
    expect(() => calculateCharges({ rules, side: 'BUY', quantity, price })).toThrowError(
      expect.objectContaining({ statusCode: 400, code: 'VALIDATION_ERROR' }),
    );
  });

  it('rejects turnover above 10,000,000,000 and an invalid side', () => {
    expect(() =>
      calculateCharges({ rules, side: 'BUY', quantity: 1_000_000, price: '10000.0001' }),
    ).toThrowError(expect.objectContaining({ code: 'VALIDATION_ERROR' }));

    expect(() =>
      calculateCharges({ rules, side: 'SHORT', quantity: 1, price: '100.0000' }),
    ).toThrowError(expect.objectContaining({ code: 'VALIDATION_ERROR' }));
  });

  it('is deterministic and never mutates its input', () => {
    const inputRules = defaultRules();
    const snapshot = JSON.parse(JSON.stringify(inputRules));

    const first = calculateCharges({
      rules: inputRules,
      side: 'BUY',
      quantity: 100,
      price: '1000.0000',
    });
    const second = calculateCharges({
      rules: inputRules,
      side: 'BUY',
      quantity: 100,
      price: '1000.0000',
    });

    expect(first).toEqual(second);
    expect(inputRules).toEqual(snapshot);
  });

  it('accepts an integer quantity string', () => {
    const result = calculateCharges({
      rules: defaultRules(),
      side: 'BUY',
      quantity: '100',
      price: '1000.0000',
    });
    expect(result.totalCharges).toBe('142.2200');
  });
});
