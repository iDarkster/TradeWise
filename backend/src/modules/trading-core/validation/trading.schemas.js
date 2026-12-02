import { z } from 'zod';
import {
  CLIENT_ORDER_ID_MAX,
  CLIENT_ORDER_ID_MIN,
  ORDERS_DEFAULT_PAGE_SIZE,
  ORDERS_MAX_PAGE_SIZE,
  POSITIONS_DEFAULT_PAGE_SIZE,
  POSITIONS_MAX_PAGE_SIZE,
  TRADES_DEFAULT_PAGE_SIZE,
  TRADES_MAX_PAGE_SIZE,
  TRADING_CONFIG_LIMITS,
} from '../config/trading.js';

/**
 * Trading input schemas.
 *
 * Money and prices are DECIMAL STRINGS at the boundary (a JSON number is
 * rejected, never coerced). Quantities may be an integer number or an integer
 * string, but never a decimal.
 */
const MONEY_PATTERN = /^\d{1,14}(\.\d{1,4})?$/;

const decimalString = (field, { allowZero = false } = {}) =>
  z
    .string({
      invalid_type_error: `${field} must be a decimal string such as "1000.0000"`,
      required_error: `${field} is required`,
    })
    .trim()
    .regex(MONEY_PATTERN, `${field} must have at most 4 decimal places`)
    .refine((value) => allowZero || /[1-9]/.test(value), `${field} must be greater than zero`);

export const quantitySchema = z
  .any()
  .superRefine((value, ctx) => {
    const normalised =
      typeof value === 'string' && /^\d+$/.test(value.trim()) ? Number(value.trim()) : value;
    if (!Number.isInteger(normalised) || normalised < 1 || normalised > 1_000_000) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'quantity must be a whole number between 1 and 1,000,000',
      });
    }
  })
  .transform((value) => (typeof value === 'string' ? Number(value.trim()) : value));

const integerLike = (field, { min, max }) =>
  z
    .any()
    .superRefine((value, ctx) => {
      const normalised =
        typeof value === 'string' && /^\d+$/.test(value.trim()) ? Number(value.trim()) : value;
      if (!Number.isInteger(normalised) || normalised < min || normalised > max) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `${field} must be a whole number between ${min} and ${max}`,
        });
      }
    })
    .transform((value) => (typeof value === 'string' ? Number(value.trim()) : value));

const limitPriceSchema = decimalString('limitPrice');

const orderFields = {
  instrumentId: z.string().uuid('instrumentId must be a UUID'),
  side: z.enum(['BUY', 'SELL']),
  orderType: z.enum(['MARKET', 'LIMIT']),
  quantity: quantitySchema,
  limitPrice: limitPriceSchema.optional(),
};

function refineLimitPrice(value, ctx) {
  if (value.orderType === 'LIMIT' && value.limitPrice === undefined) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['limitPrice'],
      message: 'limitPrice is required for a LIMIT order',
    });
  }
  if (value.orderType === 'MARKET' && value.limitPrice !== undefined) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['limitPrice'],
      message: 'limitPrice must be omitted for a MARKET order',
    });
  }
}

export const previewOrderSchema = z.object(orderFields).superRefine(refineLimitPrice);

export const placeOrderSchema = z
  .object({
    ...orderFields,
    clientOrderId: z
      .string({
        required_error: 'clientOrderId is required so retries are idempotent',
        invalid_type_error: 'clientOrderId must be a string',
      })
      .trim()
      .min(CLIENT_ORDER_ID_MIN, `clientOrderId must be at least ${CLIENT_ORDER_ID_MIN} characters`)
      .max(CLIENT_ORDER_ID_MAX, `clientOrderId must be at most ${CLIENT_ORDER_ID_MAX} characters`),
  })
  .superRefine(refineLimitPrice);

const isoDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use an ISO date (YYYY-MM-DD)')
  .refine((value) => {
    const parsed = new Date(`${value}T00:00:00Z`);
    return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
  }, 'Use a real calendar date');

const dateRange = {
  from: isoDateSchema.optional(),
  to: isoDateSchema.optional(),
};

function rangeGuard(value, ctx) {
  if (value.from && value.to && value.from > value.to) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['from'],
      message: 'from must be on or before to',
    });
  }
}

const upperStatus = (values) =>
  z
    .string()
    .transform((value) => value.trim().toUpperCase())
    .pipe(z.enum(values));

export const ORDER_STATUSES = ['PENDING', 'EXECUTED', 'CANCELLED', 'REJECTED'];

/**
 * `status` accepts one value or a comma-separated whitelist
 * (`status=EXECUTED,CANCELLED,REJECTED`). Any unknown value is a 400.
 */
