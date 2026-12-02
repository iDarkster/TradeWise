/** Query-key factory for charge schedules and estimates. */
export const chargeKeys = {
  all: ['charges'],
  schedule: () => ['charges', 'schedule'],
  estimate: (params = {}) => [
    'charges',
    'estimate',
    params.instrumentId ?? '',
    params.side ?? '',
    params.quantity ?? '',
    params.price ?? 'market',
  ],
};
