/**
 * Market display constants shared by the market pages. The notice mirrors the
 * server's `MARKET_DATA_NOTICE` in `server/src/services/marketData/marketMeta.js`;
 * the API envelope keeps `meta` server-side, so the text is repeated here for
 * display next to prices.
 */
export const MARKET_DATA_NOTICE =
  'Market data is sourced from an unofficial third-party provider, may be delayed, and is for educational use only.';

/** Range ids match the API exactly; labels are display-only. */
export const CHART_RANGES = [
  { id: '1D', label: '1D' },
  { id: '1W', label: '1W' },
  { id: '1M', label: '1M' },
  { id: '3M', label: '3M' },
  { id: '6M', label: '6M' },
  { id: '1Y', label: '1Y' },
  { id: '3Y', label: '3Y' },
  { id: '5Y', label: '5Y' },
  { id: 'ALL', label: 'All' },
];

export const MARKET_STATE_LABEL = {
  open: 'Market open',
  pre: 'Pre-open',
  closed: 'Market closed',
  post: 'Market closed',
  unknown: 'Market state unavailable',
};
