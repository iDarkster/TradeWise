import { z } from 'zod';
import {
  MAX_AMOUNT_DECIMAL_PLACES,
  MAX_AMOUNT_INTEGER_DIGITS,
  TRANSACTIONS_DEFAULT_PAGE_SIZE,
  TRANSACTIONS_MAX_PAGE_SIZE,
  TRANSACTIONS_MAX_RANGE_YEARS,
  WALLET_ENTRY_TYPES,
} from '../config/wallet.js';

const MONEY_PATTERN = new RegExp(
  `^\\d{1,${MAX_AMOUNT_INTEGER_DIGITS}}(\\.\\d{1,${MAX_AMOUNT_DECIMAL_PLACES}})?$`,
);

/**
 * Money in and out is always a DECIMAL STRING. A JSON number is rejected by the
 * type check below, never silently coerced.
 */
export const moneyStringSchema = z
  .string({
    required_error: 'amount is required',
    invalid_type_error: 'amount must be a decimal string such as "5000.00"',
  })
  .trim()
  .regex(
    MONEY_PATTERN,
    `amount must be a positive decimal with at most ${MAX_AMOUNT_DECIMAL_PLACES} decimal places`,
  )
  // A string with no digit 1-9 is zero ("0", "0.0000") — not an allowed amount.
  .refine((value) => /[1-9]/.test(value), 'amount must be greater than zero');

const isoDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use an ISO date (YYYY-MM-DD)')
  .refine((value) => {
    const parsed = new Date(`${value}T00:00:00Z`);
    return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
  }, 'Use a real calendar date');

const typesSchema = z
  .string()
  .optional()
  .transform((value, ctx) => {
    if (!value || !value.trim()) return undefined;
    const list = value
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean);

    const unknown = list.filter((item) => !WALLET_ENTRY_TYPES.includes(item));
    if (unknown.length > 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `Unknown transaction type(s): ${unknown.join(', ')}`,
      });
      return z.NEVER;
    }
    return [...new Set(list)];
  });

export const transactionsQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce
      .number()
      .int()
      .min(1)
      .max(TRANSACTIONS_MAX_PAGE_SIZE)
      .default(TRANSACTIONS_DEFAULT_PAGE_SIZE),
    types: typesSchema,
    from: isoDateSchema.optional(),
    to: isoDateSchema.optional(),
    order: z.enum(['desc', 'asc']).default('desc'),
  })
  .superRefine((value, ctx) => {
    if (value.from && value.to) {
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
      if (years > TRANSACTIONS_MAX_RANGE_YEARS) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['from'],
          message: `The date range cannot exceed ${TRANSACTIONS_MAX_RANGE_YEARS} years`,
        });
      }
    }
  });

export const adjustWalletSchema = z.object({
  direction: z.enum(['credit', 'debit']),
  amount: moneyStringSchema,
  reason: z
    .string({ required_error: 'reason is required' })
    .trim()
    .min(3, 'reason must be at least 3 characters')
    .max(200, 'reason must be at most 200 characters'),
  idempotencyKey: z
    .string()
    .trim()
    .min(8, 'idempotencyKey must be at least 8 characters')
    .max(100, 'idempotencyKey must be at most 100 characters')
    .optional(),
});

export const updateInitialBalanceSchema = z.object({
  amount: moneyStringSchema,
});
