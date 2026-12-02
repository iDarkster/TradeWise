import { getInitialBalance, updateInitialBalance } from '../services/platformSettings.service.js';
import * as walletService from '../services/wallet.service.js';
import { reconcileWallets } from '../services/walletReconciliation.service.js';
import { AppError } from '../utils/AppError.js';
import { sendSuccess } from '../utils/apiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const getUserWalletHandler = asyncHandler(async (req, res) => {
  const data = await walletService.getWalletForAdmin(req.params.id);
  return sendSuccess(res, data);
});

export const getUserWalletTransactionsHandler = asyncHandler(async (req, res) => {
  const { data, meta } = await walletService.listTransactionsForAdmin(req.params.id, req.query);
  return sendSuccess(res, data, { meta });
});

export const adjustWalletHandler = asyncHandler(async (req, res) => {
  const headerKey = req.get('idempotency-key');
  const bodyKey = req.body.idempotencyKey;
  if (headerKey && bodyKey && headerKey.trim() !== bodyKey.trim()) {
    throw AppError.badRequest(
      'The Idempotency-Key header and body idempotencyKey must match',
      undefined,
      'VALIDATION_ERROR',
    );
  }

  const result = await walletService.adjustWallet({
    adminId: req.user.id,
    userId: req.params.id,
    direction: req.body.direction,
    amount: req.body.amount,
    reason: req.body.reason,
    idempotencyKey: bodyKey ?? headerKey,
  });

  return sendSuccess(res, result);
});

export const getInitialBalanceHandler = asyncHandler(async (_req, res) => {
  const data = await getInitialBalance();
  return sendSuccess(res, data);
});

export const updateInitialBalanceHandler = asyncHandler(async (req, res) => {
  const data = await updateInitialBalance({ adminId: req.user.id, amount: req.body.amount });
  return sendSuccess(res, data);
});

export const reconcileHandler = asyncHandler(async (_req, res) => {
  const data = await reconcileWallets();
  return sendSuccess(res, data);
});
