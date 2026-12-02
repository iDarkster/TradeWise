import { env } from '../config/tradingConfig.js';
import * as instruments from '../repositories/instrument.repository.js';
import * as quotes from '../repositories/quote.repository.js';
import * as syncLog from '../repositories/syncLog.repository.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { sendMarketSuccess } from '../services/marketData/marketMeta.js';
import { getMarketDataProvider } from '../services/marketData/providers/index.js';
import {
  createInstrument,
  listInstrumentsAdmin,
  updateInstrument,
} from '../services/marketData/instrument.service.js';
import { runAdminRefresh } from '../services/marketData/marketSync.service.js';

export const listInstrumentsHandler = asyncHandler(async (req, res) => {
  const { data, meta } = await listInstrumentsAdmin(req.query);
  return sendMarketSuccess(res, data, meta);
});

export const createInstrumentHandler = asyncHandler(async (req, res) => {
  const { instrument, sync } = await createInstrument(req.body);
  return sendMarketSuccess(res, { instrument, sync }, {}, { status: 201 });
});

export const updateInstrumentHandler = asyncHandler(async (req, res) => {
  const instrument = await updateInstrument(req.params.id, req.body);
  return sendMarketSuccess(res, instrument);
});

export const refreshHandler = asyncHandler(async (req, res) => {
  const result = await runAdminRefresh(req.body);
  return sendMarketSuccess(res, result);
});

export const marketStatusHandler = asyncHandler(async (_req, res) => {
  const [counts, latestRuns, recentErrors, instrumentCount] = await Promise.all([
    quotes.statusCounts({ staleAfterSeconds: env.QUOTE_STALE_AFTER_SECONDS }),
    syncLog.latestPerJob(),
    syncLog.recentErrors(5),
    instruments.countAll(),
  ]);

  return sendMarketSuccess(res, {
    provider: getMarketDataProvider().name,
    schedulerEnabled: env.ENABLE_SCHEDULER,
    instruments: instrumentCount,
    quotes: counts,
    lastRuns: latestRuns,
    recentErrors,
  });
});
