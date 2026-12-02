import { describe, it, expect } from 'vitest';
import { loadTradingConfig } from '../../src/modules/trading-core/config/tradingConfig.js';

describe('trading config production guard', () => {
  it('refuses mock in production', () => {
    expect(() =>
      loadTradingConfig({ NODE_ENV: 'production', MARKET_DATA_PROVIDER: 'mock' }),
    ).toThrow();
  });

  it('refuses fixture (alias of mock) in production', () => {
    expect(() =>
      loadTradingConfig({ NODE_ENV: 'production', MARKET_DATA_PROVIDER: 'fixture' }),
    ).toThrow();
  });

  it('accepts yahoo in production', () => {
    const cfg = loadTradingConfig({ NODE_ENV: 'production', MARKET_DATA_PROVIDER: 'yahoo' });
    expect(cfg.MARKET_DATA_PROVIDER).toBe('yahoo');
  });

  it('refuses an unknown provider', () => {
    expect(() =>
      loadTradingConfig({ NODE_ENV: 'development', MARKET_DATA_PROVIDER: 'bogus' }),
    ).toThrow();
  });
});