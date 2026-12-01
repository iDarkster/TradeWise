/**
 * Wallet configuration. Everything money-related lives here so the trading
 * module and the admin API share one set of limits.
 */
export const WALLET_CURRENCY = 'INR';

/** platform_settings key holding the starting balance for new accounts. */
export const INITIAL_BALANCE_SETTING_KEY = 'initial_virtual_balance';

/** Used only when the setting row is somehow missing. */
export const DEFAULT_INITIAL_BALANCE = { amount: '1000000.0000', currency: 'INR' };

/** Largest amount an admin may move in one adjustment. */
export const ADMIN_ADJUSTMENT_MAX_AMOUNT = '10000000.0000';

/** Largest starting balance an admin may configure. */
export const INITIAL_BALANCE_MAX_AMOUNT = '100000000.0000';

/** NUMERIC(18,4): 14 integer digits, 4 decimal places. */
export const MAX_AMOUNT_INTEGER_DIGITS = 14;
export const MAX_AMOUNT_DECIMAL_PLACES = 4;

/**
 * Ledger entry types. Adding a value requires a migration (see
 * 1795350000100_create-wallets.sql).
 */
export const WALLET_ENTRY_TYPES = Object.freeze([
  'INITIAL_CREDIT',
  'ADMIN_CREDIT',
  'ADMIN_DEBIT',
  'ORDER_RESERVE',
  'ORDER_RELEASE',
  'BUY_SETTLEMENT',
  'SELL_SETTLEMENT',
]);

export const TRANSACTIONS_DEFAULT_PAGE_SIZE = 20;
export const TRANSACTIONS_MAX_PAGE_SIZE = 50;

/** A user cannot page through more than five years of history at once. */
export const TRANSACTIONS_MAX_RANGE_YEARS = 5;

/** The admin wallet page shows the 10 most recent entries next to the balances. */
export const ADMIN_WALLET_RECENT_ENTRIES = 10;
