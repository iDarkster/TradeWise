/**
 * Outbox retention constants (Module 12 contract, see
 * docs/trading-core/DATABASE.md).
 *
 * The trading engine writes ORDER_* events into `outbox_events` inside the
 * order transaction. No consumer ships with this phase; these constants bound
 * the table so a future consumer has a documented retention policy.
 */
export const OUTBOX_RETENTION_DAYS = 30;
export const OUTBOX_UNPROCESSED_RETENTION_DAYS = 90;
export const OUTBOX_MAX_ATTEMPTS = 5;
export const OUTBOX_BATCH_SIZE = 100;
