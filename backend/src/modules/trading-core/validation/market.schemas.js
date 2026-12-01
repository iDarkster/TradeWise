import { z } from 'zod';

export const CHART_RANGES = ['1D', '1W', '1M', '3M', '6M', '1Y', '3Y', '5Y', 'ALL'];
export const MOVER_TYPES = ['gainers', 'losers', 'volume'];
export const INSTRUMENT_TYPES = ['equity', 'index', 'etf'];

export const instrumentIdParamSchema = z.object({
  id: z.string().uuid('A valid instrument id is required'),
});

export const symbolParamsSchema = z.object({
  exchange: z.enum(['NSE', 'BSE']),
  symbol: z
    .string()
    .trim()
    .min(1)
    .max(40)
    .regex(/^[A-Za-z0-9&.-]+$/, 'Symbol may only contain letters, numbers, &, . and -'),
});

export const symbolParamSchema = z.object({
  symbol: z
    .string()
    .trim()
    .min(1)
    .max(40)
    .regex(/^[A-Za-z0-9&.-]+$/, 'Symbol may only contain letters, numbers, &, . and -'),
});

export const searchQuerySchema = z.object({
  q: z.string().trim().min(1, 'Search query is required').max(50),
  type: z.enum(INSTRUMENT_TYPES).optional(),
  limit: z.coerce.number().int().min(1).max(25).default(10),
});

export const moversQuerySchema = z.object({
  type: z.enum(MOVER_TYPES).default('gainers'),
  limit: z.coerce.number().int().min(1).max(50).default(10),
  sparkline: z
    .enum(['true', 'false'])
    .default('false')
    .transform((value) => value === 'true'),
});

export const quotesQuerySchema = z.object({
  ids: z
    .string()
    .min(1, 'ids is required')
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
        .array(z.string().uuid('Every id must be a valid UUID'))
        .min(1)
        .max(50, 'At most 50 instrument ids are allowed'),
    ),
  sparkline: z
    .enum(['true', 'false'])
    .default('false')
    .transform((value) => value === 'true'),
});

export const chartQuerySchema = z.object({
  range: z.enum(CHART_RANGES).default('1Y'),
});

export const SECTOR_SORTS = ['avgChangePercent', 'sector', 'instrumentCount'];
export const STOCK_SORTS = ['symbol', 'name', 'price', 'changePercent', 'volume'];

export const sectorsQuerySchema = z.object({
  sort: z.enum(SECTOR_SORTS).default('avgChangePercent'),
  order: z.enum(['asc', 'desc']).default('desc'),
});

export const stocksQuerySchema = z.object({
  q: z.string().trim().max(50).optional(),
  sector: z.string().trim().max(100).optional(),
  sort: z.enum(STOCK_SORTS).default('symbol'),
  order: z.enum(['asc', 'desc']).default('asc'),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20),
  sparkline: z
    .enum(['true', 'false'])
    .default('false')
    .transform((value) => value === 'true'),
});

const dateOnly = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD');

export const historyQuerySchema = z
  .object({
    from: dateOnly,
    to: dateOnly,
  })
  .refine((value) => new Date(value.from) <= new Date(value.to), {
    message: 'from must be before or equal to to',
    path: ['from'],
  })
  .refine(
    (value) =>
      new Date(value.to).getTime() - new Date(value.from).getTime() <=
      5 * 366 * 24 * 60 * 60 * 1000,
    { message: 'A maximum of 5 years of history can be requested', path: ['from'] },
  );

export const adminListQuerySchema = z.object({
  search: z.string().trim().max(100).optional(),
  type: z.enum(INSTRUMENT_TYPES).optional(),
  isActive: z
    .enum(['true', 'false'])
    .optional()
    .transform((value) => (value === undefined ? undefined : value === 'true')),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export const createInstrumentSchema = z.object({
  exchange: z.enum(['NSE', 'BSE']),
  symbol: z
    .string()
    .trim()
    .min(1)
    .max(40)
    .regex(/^[A-Za-z0-9&.-]+$/, 'Symbol may only contain letters, numbers, &, . and -'),
  providerSymbol: z.string().trim().min(1).max(40).optional(),
  instrumentType: z.enum(INSTRUMENT_TYPES),
});

export const updateInstrumentSchema = z
  .object({
    isActive: z.boolean().optional(),
    isTradable: z.boolean().optional(),
    name: z.string().trim().min(1).max(200).optional(),
    sector: z.string().trim().max(100).nullable().optional(),
    industry: z.string().trim().max(100).nullable().optional(),
  })
  .refine((value) => Object.keys(value).length > 0, {
    message: 'Provide at least one field to update',
  });

export const adminRefreshSchema = z.object({
  scope: z.enum(['quotes', 'history', 'profiles']),
  instrumentId: z.string().uuid().optional(),
});
