import { describe, expect, it } from 'vitest';
import { formatAsOf, formatPrice, formatVolume } from './format.js';

describe('formatPrice', () => {
  it('uses Indian grouping, two decimals and the rupee symbol for equities', () => {
    expect(formatPrice('1234567.5')).toBe('₹12,34,567.50');
    expect(formatPrice('1377.5000', { currency: 'INR' })).toBe('₹1,377.50');
  });

  it('omits the currency for index levels', () => {
    expect(formatPrice('25800.6000', { showCurrency: false })).toBe('25,800.60');
  });

  it('handles missing values', () => {
    expect(formatPrice(null)).toBe('—');
    expect(formatPrice('')).toBe('—');
  });
});

describe('formatVolume', () => {
  it('uses Indian lakh/crore compaction', () => {
    expect(formatVolume(1240000)).toBe('12.4L');
    expect(formatVolume(12000000)).toBe('1.2Cr');
    expect(formatVolume('85400')).toBe('85.4K');
    expect(formatVolume(999)).toBe('999');
    expect(formatVolume(null)).toBe('—');
  });
});

describe('formatAsOf', () => {
  it('renders IST time and a short date', () => {
    expect(formatAsOf('2026-11-21T10:00:00.000Z')).toBe('As of 15:30 IST, 21 Nov');
  });

  it('renders an em dash for unusable input', () => {
    expect(formatAsOf(null)).toBe('—');
    expect(formatAsOf('not-a-date')).toBe('—');
  });
});
