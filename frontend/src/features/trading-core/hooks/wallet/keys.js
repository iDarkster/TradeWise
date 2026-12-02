/** Query-key factory for wallet balance and ledger transactions. */
export const walletKeys = {
  all: ['wallet'],
  summary: () => ['wallet', 'summary'],
  transactions: (params = {}) => [
    'wallet',
    'transactions',
    params.types ?? '',
    params.from ?? '',
    params.to ?? '',
    params.order ?? 'desc',
    params.page ?? 1,
    params.pageSize ?? 20,
  ],
};
