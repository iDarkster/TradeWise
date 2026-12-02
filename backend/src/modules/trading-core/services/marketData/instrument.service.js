import { logger } from '../../config/logger.js';
import * as instruments from '../../repositories/instrument.repository.js';
import * as priceHistory from '../../repositories/priceHistory.repository.js';
import { AppError } from '../../utils/AppError.js';
import { getMarketDataProvider } from './providers/index.js';
import { getChart } from './chart.service.js';
import { refreshInstruments, getQuote } from './quote.service.js';
import { syncInstrumentProfile } from './profileSync.service.js';

function notFound() {
  return AppError.notFound('Instrument not found', undefined, 'INSTRUMENT_NOT_FOUND');
}

export function toInstrumentSummary(row) {
  return {
    instrumentId: row.id,
    id: row.id,
    exchange: row.exchange,
    symbol: row.symbol,
    providerSymbol: row.provider_symbol,
    name: row.name ?? row.symbol,
    instrumentType: row.instrument_type,
    sector: row.sector,
    industry: row.industry,
    currency: row.currency,
    logoUrl: row.logo_url ?? null,
    isActive: row.is_active,
    isTradable: row.is_tradable,
    profileSyncedAt: row.profile_synced_at,
  };
}

function toInstrumentDetails(row) {
  return {
    ...toInstrumentSummary(row),
    description: row.description,
    website: row.website,
    logoUrl: row.logo_url,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

const EMPTY_STATS = {
  fiftyTwoWeekHigh: null,
  fiftyTwoWeekLow: null,
  fiftyTwoWeekFrom: null,
  fiftyTwoWeekTo: null,
};

/**
 * 52-week stats come from price_history only. An instrument with no stored
 * history first gets the existing on-demand one-year chart sync (which upserts
 * daily candles), so the numbers are never estimated.
 */
async function loadStats(row) {
  const stored = await priceHistory.stats(row.id);
  if (stored) return stored;

  try {
    await getChart(row.id, '1Y');
  } catch (error) {
    logger.warn({ err: error, instrumentId: row.id }, '52-week history sync failed');
    return EMPTY_STATS;
  }

  return (await priceHistory.stats(row.id)) ?? EMPTY_STATS;
}

/** Public details: hides inactive instruments and never fails on quote issues. */
export async function getInstrumentDetails(instrumentId) {
  const row = await instruments.findById(instrumentId);
  if (!row || !row.is_active) throw notFound();

  let quote = null;
  let quoteError = null;
  try {
    quote = await getQuote(row.id);
  } catch (error) {
    quoteError = error.code ?? 'MARKET_DATA_UNAVAILABLE';
  }

  return { ...toInstrumentDetails(row), quote, quoteError, stats: await loadStats(row) };
}

export async function getInstrumentBySymbol(exchange, symbol) {
  const row = await instruments.findBySymbol(exchange, symbol);
  if (!row || !row.is_active) throw notFound();
  return getInstrumentDetails(row.id);
}

/**
 * Index detail by symbol alone (/indices/:symbol). Equities and inactive rows
 * are a 404 here: this endpoint is index-only by contract.
 */
export async function getIndexBySymbol(symbol) {
  const row = await instruments.findBySymbolAnyExchange(symbol);
  if (!row || !row.is_active || row.instrument_type !== 'index') throw notFound();
  return getInstrumentDetails(row.id);
}

export async function listInstrumentsAdmin(query) {
  const { rows, total } = await instruments.listAdmin({
    search: query.search || null,
    type: query.type ?? null,
    isActive: query.isActive,
    limit: query.pageSize,
    offset: (query.page - 1) * query.pageSize,
  });

  return {
    data: rows.map(toInstrumentSummary),
    meta: { page: query.page, pageSize: query.pageSize, total },
  };
}

function defaultProviderSymbol({ exchange, symbol, instrumentType, providerSymbol }) {
  if (providerSymbol) return providerSymbol;
  if (instrumentType === 'index') {
    throw AppError.badRequest(
      'providerSymbol is required for index instruments',
      undefined,
      'PROVIDER_SYMBOL_REQUIRED',
    );
  }
  return `${symbol}.${exchange === 'BSE' ? 'BO' : 'NS'}`;
}

/**
 * Admin flow: validate with the provider, insert, then enrich with profile,
 * first quote and one year of history. Enrichment failures are reported but do
 * not roll back the instrument row.
 */
export async function createInstrument(input) {
  const provider = getMarketDataProvider();
  const symbol = input.symbol.trim().toUpperCase();
  const providerSymbol = defaultProviderSymbol({ ...input, symbol });

  const existing = await instruments.findByProviderSymbol(providerSymbol);
  if (existing) {
    throw AppError.conflict(
      'An instrument with this provider symbol already exists.',
      undefined,
      'INSTRUMENT_ALREADY_EXISTS',
    );
  }

  const validation = await provider.validateSymbol(providerSymbol);
  if (!validation.valid) {
    throw new AppError('Symbol could not be validated with the market data provider', {
      statusCode: 422,
      code: 'SYMBOL_NOT_FOUND_AT_PROVIDER',
    });
  }

  let instrument;
  try {
    instrument = await instruments.create({
      exchange: input.exchange,
      symbol,
      providerSymbol,
      instrumentType: input.instrumentType,
    });
  } catch (error) {
    if (error.code === '23505') {
      throw AppError.conflict(
        'An instrument with this exchange/symbol already exists.',
        undefined,
        'INSTRUMENT_ALREADY_EXISTS',
      );
    }
    throw error;
  }

  const sync = { profile: false, quote: false, history: false };
  if (await syncInstrumentProfile(instrument)) sync.profile = true;

  const quoteOutcome = await refreshInstruments([instrument]);
  sync.quote = quoteOutcome.ok > 0;
  if (!sync.quote) {
    logger.warn({ instrumentId: instrument.id }, 'Initial quote fetch failed');
  }

  try {
    await getChart(instrument.id, '1Y');
    sync.history = true;
  } catch (error) {
    logger.warn({ err: error, instrumentId: instrument.id }, 'Initial history sync failed');
  }

  const refreshed = await instruments.findById(instrument.id);
  return { instrument: toInstrumentSummary(refreshed), sync };
}

export async function updateInstrument(instrumentId, patch) {
  const existing = await instruments.findById(instrumentId);
  if (!existing) throw notFound();

  if (patch.isTradable === true && existing.instrument_type === 'index') {
    throw AppError.conflict(
      'Index instruments cannot be made tradable.',
      undefined,
      'INDEX_CANNOT_BE_TRADABLE',
    );
  }

  const updated = await instruments.update(instrumentId, patch);
  return toInstrumentSummary(updated);
}
