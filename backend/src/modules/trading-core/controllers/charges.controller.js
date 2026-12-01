import { estimateCharges } from '../services/chargeEstimate.service.js';
import { getActiveSchedule } from '../services/chargeSchedule.service.js';
import { sendSuccess } from '../utils/apiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const getChargeScheduleHandler = asyncHandler(async (_req, res) => {
  const data = await getActiveSchedule();
  return sendSuccess(res, data);
});

export const estimateChargesHandler = asyncHandler(async (req, res) => {
  const data = await estimateCharges(req.body);
  return sendSuccess(res, data);
});
