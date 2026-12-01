import { getOrderDetail } from '../services/trading/adminOrderDetail.service.js';
import * as adminTrading from '../services/trading/adminTrading.service.js';
import { updateTradingConfig } from '../services/trading/tradingConfig.service.js';
import { sendSuccess } from '../utils/apiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const listOrdersHandler = asyncHandler(async (req, res) => {
  const { data, meta } = await adminTrading.listAllOrders({ query: req.query });
  return sendSuccess(res, data, { meta });
});

export const orderDetailHandler = asyncHandler(async (req, res) => {
  const data = await getOrderDetail(req.params.id);
  return sendSuccess(res, data);
});

export const listTradesHandler = asyncHandler(async (req, res) => {
  const { data, meta } = await adminTrading.listTrades({ query: req.query });
  return sendSuccess(res, data, { meta });
});

export const statsHandler = asyncHandler(async (_req, res) => {
  const data = await adminTrading.getTradingStats();
  return sendSuccess(res, data);
});

export const getConfigHandler = asyncHandler(async (_req, res) => {
  const data = await adminTrading.getConfig();
  return sendSuccess(res, data);
});

export const updateConfigHandler = asyncHandler(async (req, res) => {
  const data = await updateTradingConfig({ adminId: req.user.id, input: req.body });
  return sendSuccess(res, data);
});

export const matchHandler = asyncHandler(async (_req, res) => {
  const data = await adminTrading.runMatchingNow();
  return sendSuccess(res, data);
});

export const reconcileHandler = asyncHandler(async (_req, res) => {
  const data = await adminTrading.runReconciliationNow();
  return sendSuccess(res, data);
});
