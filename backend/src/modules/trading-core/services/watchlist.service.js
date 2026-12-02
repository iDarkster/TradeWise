import { Decimal } from '../utils/money.js';
import { withTransaction } from '../db/pool.js';
import {
  DEFAULT_WATCHLIST_NAME,
  MAX_ITEMS_PER_WATCHLIST,
  MAX_WATCHLISTS_PER_USER,
} from '../config/watchlists.js';
import * as instruments from '../repositories/instrument.repository.js';
import * as watchlists from '../repositories/watchlist.repository.js';
import { AppError } from '../utils/AppError.js';
import { getQuotes } from './marketData/quote.service.js';
import { getSparklines } from './marketData/history.service.js';
import { MARKET_DATA_NOTICE } from './marketData/marketMeta.js';

/**
 * Watchlists never read or write wallets, orders, holdings or positions.
 *
 * Locking (documented for the README):
 *  - list creation and first-read default creation take a per-user
 *    pg_advisory_xact_lock ('watchlists:<user id>') so the 10-list limit and
 *    single-default rule serialise;
 *  - adding an item takes SELECT ... FOR UPDATE on that watchlist row so the
 *    50-item limit serialises per list.
 * These are SEPARATE from the project-wide orders -> wallets -> holdings lock
 * order; no watchlist transaction ever acquires those locks.
 */

function listNotFound() {
  return AppError.notFound('Watchlist not found', undefined, 'WATCHLIST_NOT_FOUND');
}

function instrumentNotFound() {
  return AppError.notFound('Instrument not found', undefined, 'INSTRUMENT_NOT_FOUND');
}

