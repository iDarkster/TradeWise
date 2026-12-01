import { z } from 'zod';
import {
  CHARGE_CALC_TYPES,
  CHARGE_COMPONENTS,
  CHARGE_ROUNDINGS,
  CHARGE_SIDES,
  MAX_QUANTITY,
} from '../config/charges.js';

const DECIMAL_TEXT = (label) =>
  z
    .string({
      required_error: `${label} is required`,
      invalid_type_error: `${label} must be a decimal string, not a JSON number`,
    })
    .trim()
    .max(24, `${label} is too long`);

/**
 * Estimate quantity: an integer number or an integer string. A decimal is
 * rejected rather than truncated.
 */
const quantitySchema = z
  .union(
    [
      z
        .number({
          invalid_type_error: 'quantity must be a whole number or an integer string',
        })
        .int('quantity must be a whole number')
        .min(1, 'quantity must be at least 1')
        .max(MAX_QUANTITY, `quantity cannot exceed ${MAX_QUANTITY}`),
      z
        .string()
        .trim()
        .regex(/^\d+$/, 'quantity must be a whole number')
        .transform((value) => Number(value))
        .refine(
          (value) => value >= 1 && value <= MAX_QUANTITY,
          `quantity must be between 1 and ${MAX_QUANTITY}`,
        ),
    ],
    { errorMap: () => ({ message: 'quantity must be a whole number' }) },
  )
  .transform((value) => Number(value));

const priceSchema = z
  .string({
    required_error: 'price is required',
    invalid_type_error: 'price must be a decimal string such as "1000.0000"',
  })
  .trim()
  .regex(/^\d{1,10}(\.\d{1,4})?$/, 'price must be a positive decimal with at most 4 decimal places')
  .refine((value) => /[1-9]/.test(value), 'price must be greater than zero');

export const estimateSchema = z
  .object({
    instrumentId: z
      .string({ required_error: 'instrumentId is required' })
      .uuid('instrumentId must be a UUID'),
    side: z.enum(['BUY', 'SELL'], {
      required_error: 'side is required',
      invalid_type_error: 'side must be BUY or SELL',
    }),
    quantity: quantitySchema,
    price: priceSchema.optional(),
  })
  .strict();

export const chargeRuleSchema = z
  .object({
    componentCode: z.enum([...CHARGE_COMPONENTS], {
      required_error: 'componentCode is required',
    }),
    label: z.string({ required_error: 'label is required' }).trim().min(1).max(80),
    side: z.enum([...CHARGE_SIDES], { required_error: 'side is required' }),
    calcType: z.enum([...CHARGE_CALC_TYPES], { required_error: 'calcType is required' }),
    rate: DECIMAL_TEXT('rate').optional(),
    flatAmount: DECIMAL_TEXT('flatAmount').optional(),
    minAmount: DECIMAL_TEXT('minAmount').optional(),
    maxAmount: DECIMAL_TEXT('maxAmount').optional(),
    rounding: z.enum([...CHARGE_ROUNDINGS]).optional(),
    isGstBase: z.boolean({ invalid_type_error: 'isGstBase must be a boolean' }).optional(),
    displayOrder: z
      .number({
        required_error: 'displayOrder is required',
        invalid_type_error: 'displayOrder must be a whole number',
      })
      .int('displayOrder must be a whole number')
      .min(1)
      .max(99),
  })
  .strict();

export const createScheduleSchema = z
  .object({
    name: z.string({ required_error: 'name is required' }).trim().min(1).max(100),
    notes: z.string().trim().max(500).optional(),
    copyFromScheduleId: z.string().uuid('copyFromScheduleId must be a UUID').optional(),
    rules: z.array(chargeRuleSchema).min(1, 'At least one rule is required').optional(),
  })
  .strict()
  .superRefine((value, ctx) => {
    if (value.rules && value.copyFromScheduleId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['rules'],
        message: 'Provide rules or copyFromScheduleId, not both',
      });
    }
  });

export const updateScheduleSchema = z
  .object({
    name: z.string().trim().min(1).max(100).optional(),
    notes: z.string().trim().max(500).optional(),
    rules: z.array(chargeRuleSchema).min(1, 'At least one rule is required'),
  })
  .strict();

export const previewSchema = z
  .object({
    scheduleId: z.string().uuid('scheduleId must be a UUID').optional(),
    side: z.enum(['BUY', 'SELL'], {
      required_error: 'side is required',
      invalid_type_error: 'side must be BUY or SELL',
    }),
    quantity: quantitySchema,
    price: priceSchema,
  })
  .strict();

export const listSchedulesQuerySchema = z
  .object({
    status: z.enum(['draft', 'active', 'retired']).optional(),
  })
  .strip();

export const scheduleIdParamSchema = z
  .object({
    id: z.string().uuid('id must be a UUID'),
  })
  .strip();
