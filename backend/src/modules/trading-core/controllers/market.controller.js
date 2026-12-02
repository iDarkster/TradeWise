import * as instruments from '../repositories/instrument.repository.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { sendMarketSuccess } from '../services/marketData/marketMeta.js';
import { getMarketStatus } from '../services/marketData/marketClock.service.js';
import { getQuote, getQuotes } from '../services/marketData/quote.service.js';
import { getChart } from '../services/marketData/chart.service.js';
import { getDailyHistory, getSparklines } from '../services/marketData/history.service.js';
import { searchInstruments } from '../services/marketData/search.service.js';
import { getMovers } from '../services/marketData/movers.service.js';
import { getSectors } from '../services/marketData/sector.service.js';
import { getStockList } from '../services/marketData/stocks.service.js';
import {
  getIndexBySymbol,
  getInstrumentBySymbol,
  getInstrumentDetails,
} from '../services/marketData/instrument.service.js';

/** Schedule status, overridden by a fresh NIFTY 50 provider state when available. */
async function resolveMarketStatus() {
  const base = getMarketStatus();
  try {
    const nifty = await instruments.findBySymbol('NSE', 'NIFTY50');
    if (!nifty) return base;
    const quote = await getQuote(nifty.id);
    return getMarketStatus({
      providerQuote: { marketState: quote.marketState, providerTime: quote.asOf },
    });
  } catch {
    return base;
  }
}

export const getStatusHandler = asyncHandler(async (_req, res) => {
  const status = await resolveMarketStatus();
  return sendMarketSuccess(res, status);
});

export const getIndicesHandler = asyncHandler(async (_req, res) => {
  const rows = await instruments.listIndices();
  const data = rows.length ? await getQuotes(rows.map((row) => row.id)) : [];
  const newest = data.reduce((latest, quote) => (quote.asOf > latest ? quote.asOf : latest), '');
  const status = getMarketStatus();

  return sendMarketSuccess(res, data, {
    asOf: newest || null,
    marketState: status.state,
  });
});

export const searchHandler = asyncHandler(async (req, res) => {
  const data = await searchInstruments(req.query);
  return sendMarketSuccess(res, data, { count: data.length });
});

export const getMoversHandler = asyncHandler(async (req, res) => {
  const { data, meta } = await getMovers(req.query);
  return sendMarketSuccess(res, data, meta);
});

export const getSectorsHandler = asyncHandler(async (req, res) => {
  const { data, meta } = await getSectors(req.query);
  return sendMarketSuccess(res, data, meta);
});

export const getStocksHandler = asyncHandler(async (req, res) => {
  const { data, meta } = await getStockList(req.query);
  return sendMarketSuccess(res, data, meta);
});

export const getQuotesHandler = asyncHandler(async (req, res) => {
  const { ids, sparkline } = req.query;
  const data = await getQuotes(ids);

  const meta = { count: data.length };
  if (sparkline && data.length > 0) {
    meta.sparklines = await getSparklines(
      data.map((quote) => quote.instrumentId),
      30,
    );
  }

  return sendMarketSuccess(res, data, meta);
});

export const getIndexBySymbolHandler = asyncHandler(async (req, res) => {
  const data = await getIndexBySymbol(req.params.symbol);
  return sendMarketSuccess(res, data);
});

export const getBySymbolHandler = asyncHandler(async (req, res) => {
  const data = await getInstrumentBySymbol(req.params.exchange, req.params.symbol);
  return sendMarketSuccess(res, data);
});

export const getInstrumentHandler = asyncHandler(async (req, res) => {
  const data = await getInstrumentDetails(req.params.id);
  return sendMarketSuccess(res, data);
});

export const getInstrumentQuoteHandler = asyncHandler(async (req, res) => {
  const data = await getQuote(req.params.id);
  return sendMarketSuccess(res, data);
});

export const getChartHandler = asyncHandler(async (req, res) => {
  const data = await getChart(req.params.id, req.query.range);
  return sendMarketSuccess(res, data, { range: data.range });
});

export const getHistoryHandler = asyncHandler(async (req, res) => {
  const { from, to } = req.query;
  const data = await getDailyHistory(req.params.id, from, to);
  return sendMarketSuccess(res, data, { from, to });
});
