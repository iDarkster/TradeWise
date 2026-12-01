import { describe, expect, it } from 'vitest';
import { add, mul, round, sub, toMoneyString, toString } from '../../src/modules/trading-core/utils/money.js';

describe('money helpers', () => {
  it('adds decimals without float drift (0.1 + 0.2 = 0.3000)', () => {
    expect(toMoneyString(add('0.1', '0.2'))).toBe('0.3000');
    expect(add(0.1, 0.2).toNumber()).toBe(0.3);
  });

  it('subtracts', () => {
    expect(toMoneyString(sub('100.5', '0.25'))).toBe('100.2500');
  });

  it('multiplies quantity by price', () => {
    expect(toMoneyString(mul('1250.75', 3))).toBe('3752.2500');
  });

  it('rounds half-up to 4 decimal places by default', () => {
    expect(toString('1.23455')).toBe('1.2346');
    expect(toString('1.23454')).toBe('1.2345');
    expect(toString(2)).toBe('2.0000');
  });

  it('supports explicit decimal places', () => {
    expect(toMoneyString('10.005', 2)).toBe('10.01');
    expect(round('9.99999').toFixed(4)).toBe('10.0000');
  });

  it('rejects empty values instead of silently treating them as zero', () => {
    expect(() => add(null, 1)).toThrow(TypeError);
  });
});
