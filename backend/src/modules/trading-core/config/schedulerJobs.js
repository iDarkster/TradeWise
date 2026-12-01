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
]);

export const SCHEDULER_JOB_BY_NAME = Object.freeze(
  Object.fromEntries(SCHEDULER_JOBS.map((job) => [job.name, job])),
);