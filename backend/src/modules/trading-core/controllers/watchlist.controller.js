import * as watchlistService from '../services/watchlist.service.js';
import { sendSuccess } from '../utils/apiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const listWatchlistsHandler = asyncHandler(async (req, res) => {
  const { data, meta } = await watchlistService.listWatchlists(req.user.id);
  return sendSuccess(res, data, { meta });
});

export const createWatchlistHandler = asyncHandler(async (req, res) => {
  const data = await watchlistService.createWatchlist({
    userId: req.user.id,
    name: req.body.name,
  });
  return sendSuccess(res, data, { status: 201 });
});

export const renameWatchlistHandler = asyncHandler(async (req, res) => {
  const data = await watchlistService.renameWatchlist({
    userId: req.user.id,
    watchlistId: req.params.id,
    name: req.body.name,
  });
  return sendSuccess(res, data);
});

export const deleteWatchlistHandler = asyncHandler(async (req, res) => {
  const data = await watchlistService.deleteWatchlist({
    userId: req.user.id,
    watchlistId: req.params.id,
  });
  return sendSuccess(res, data);
});

export const getWatchlistItemsHandler = asyncHandler(async (req, res) => {
  const { watchlist, items, meta } = await watchlistService.getWatchlistItems({
    userId: req.user.id,
    watchlistId: req.params.id,
    sort: req.query.sort,
    order: req.query.order,
  });
  return sendSuccess(res, { watchlist, items }, { meta });
});

export const addWatchlistItemHandler = asyncHandler(async (req, res) => {
  const data = await watchlistService.addWatchlistItem({
    userId: req.user.id,
    watchlistId: req.params.id,
    instrumentId: req.body.instrumentId,
  });
  return sendSuccess(res, data, { status: data.alreadyPresent ? 200 : 201 });
});

export const removeWatchlistItemHandler = asyncHandler(async (req, res) => {
  const data = await watchlistService.removeWatchlistItem({
    userId: req.user.id,
    watchlistId: req.params.id,
    instrumentId: req.params.instrumentId,
  });
  return sendSuccess(res, data);
});

export const getMembershipHandler = asyncHandler(async (req, res) => {
  const data = await watchlistService.getMembership({
    userId: req.user.id,
    instrumentIds: req.query.instrumentIds,
  });
  return sendSuccess(res, data);
});
