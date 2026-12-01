import { describe, expect, it } from 'vitest';
import Decimal from 'decimal.js';
import { calculateCharges } from '../../src/modules/trading-core/domain/charges/calculator.js';
import { validateRuleSet } from '../../src/modules/trading-core/domain/charges/ruleValidation.js';
import { assertPositiveDecimal } from '../../src/modules/trading-core/services/trading/tradingConfig.service.js';

/**
 * decimal.js reports `new Decimal('-0').isPositive() === true` and
 * `isNegative() === true`, so every money/quantity guard must compare against
 * zero explicitly. These tests pin the fixed sites.
 */
describe('decimal sign guards', () => {
  it('documents the decimal.js signed-zero behaviour the guards avoid', () => {
    expect(new Decimal(0).isPositive()).toBe(true);
    expect(new Decimal('-0').isNegative()).toBe(true);
    expect(new Decimal('-0').isZero()).toBe(true);
  });

  it('rejects a negative-zero price in the charge calculator', () => {
    expect(() =>
      calculateCharges({ side: 'BUY', price: '-0', quantity: 1, rules: [] }),
    ).toThrowError(expect.objectContaining({ code: 'VALIDATION_ERROR' }));
  });

  it('still accepts a genuinely positive minimum price', () => {
    const result = calculateCharges({ side: 'BUY', price: '0.0100', quantity: 1, rules: [] });
    expect(result.turnover).toBe('0.0100');
  });

  it('rejects a negative-zero trading-config amount', () => {
    expect(() => assertPositiveDecimal('-0', 'priceBandPercent')).toThrowError(
      expect.objectContaining({ code: 'VALIDATION_ERROR' }),
    );
  });

  it('keeps a zero percentage rate legal', () => {
    const rules = validateRuleSet([
      {
        componentCode: 'BROKERAGE',
        label: 'Brokerage',
        side: 'BOTH',
        calcType: 'PERCENT',
        rate: '0',
        displayOrder: 1,
      },
    ]);
    expect(rules[0].rate).toBe('0.00000000');
  });
});
