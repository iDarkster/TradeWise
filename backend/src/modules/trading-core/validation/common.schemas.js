import { z } from 'zod';

/**
 * Shared request schemas for the module's routes.
 *
 * The source project kept these in its authentication/admin schema files. Those
 * files belong to modules that are NOT part of this port (users, admin console),
 * so the three pieces the in-scope routes actually need live here, unchanged.
 */

/** `:id` for orders, positions, trades and wallet/account lookups. */
export const idParamSchema = z.object({
  id: z.string().uuid('A valid user id is required'),
});

/** `:id` for admin order detail. */
export const orderIdParamSchema = z.object({
  id: z.string().uuid('A valid order id is required'),
});

export const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use an ISO date (YYYY-MM-DD)')
  .refine((value) => {
    const parsed = new Date(`${value}T00:00:00Z`);
    return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
  }, 'Use a real calendar date');

function rangeWithinYear(value, ctx) {
  if (!value.from || !value.to) return;
  if (value.from > value.to) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['from'],
      message: 'from must be on or before to',
    });
    return;
  }
  const years =
    (Date.parse(`${value.to}T00:00:00Z`) - Date.parse(`${value.from}T00:00:00Z`)) /
    (365.25 * 24 * 60 * 60 * 1000);
  if (years > 1) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['from'],
      message: 'The date range cannot exceed 1 year',
    });
  }
}

export const adminTradesQuerySchema = z
  .object({
    userId: z.string().uuid().optional(),
    instrumentId: z.string().uuid().optional(),
    side: z.enum(['BUY', 'SELL']).optional(),
    from: isoDate.optional(),
    to: isoDate.optional(),
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(100).default(25),
  })
  .superRefine(rangeWithinYear);
