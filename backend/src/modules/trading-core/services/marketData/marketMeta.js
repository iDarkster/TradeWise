import { sendSuccess } from '../../utils/apiResponse.js';

export const MARKET_DATA_NOTICE =
  'Market data is sourced from an unofficial third-party provider, may be delayed, and is for educational use only.';

/** Every market response carries the same disclaimer in meta. */
export function sendMarketSuccess(res, data, meta = {}, { status = 200 } = {}) {
  return sendSuccess(res, data, {
    status,
    meta: { dataNotice: MARKET_DATA_NOTICE, ...meta },
  });
}
