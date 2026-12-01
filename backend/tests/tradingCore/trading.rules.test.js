import { describe, expect, it } from 'vitest';
import { Decimal } from '../../src/modules/trading-core/utils/money.js';
import {
  averagePrice,
  buyChargesForSale,
  costBasisForSale,
  isExecutableNow,
  isWithinPriceBand,
  limitAllowsFill,
  priceBandBounds,
} from '../../src/modules/trading-core/domain/trading/orderRules.js';

/** Pure-rule tests: no database, no clock, no provider. */
describe('isExecutableNow', () => {
  const fresh = { price: '100.0000', isStale: false };
  const stale = { price: '100.0000', isStale: true };
  const open = { isOpen: true };
  const closed = { isOpen: false };

  it('follows the mode and staleness rules exactly', () => {
    expect(isExecutableNow({ quote: fresh, marketStatus: closed, mode: 'PRACTICE' })).toBe(true);
    expect(isExecutableNow({ quote: fresh, marketStatus: open, mode: 'PRACTICE' })).toBe(true);
    expect(isExecutableNow({ quote: fresh, marketStatus: open, mode: 'REALISTIC' })).toBe(true);
    expect(isExecutableNow({ quote: fresh, marketStatus: closed, mode: 'REALISTIC' })).toBe(false);
    expect(isExecutableNow({ quote: stale, marketStatus: open, mode: 'PRACTICE' })).toBe(false);
    expect(isExecutableNow({ quote: stale, marketStatus: open, mode: 'REALISTIC' })).toBe(false);
    expect(isExecutableNow({ quote: null, marketStatus: open, mode: 'PRACTICE' })).toBe(false);
  });
});

describe('limit prices', () => {
  it('allows price improvement and rejects worse prices', () => {
    expect(limitAllowsFill('BUY', '99.0000', '100.0000')).toBe(true);
    expect(limitAllowsFill('BUY', '100.0000', '100.0000')).toBe(true);
    expect(limitAllowsFill('BUY', '100.0100', '100.0000')).toBe(false);

    expect(limitAllowsFill('SELL', '101.0000', '100.0000')).toBe(true);
    expect(limitAllowsFill('SELL', '100.0000', '100.0000')).toBe(true);
    expect(limitAllowsFill('SELL', '99.9900', '100.0000')).toBe(false);

    // MARKET orders carry no limit.
    expect(limitAllowsFill('BUY', '100.0000', null)).toBe(true);
    expect(limitAllowsFill('SELL', '100.0000', null)).toBe(true);
  });

  it('builds an inclusive ±band', () => {
    expect(priceBandBounds('100.0000', '20')).toEqual({ min: '80.0000', max: '120.0000' });
    expect(isWithinPriceBand('120.0000', '100.0000', '20')).toBe(true);
    expect(isWithinPriceBand('80.0000', '100.0000', '20')).toBe(true);
    expect(isWithinPriceBand('120.0001', '100.0000', '20')).toBe(false);
    expect(isWithinPriceBand('79.9999', '100.0000', '20')).toBe(false);
    expect(isWithinPriceBand('1.0000', '0.5000', '100')).toBe(true);
  });
});

describe('cost basis', () => {
  it('takes the exact remainder on the final share', () => {
    const invested = '999.9999';
    const quantity = 3;

    const first = costBasisForSale({ investedAmount: invested, quantity, sellQuantity: 1 });
    const second = costBasisForSale({ investedAmount: invested, quantity, sellQuantity: 1 });
    const last = costBasisForSale({ investedAmount: invested, quantity, sellQuantity: 1 });

    // Sold one by one the pro-rata value is 333.3333 each, which would leave
    // 0.0000 residue… except the last sale releases the whole remainder.
    expect(first.toFixed(4)).toBe('333.3333');
    expect(second.toFixed(4)).toBe('333.3333');
    expect(last.toFixed(4)).toBe('333.3333');
    expect(first.plus(second).plus(last).toFixed(4)).toBe(invested);
  });

  it('never leaves a rounding residue for 1000 over 3 shares', () => {
    const invested = '1000.0000';
    const first = costBasisForSale({ investedAmount: invested, quantity: 3, sellQuantity: 1 });
    const second = costBasisForSale({ investedAmount: invested, quantity: 3, sellQuantity: 1 });
    const rest = new Decimal(invested).minus(first).minus(second);

    expect(first.toFixed(4)).toBe('333.3333');
    expect(second.toFixed(4)).toBe('333.3333');
    expect(rest.toFixed(4)).toBe('333.3334');

    // The final sale of everything is exactly the remaining invested amount.
    expect(
      costBasisForSale({ investedAmount: '1333.3333', quantity: 4, sellQuantity: 4 }).toFixed(4),
    ).toBe('1333.3333');
  });

  it('allocates buy charges with the same pro-rata rule', () => {
    expect(
      buyChargesForSale({ buyChargesBasis: '142.2200', quantity: 100, sellQuantity: 25 }).toFixed(
        4,
      ),
    ).toBe('35.5550');
    expect(
      buyChargesForSale({ buyChargesBasis: '142.2200', quantity: 100, sellQuantity: 100 }).toFixed(
        4,
      ),
    ).toBe('142.2200');
    expect(
      buyChargesForSale({ buyChargesBasis: '0.0000', quantity: 0, sellQuantity: 0 }).toFixed(4),
    ).toBe('0.0000');
  });

  it('derives the average price with HALF_UP at 4dp', () => {
    expect(averagePrice({ investedAmount: '2100.0000', quantity: 20 })).toBe('105.0000');
    expect(averagePrice({ investedAmount: '1000.0000', quantity: 3 })).toBe('333.3333');
    expect(averagePrice({ investedAmount: '0.0000', quantity: 0 })).toBe('0.0000');
  });
});
