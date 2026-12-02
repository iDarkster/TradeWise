/** Query-key factories so every trading surface can invalidate precisely. */
export const tradingKeys = {
  all: ['trading'],
  config: () => ['trading', 'config'],
  preview: (params = {}) => [
    'trading',
    'preview',
    params.instrumentId ?? '',
    params.side ?? '',
    params.orderType ?? '',
    params.quantity ?? '',
    params.limitPrice ?? 'MARKET',
  ],
};

export const orderKeys = {
  all: ['orders'],
  lists: () => ['orders', 'list'],
  list: (params = {}) => [
    'orders',
    'list',
    Array.isArray(params.status) ? params.status.join(',') : (params.status ?? ''),
    params.side ?? '',
    params.instrumentId ?? '',
    params.from ?? '',
    params.to ?? '',
    params.page ?? 1,
    params.pageSize ?? 20,
  ],
  detail: (id) => ['orders', 'detail', id ?? ''],
  pendingCount: () => ['orders', 'pending-count'],
};

export const portfolioKeys = {
  all: ['portfolio'],
  holdings: (params = {}) => [
    'portfolio',
    'holdings',
    params.sort ?? 'currentValue',
    params.order ?? 'desc',
  ],
  holding: (instrumentId) => ['portfolio', 'holding', instrumentId ?? ''],
  summary: () => ['portfolio', 'summary'],
  analysis: () => ['portfolio', 'analysis'],
  allocation: () => ['portfolio', 'allocation'],
};

export const positionKeys = {
  all: ['positions'],
  lists: () => ['positions', 'list'],
  list: (params = {}) => [
    'positions',
    'list',
    params.status ?? 'open',
    params.instrumentId ?? '',
    params.from ?? '',
    params.to ?? '',
    params.sort ?? '',
    params.order ?? 'desc',
    params.page ?? 1,
    params.pageSize ?? 20,
  ],
  detail: (id) => ['positions', 'detail', id ?? ''],
  summary: () => ['positions', 'summary'],
};

export const tradeKeys = {
  all: ['trades'],
  lists: () => ['trades', 'list'],
  list: (params = {}) => [
    'trades',
    'list',
    params.side ?? '',
    params.instrumentId ?? '',
    params.from ?? '',
    params.to ?? '',
    params.page ?? 1,
    params.pageSize ?? 20,
  ],
};
