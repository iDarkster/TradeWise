import * as tradeService from '../services/trading/trade.service.js';
import { exportFilename, exportTrades } from '../services/trading/tradeExport.service.js';
import { sendSuccess } from '../utils/apiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const listTradesHandler = asyncHandler(async (req, res) => {
  const { data, meta } = await tradeService.listTrades({ userId: req.user.id, query: req.query });
  return sendSuccess(res, data, { meta });
});

export const getTradeHandler = asyncHandler(async (req, res) => {
  const data = await tradeService.getTrade({ userId: req.user.id, tradeId: req.params.id });
  return sendSuccess(res, data);
});

/**
 * CSV download: deliberately not the JSON envelope. Transport errors still go
 * through the standard JSON error handler.
 */
export const exportTradesHandler = asyncHandler(async (req, res) => {
  const { csv, truncated } = await exportTrades({ userId: req.user.id, query: req.query });

  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${exportFilename()}"`);
  res.setHeader('Cache-Control', 'no-store');
  if (truncated) res.setHeader('X-Export-Truncated', 'true');

  return res.send(csv);
});
