import { describe, expect, it } from 'vitest';
import {
  addDecimal,
  compareDecimal,
  fromScaled,
  multiplyByInteger,
  subtractDecimal,
  toScaled,
} from './decimal.js';

describe('decimal helpers', () => {
  it('parses and rounds decimal strings without binary floats', () => {
    expect(fromScaled(toScaled('12.3456'), 2)).toBe('12.35');
    expect(fromScaled(toScaled('0.1') + toScaled('0.2'))).toBe('0.3000');
  });

  it('compares decimals exactly', () => {
    expect(compareDecimal('1000.0000', '1000')).toBe(0);
    expect(compareDecimal('2', '10')).toBe(-1);
    expect(compareDecimal('abc', '1')).toBeNull();
  });

  it('adds, subtracts and multiplies by integer', () => {
    expect(addDecimal('0.1', '0.2')).toBe('0.3000');
    expect(subtractDecimal('100.5', '0.5')).toBe('100.0000');
    expect(multiplyByInteger('1369.1000', 100)).toBe('136910.0000');
  });
});
