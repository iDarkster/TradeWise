import * as orderService from '../services/trading/order.service.js';
import { sendSuccess } from '../utils/apiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const previewOrderHandler = asyncHandler(async (req, res) => {
  const data = await orderService.previewOrder({ userId: req.user.id, input: req.body });
  return sendSuccess(res, data);
});

export const placeOrderHandler = asyncHandler(async (req, res) => {
  const result = await orderService.placeOrder({ userId: req.user.id, input: req.body });

  return sendSuccess(
    res,
    { order: result.order, trade: result.trade ?? null, replayed: result.replayed },
    { status: result.replayed ? 200 : 201 },
  );
});

export const listOrdersHandler = asyncHandler(async (req, res) => {
  const { data, meta } = await orderService.listOrders({ userId: req.user.id, query: req.query });
  return sendSuccess(res, data, { meta });
});

export const getOrderHandler = asyncHandler(async (req, res) => {
  const data = await orderService.getOrder({ userId: req.user.id, orderId: req.params.id });
  return sendSuccess(res, data);
});

export const cancelOrderHandler = asyncHandler(async (req, res) => {
  const data = await orderService.cancelOrder({ userId: req.user.id, orderId: req.params.id });
  return sendSuccess(res, { order: data });
});
