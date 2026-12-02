import { logger } from '../../config/logger.js';
import * as instruments from '../../repositories/instrument.repository.js';
import { getMarketDataProvider } from './providers/index.js';

/**
 * Fills only the profile fields the provider actually returns. Never invents
 * names, sectors, websites or logos.
 */
export async function syncInstrumentProfile(instrument) {
  // Indices have no company profile at the fundamentals endpoint.
  if (instrument.instrument_type === 'index') return false;

  const provider = getMarketDataProvider();
  try {
    const profile = await provider.getProfile(instrument.provider_symbol);
    if (!profile) return null;
    const updated = await instruments.applyProfile(instrument.id, profile);
    return updated;
  } catch (error) {
    logger.warn(
      { err: error, instrumentId: instrument.id, symbol: instrument.symbol },
      'Instrument profile sync failed',
    );
    return null;
  }
}