const orderStatusList = z
  .string()
  .transform((value) =>
    value
      .split(',')
      .map((item) => item.trim().toUpperCase())
      .filter(Boolean),
  )
  .pipe(z.array(z.enum(ORDER_STATUSES)).min(1))
  .transform((values) => [...new Set(values)]);

export const ordersQuerySchema = z
  .object({
    status: orderStatusList.optional(),
    side: upperStatus(['BUY', 'SELL']).optional(),
    instrumentId: z.string().uuid().optional(),
    ...dateRange,
    order: z.enum(['desc', 'asc']).default('desc'),
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce
      .number()
      .int()
      .min(1)
      .max(ORDERS_MAX_PAGE_SIZE)
      .default(ORDERS_DEFAULT_PAGE_SIZE),
  })
  .superRefine(rangeGuard);

export const adminOrdersQuerySchema = z
  .object({
    userId: z.string().uuid().optional(),
    status: upperStatus(['PENDING', 'EXECUTED', 'CANCELLED', 'REJECTED']).optional(),
    side: upperStatus(['BUY', 'SELL']).optional(),
    instrumentId: z.string().uuid().optional(),
    ...dateRange,
    order: z.enum(['desc', 'asc']).default('desc'),
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce
      .number()
      .int()
      .min(1)
      .max(ORDERS_MAX_PAGE_SIZE)
      .default(ORDERS_DEFAULT_PAGE_SIZE),
  })
  .superRefine(rangeGuard);

export const holdingByInstrumentParamsSchema = z.object({
  instrumentId: z.string().uuid('instrumentId must be a UUID'),
});

export const holdingsQuerySchema = z.object({
  sort: z
    .enum(['currentValue', 'investedAmount', 'unrealizedPnl', 'dayChange', 'quantity', 'symbol'])
    .default('currentValue'),
  order: z.enum(['desc', 'asc']).default('desc'),
});

export const POSITION_SORTS = ['openedAt', 'closedAt', 'realizedPnl', 'holdingDays'];

export const positionsQuerySchema = z
  .object({
    status: z.enum(['open', 'closed', 'all']).default('open'),
    instrumentId: z.string().uuid().optional(),
    sort: z.enum(POSITION_SORTS).optional(),
    order: z.enum(['desc', 'asc']).default('desc'),
    ...dateRange,
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce
      .number()
      .int()
      .min(1)
      .max(POSITIONS_MAX_PAGE_SIZE)
      .default(POSITIONS_DEFAULT_PAGE_SIZE),
  })
  .superRefine(rangeGuard);

export const tradesQuerySchema = z
  .object({
    side: upperStatus(['BUY', 'SELL']).optional(),
    instrumentId: z.string().uuid().optional(),
    ...dateRange,
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce
      .number()
      .int()
      .min(1)
      .max(TRADES_MAX_PAGE_SIZE)
      .default(TRADES_DEFAULT_PAGE_SIZE),
  })
  .superRefine(rangeGuard);

export const tradesExportQuerySchema = z
  .object({
    side: upperStatus(['BUY', 'SELL']).optional(),
    instrumentId: z.string().uuid().optional(),
    ...dateRange,
  })
  .superRefine(rangeGuard);

export const tradingConfigSchema = z.object({
  mode: z.enum(['PRACTICE', 'REALISTIC']),
  priceBandPercent: decimalString('priceBandPercent').refine(
    (value) =>
      Number(value) >= Number(TRADING_CONFIG_LIMITS.minPriceBandPercent) &&
      Number(value) <= Number(TRADING_CONFIG_LIMITS.maxPriceBandPercent),
    `priceBandPercent must be between ${TRADING_CONFIG_LIMITS.minPriceBandPercent} and ${TRADING_CONFIG_LIMITS.maxPriceBandPercent}`,
  ),
  maxOrderValue: decimalString('maxOrderValue').refine(
    (value) =>
      Number(value) >= Number(TRADING_CONFIG_LIMITS.minMaxOrderValue) &&
      Number(value) <= Number(TRADING_CONFIG_LIMITS.maxMaxOrderValue),
    `maxOrderValue must be between ${TRADING_CONFIG_LIMITS.minMaxOrderValue} and ${TRADING_CONFIG_LIMITS.maxMaxOrderValue}`,
  ),
  pendingOrderExpiryDays: integerLike('pendingOrderExpiryDays', {
    min: TRADING_CONFIG_LIMITS.minExpiryDays,
    max: TRADING_CONFIG_LIMITS.maxExpiryDays,
  }),
  maxPendingOrdersPerUser: integerLike('maxPendingOrdersPerUser', {
    min: TRADING_CONFIG_LIMITS.minPendingOrders,
    max: TRADING_CONFIG_LIMITS.maxPendingOrders,
  }),
});
