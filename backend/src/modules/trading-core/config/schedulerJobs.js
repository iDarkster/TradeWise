export const SCHEDULER_JOBS = Object.freeze([
  {
    name: 'market-quotes',
    expectedIntervalSeconds: 60,
    description: 'Refreshes quotes for active instruments.',
  },
  {
    name: 'market-history',
    expectedIntervalSeconds: 86400,
    description: 'Syncs daily price history after the market closes.',
  },
  {
    name: 'market-profiles',
    expectedIntervalSeconds: 604800,
    description: 'Refreshes company profiles weekly.',
  },
  {
    name: 'trading-matching',
    expectedIntervalSeconds: 30,
    description: 'Matches pending limit/market orders against current quotes.',
  },
  {
    name: 'trading-expiry',
    expectedIntervalSeconds: 300,
    description: 'Expires stale pending orders and releases reserved funds/shares.',
  },
  {
    name: 'outbox-retention',
    expectedIntervalSeconds: 86400,
    description: 'Prunes aged processed and unprocessed outbox events.',
  },
]);

export const SCHEDULER_JOB_BY_NAME = Object.freeze(
  Object.fromEntries(SCHEDULER_JOBS.map((job) => [job.name, job])),
);