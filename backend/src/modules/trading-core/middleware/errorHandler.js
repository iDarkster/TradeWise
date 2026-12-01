import { ZodError } from 'zod';
import { logger } from '../config/logger.js';
import { AppError } from '../utils/AppError.js';

/**
 * Error boundary for the module router.
 *
 * Every failure leaves through the HOST's envelope so clients see one contract
 * regardless of which module answered:
 *
 *   { success: false, error: { code, message, details? } }
 *
 * `details` for a validation failure is `{ fields: { "<field>": "<message>" } }`,
 * the host's own shape (see backend/src/utils/apiError.ts).
 *
 * Errors the module does NOT own (the host's ApiError from requireAuth /
 * requireRole / requireCsrf, Prisma errors, anything unexpected) are forwarded
 * with `next(error)` so the host's single error handler decides: that keeps the
 * host's 401/403/CSRF shapes and its generic 500 byte-for-byte unchanged.
 */

/** Collapses a ZodError into the host's `{ fields }` details shape. */
function zodFields(error) {
  const fields = {};
  for (const issue of error.issues) {
    const path = issue.path.join('.') || '_';
    if (fields[path] === undefined) fields[path] = issue.message;
  }
  return { fields };
}

function isBodyParserSyntaxError(error) {
  return error instanceof SyntaxError && typeof error === 'object' && error !== null && 'body' in error;
}

function payload(error) {
  if (error instanceof AppError) {
    return {
      statusCode: error.statusCode,
      code: error.code,
      message: error.message,
      details: error.details,
    };
  }

  if (error instanceof ZodError) {
    return {
      statusCode: 400,
      code: 'VALIDATION_ERROR',
      message: 'Request validation failed',
      details: zodFields(error),
    };
  }

  if (isBodyParserSyntaxError(error)) {
    return {
      statusCode: 400,
      code: 'MALFORMED_REQUEST',
      message: 'The request body is not valid JSON.',
      details: undefined,
    };
  }

  return {
    statusCode: 500,
    code: 'INTERNAL_ERROR',
    message: 'An unexpected error occurred.',
    details: undefined,
  };
}

export function tradingCoreErrorHandler(error, req, res, next) {
  if (res.headersSent) {
    next(error);
    return;
  }

  const owned = error instanceof AppError || error instanceof ZodError || isBodyParserSyntaxError(error);

  if (!owned) {
    next(error);
    return;
  }

  const { statusCode, code, message, details } = payload(error);

  if (statusCode >= 500) {
    logger.error({ err: error, method: req.method, path: req.originalUrl }, 'Request failed');
  }

  const body = { success: false, error: { code, message } };
  if (details !== undefined) body.error.details = details;

  res.status(statusCode).json(body);
}
