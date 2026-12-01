import * as portfolioService from '../services/trading/portfolio.service.js';
import { sendSuccess } from '../utils/apiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const listHoldingsHandler = asyncHandler(async (req, res) => {
  const { data, meta } = await portfolioService.listHoldings({
    userId: req.user.id,
    sort: req.query.sort,
    order: req.query.order,
  });
  return sendSuccess(res, data, { meta });
});

export const holdingByInstrumentHandler = asyncHandler(async (req, res) => {
  const data = await portfolioService.getHoldingForInstrument({
    userId: req.user.id,
    instrumentId: req.params.instrumentId,
  });
  return sendSuccess(res, data);
});

export const portfolioSummaryHandler = asyncHandler(async (req, res) => {
  const data = await portfolioService.getPortfolioSummary(req.user.id);
  return sendSuccess(res, data);
});

export const portfolioAnalysisHandler = asyncHandler(async (req, res) => {
  const data = await portfolioService.getPortfolioAnalysis(req.user.id);
  return sendSuccess(res, data);
});

export const portfolioAllocationHandler = asyncHandler(async (req, res) => {
  const data = await portfolioService.getAllocation(req.user.id);
  return sendSuccess(res, data);
});
