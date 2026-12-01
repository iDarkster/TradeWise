/** Portfolio history, trading analytics and learning analytics (Module 10). */
export const ANALYTICS_TIMEZONE = 'Asia/Kolkata';

/** Reconstruction never looks further back than this many days. */
export const MAX_BACKFILL_DAYS = 400;

/** Incomplete days this recent are recomputed when a late close arrives. */
export const REPAIR_WINDOW_DAYS = 14;

/** Range → calendar days. `null` means "since the first snapshot". */
export const RANGES = Object.freeze({
  '1W': 7,
  '1M': 30,
  '3M': 90,
  '6M': 180,
  '1Y': 365,
  ALL: null,
});

export const HISTORY_RANGES = Object.freeze(Object.keys(RANGES));

/** Trading analytics has no 1W range. */
export const TRADING_RANGES = Object.freeze(['1M', '3M', '6M', '1Y', 'ALL']);
export const LEARNING_RANGES = TRADING_RANGES;

export const DEFAULT_HISTORY_RANGE = '1M';
export const DEFAULT_TRADING_RANGE = '3M';
export const DEFAULT_LEARNING_RANGE = '3M';

export const ACTIVITY_CALENDAR_DAYS = 84;
export const QUIZ_TREND_LIMIT = 20;
export const INSIGHTS_MAX = 5;

/** Sample sizes used by the activity summary and the insight rules. */
export const MIN_CLOSED_POSITIONS_FOR_WIN_RATE = 5;
export const MIN_ATTEMPTS_FOR_IMPROVEMENT = 6;
export const IMPROVEMENT_WINDOW = 5;
export const IMPROVEMENT_THRESHOLD = 5;

export const ANALYTICS_DATA_NOTICE =
  'Daily values are reconstructed from your TradeWise ledger and daily closing prices. Days without a price are valued at cost.';

export const ANALYTICS_READ_LIMIT_PER_MINUTE = 120;
export const ANALYTICS_EXPORT_LIMIT_PER_MINUTE = 10;

/** Nightly snapshot job: 00:20 IST. */
export const SNAPSHOT_JOB_CRON = '20 0 * * *';
export const SNAPSHOT_BATCH_SIZE = 200;