function toListView(row) {
  return {
    id: row.id,
    name: row.name,
    isDefault: row.is_default,
    itemCount: row.item_count,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function toInstrument(row) {
  return {
    id: row.instrument_id,
    symbol: row.symbol,
    exchange: row.exchange,
    name: row.name ?? row.symbol,
    instrumentType: row.instrument_type,
    sector: row.sector,
    logoUrl: row.logo_url ?? null,
    isActive: row.is_active,
    isTradable: row.is_tradable,
  };
}

function toItemView(row, quote, sparkline) {
  return {
    itemId: row.item_id,
    addedAt: row.added_at,
    instrument: toInstrument(row),
    quote,
    sparkline: sparkline ?? [],
  };
}

/** Only the fields the watchlist UI needs; prices stay decimal strings. */
function toQuoteView(quote) {
  if (!quote) return null;
  return {
    price: quote.price,
    previousClose: quote.previousClose,
    change: quote.change,
    changePercent: quote.changePercent,
    volume: quote.volume,
    asOf: quote.asOf,
    marketState: quote.marketState,
    isStale: quote.isStale,
  };
}

function compareDecimalStrings(a, b) {
  const result = new Decimal(a).cmp(new Decimal(b));
  return result === 0 ? 0 : result > 0 ? 1 : -1;
}

/**
 * Nulls always sort last, in both directions. Symbol/name sorts are
 * case-insensitive; price/percent sorts use decimal.js, never floats.
 */
function sortItems(items, sort, order) {
  const direction = order === 'asc' ? 1 : -1;

  const valueOf = {
    addedAt: (item) => new Date(item.addedAt).getTime(),
    symbol: (item) => item.instrument.symbol?.toUpperCase() ?? null,
    name: (item) => item.instrument.name?.toUpperCase() ?? null,
    price: (item) => item.quote?.price ?? null,
    changePercent: (item) => item.quote?.changePercent ?? null,
  };

  const accessor = valueOf[sort] ?? valueOf.addedAt;
  const numeric = sort === 'price' || sort === 'changePercent' || sort === 'addedAt';

  return [...items].sort((a, b) => {
    const left = accessor(a);
    const right = accessor(b);
    const leftMissing = left === null || left === undefined;
    const rightMissing = right === null || right === undefined;
    if (leftMissing || rightMissing) {
      if (leftMissing && rightMissing) return String(a.itemId).localeCompare(String(b.itemId));
      return leftMissing ? 1 : -1;
    }

    const result = numeric
      ? sort === 'addedAt'
        ? left - right
        : compareDecimalStrings(left, right)
      : String(left).localeCompare(String(right), 'en-IN', { numeric: true });

    if (result !== 0) return result * direction;
    return String(a.itemId).localeCompare(String(b.itemId));
  });
}

/**
 * GET /api/watchlists. Ensures the default list exists first, so every user
 * (including one created before this module) sees "My Watchlist" exactly once.
 */
export async function listWatchlists(userId) {
  const rows = await withTransaction(async (client) => {
    await watchlists.lockUserScope(userId, client);
    await watchlists.insertDefault(userId, DEFAULT_WATCHLIST_NAME, client);
    return watchlists.listForUser(userId, client);
  });

  return {
    data: rows.map(toListView),
    meta: {
      maxWatchlists: MAX_WATCHLISTS_PER_USER,
      maxItemsPerWatchlist: MAX_ITEMS_PER_WATCHLIST,
    },
  };
}

function nameTaken() {
  return AppError.conflict(
    'You already have a watchlist with that name.',
    undefined,
    'WATCHLIST_NAME_TAKEN',
  );
}

export async function createWatchlist({ userId, name }) {
  const row = await withTransaction(async (client) => {
    await watchlists.lockUserScope(userId, client);

    const count = await watchlists.countForUser(userId, client);
    if (count >= MAX_WATCHLISTS_PER_USER) {
      throw AppError.conflict(
        `You can have up to ${MAX_WATCHLISTS_PER_USER} watchlists.`,
        undefined,
        'WATCHLIST_LIMIT_REACHED',
      );
    }

    try {
      return await watchlists.insert({ userId, name }, client);
    } catch (error) {
      if (error.code === '23505') throw nameTaken();
      throw error;
    }
  });

  return toListView(row);
}

export async function renameWatchlist({ userId, watchlistId, name }) {
  const existing = await watchlists.findByIdForUser(watchlistId, userId);
  if (!existing) throw listNotFound();

  try {
    const row = await watchlists.updateName({ id: watchlistId, userId, name });
    if (!row) throw listNotFound();
    return toListView(row);
  } catch (error) {
    // The same name in a different case is not a conflict: CITEXT updates the
    // row's own value and the unique index ignores the row itself.
    if (error.code === '23505') throw nameTaken();
    throw error;
  }
}

export async function deleteWatchlist({ userId, watchlistId }) {
  const existing = await watchlists.findByIdForUser(watchlistId, userId);
  if (!existing) throw listNotFound();

  if (existing.is_default) {
    throw AppError.conflict(
      'Your default watchlist cannot be deleted.',
      undefined,
      'DEFAULT_WATCHLIST_PROTECTED',
    );
  }

  const deleted = await watchlists.deleteById({ id: watchlistId, userId });
  if (!deleted) throw listNotFound();
  return { deleted: true };
}

export async function getWatchlistItems({
  userId,
  watchlistId,
  sort,
  order,
  // Injectable loaders keep the batching/degradation contract testable without
  // reaching into the provider; production always uses the real services.
  loadQuotes = getQuotes,
  loadSparklines = getSparklines,
}) {
  const list = await watchlists.findByIdForUser(watchlistId, userId);
  if (!list) throw listNotFound();

  const rows = await watchlists.listItems(watchlistId);
  const activeIds = rows.filter((row) => row.is_active).map((row) => row.instrument_id);

  const quotesById = new Map();
  let sparklineById = {};
  let quotesUnavailable = false;

  if (activeIds.length > 0) {
    try {
      // ONE batched call for every active instrument; stale-while-revalidate
      // rules are unchanged. A provider failure degrades to quote: null.
      const quotes = await loadQuotes(activeIds);
      for (const quote of quotes) quotesById.set(quote.instrumentId, quote);
    } catch {
      quotesUnavailable = true;
    }

    try {
      sparklineById = await loadSparklines(activeIds, 30);
    } catch {
      sparklineById = {};
    }
  }

  const items = sortItems(
    rows.map((row) =>
      toItemView(
        row,
        row.is_active ? toQuoteView(quotesById.get(row.instrument_id)) : null,
        sparklineById[row.instrument_id],
      ),
    ),
    sort,
    order,
  );

  const quoteList = items.map((item) => item.quote).filter(Boolean);
  const asOf = quoteList.reduce((latest, quote) => (quote.asOf > latest ? quote.asOf : latest), '');

  const meta = {
    asOf: asOf || null,
    isStale: quoteList.some((quote) => quote.isStale),
    count: items.length,
    dataNotice: MARKET_DATA_NOTICE,
  };
  if (quotesUnavailable) meta.quotesUnavailable = true;

  return {
    watchlist: { id: list.id, name: list.name, isDefault: list.is_default },
    items,
    meta,
  };
}

export async function addWatchlistItem({ userId, watchlistId, instrumentId }) {
  const outcome = await withTransaction(async (client) => {
    const list = await watchlists.findByIdForUserForUpdate(watchlistId, userId, client);
    if (!list) throw listNotFound();

    const instrument = await instruments.findById(instrumentId, client);
    if (!instrument) throw instrumentNotFound();
    if (!instrument.is_active) {
      throw AppError.conflict(
        'This instrument is no longer available.',
        undefined,
        'INSTRUMENT_NOT_AVAILABLE',
      );
    }

    const existing = await watchlists.findItem({ watchlistId, instrumentId }, client);
    if (existing) {
      return { row: existing, alreadyPresent: true, list };
    }

    const count = await watchlists.countItems(watchlistId, client);
    if (count >= MAX_ITEMS_PER_WATCHLIST) {
      throw AppError.conflict(
        `This watchlist is full (${MAX_ITEMS_PER_WATCHLIST} stocks).`,
        undefined,
        'WATCHLIST_FULL',
      );
    }

    const row = await watchlists.insertItem({ watchlistId, instrumentId }, client);
    return { row, alreadyPresent: false, list };
  });

  return {
    item: toItemView(outcome.row, null, []),
    alreadyPresent: outcome.alreadyPresent,
    watchlist: { id: outcome.list.id, name: outcome.list.name, isDefault: outcome.list.is_default },
  };
}

export async function removeWatchlistItem({ userId, watchlistId, instrumentId }) {
  const list = await watchlists.findByIdForUser(watchlistId, userId);
  if (!list) throw listNotFound();

  const removed = await watchlists.deleteItem({ watchlistId, instrumentId });
  return { removed };
}

export async function getMembership({ userId, instrumentIds }) {
  const rows = await watchlists.membershipForUser(userId, instrumentIds);
  const data = {};
  for (const row of rows) {
    data[row.instrument_id] = [...(data[row.instrument_id] ?? []), row.watchlist_id];
  }
  return data;
}
