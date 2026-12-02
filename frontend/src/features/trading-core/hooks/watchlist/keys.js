/** Query-key factory so list, item and membership caches invalidate precisely. */
export const watchlistKeys = {
  all: ['watchlists'],
  lists: () => ['watchlists', 'list'],
  itemsBase: (watchlistId) => ['watchlists', 'items', watchlistId ?? ''],
  items: (watchlistId, params = {}) => [
    ...watchlistKeys.itemsBase(watchlistId),
    params.sort ?? 'addedAt',
    params.order ?? 'desc',
  ],
  memberships: () => ['watchlists', 'membership'],
  membership: (instrumentIds = []) => [
    ...watchlistKeys.memberships(),
    [...instrumentIds].filter(Boolean).sort(),
  ],
};
