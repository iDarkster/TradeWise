import { CHARGES_DISCLAIMER } from '../config/charges.js';
import * as instruments from '../repositories/instrument.repository.js';
import { AppError } from '../utils/AppError.js';
import { toMoneyString } from '../utils/money.js';
import { computeCharges } from './chargeSchedule.service.js';
import { getTradablePrice } from './marketData/quote.service.js';

/**
 * Builds the public charge estimate. The instrument must be an active,
 * tradable equity; when the client omits a price the market-data module
 * provides one (and never a guess — an unavailable quote is a 503).
 */
export async function estimateCharges({ instrumentId, side, quantity, price }) {
  const instrument = await instruments.findById(instrumentId);

  if (!instrument || !instrument.is_active) {
    throw AppError.notFound('Instrument not found', undefined, 'INSTRUMENT_NOT_FOUND');
  }
  if (instrument.instrument_type !== 'equity' || !instrument.is_tradable) {
    throw AppError.conflict(
      'This instrument cannot be traded on TradeWise.',
      undefined,
      'INSTRUMENT_NOT_TRADABLE',
    );
  }

  let priceValue = price;
  let priceSource = 'provided';
  let priceAsOf;
  let isStale;
  let marketState;

  if (priceValue === undefined || priceValue === null) {
    const facts = await getTradablePrice(instrument.id);
    priceValue = facts.price;
    priceSource = 'market';
    priceAsOf = facts.asOf;
    isStale = facts.isStale;
    marketState = facts.marketState;
  }

  const computed = await computeCharges({ side, quantity, price: priceValue });

  return {
    instrument: {
      id: instrument.id,
      symbol: instrument.symbol,
      exchange: instrument.exchange,
      name: instrument.name ?? instrument.symbol,
      logoUrl: instrument.logo_url ?? null,
    },
    side,
    quantity,
    price: toMoneyString(priceValue),
    priceSource,
    ...(priceAsOf ? { priceAsOf } : {}),
    ...(isStale !== undefined ? { isStale } : {}),
    ...(marketState ? { marketState } : {}),
    turnover: computed.turnover,
    charges: computed.charges,
    gstBase: computed.gstBase,
    totalCharges: computed.totalCharges,
    ...(computed.netPayable !== undefined
      ? { netPayable: computed.netPayable }
      : { netProceeds: computed.netProceeds }),
    schedule: computed.schedule,
    warnings: computed.warnings,
    disclaimer: CHARGES_DISCLAIMER,
  };
}
