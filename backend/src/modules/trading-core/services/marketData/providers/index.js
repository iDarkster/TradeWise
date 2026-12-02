import { env } from '../../../config/tradingConfig.js';
import MockProvider from './mockProvider.js';
import YahooFinanceProvider from './yahooFinanceProvider.js';

let instance = null;

function createProvider(name) {
  if (name === 'mock') return new MockProvider();
  return new YahooFinanceProvider();
}

/** Returns the configured singleton provider. */
export function getMarketDataProvider() {
  if (!instance) instance = createProvider(env.MARKET_DATA_PROVIDER);
  return instance;
}

/** Test hook: inject a stub provider. */
export function setMarketDataProvider(provider) {
  instance = provider;
}

export function resetMarketDataProvider() {
  instance = null;
}
