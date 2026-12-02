import * as walletService from '../services/wallet.service.js';
import { sendSuccess } from '../utils/apiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const getWalletHandler = asyncHandler(async (req, res) => {
  const data = await walletService.getWalletSummary(req.user.id);
  return sendSuccess(res, data);
});

export const listTransactionsHandler = asyncHandler(async (req, res) => {
  const { data, meta } = await walletService.listTransactionsForUser(req.user.id, req.query);
  return sendSuccess(res, data, { meta });
});
