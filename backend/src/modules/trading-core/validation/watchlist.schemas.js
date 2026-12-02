import { z } from 'zod';
import { WATCHLIST_NAME_MAX_LENGTH } from '../utils/watchlistName.js';
import { normalizeWatchlistName } from '../utils/watchlistName.js';

/**
 * Watchlist input schemas. Names are normalised (trim + collapse whitespace +
 * strip control characters) before the length check, so the rules the client
 * mirrors are the rules the server enforces.
 */
const watchlistName = z
  .string({
    required_error: 'name is required',
    invalid_type_error: 'name must be a string',
  })
  .transform(normalizeWatchlistName)
  .pipe(
    z
      .string()
      .min(1, 'Enter a watchlist name')
      .max(
        WATCHLIST_NAME_MAX_LENGTH,
        `Watchlist names must be ${WATCHLIST_NAME_MAX_LENGTH} characters or fewer`,
      ),
  );

export const createWatchlistSchema = z.object({ name: watchlistName });
export const renameWatchlistSchema = z.object({ name: watchlistName });

export const watchlistIdParamSchema = z.object({
  id: z.string().uuid('A valid watchlist id is required'),
});

export const watchlistItemParamsSchema = z.object({
  id: z.string().uuid('A valid watchlist id is required'),
  instrumentId: z.string().uuid('A valid instrument id is required'),
});

export const addWatchlistItemSchema = z.object({
  instrumentId: z.string().uuid('instrumentId must be a UUID'),
});

export const WATCHLIST_ITEM_SORTS = ['addedAt', 'symbol', 'name', 'price', 'changePercent'];

export const watchlistItemsQuerySchema = z.object({
  sort: z.enum(WATCHLIST_ITEM_SORTS).default('addedAt'),
  order: z.enum(['asc', 'desc']).default('desc'),
});

export const watchlistMembershipQuerySchema = z.object({
  instrumentIds: z
    .string()
    .min(1, 'instrumentIds is required')
    .transform((value) => [
      ...new Set(
        value
          .split(',')
          .map((id) => id.trim())
          .filter(Boolean),
      ),
    ])
    .pipe(
      z
        .array(z.string().uuid('Every instrumentIds value must be a UUID'))
        .min(1, 'At least one instrument id is required')
        .max(50, 'At most 50 instrument ids are allowed'),
    ),
});
