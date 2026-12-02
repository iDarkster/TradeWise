import * as positionService from '../services/trading/position.service.js';
import { sendSuccess } from '../utils/apiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const listPositionsHandler = asyncHandler(async (req, res) => {
  const { data, meta } = await positionService.listPositions({
    userId: req.user.id,
    query: req.query,
  });
  return sendSuccess(res, data, { meta });
});

export const positionsSummaryHandler = asyncHandler(async (req, res) => {
  const data = await positionService.getPositionsSummary(req.user.id);
  return sendSuccess(res, data);
});

export const getPositionHandler = asyncHandler(async (req, res) => {
  const data = await positionService.getPosition({
    userId: req.user.id,
    positionId: req.params.id,
  });
  return sendSuccess(res, data);
});
