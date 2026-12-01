import {
  getTradingConfig,
  toTradingConfigView,
} from '../services/trading/tradingConfig.service.js';
import { sendSuccess } from '../utils/apiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';

/**
 * The trading rules the client needs to validate a form locally. Only the
 * public fields of trading_config are exposed — nothing admin-only.
 */
export const tradingConfigHandler = asyncHandler(async (req, res) => {
  const data = toTradingConfigView(await getTradingConfig());
  return sendSuccess(res, data);
});
