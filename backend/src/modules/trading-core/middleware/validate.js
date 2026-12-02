import { z } from 'zod';

const isZodSchema = (value) =>
  value instanceof z.ZodType || (value && typeof value.safeParse === 'function');

/**
 * Validate and replace request input with parsed (and coerced) data.
 *
 *   validate(z.object({ ... }))                   // body only
 *   validate({ body: schema, query: querySchema }) // any combination
 *
 * Validation failures are forwarded as ZodError so the central error handler
 * returns the standard 400 VALIDATION_ERROR shape.
 *
 * @param {import('zod').ZodTypeAny | { body?: import('zod').ZodTypeAny, query?: import('zod').ZodTypeAny, params?: import('zod').ZodTypeAny }} schemas
 * @param {'body'|'query'|'params'} [defaultSource]
 */
export function validate(schemas, defaultSource = 'body') {
  const bySource = isZodSchema(schemas) ? { [defaultSource]: schemas } : schemas;

  return function validateRequest(req, res, next) {
    try {
      for (const [source, schema] of Object.entries(bySource)) {
        if (!schema) continue;
        const result = schema.safeParse(req[source]);
        if (!result.success) return next(result.error);
        // Express 5 exposes `req.query` as a getter without a setter, so a plain
        // assignment throws. Defining an own property replaces the parsed value
        // on every source (body/query/params) in one step.
        Object.defineProperty(req, source, {
          value: result.data,
          writable: true,
          configurable: true,
          enumerable: true,
        });
      }
      return next();
    } catch (error) {
      return next(error);
    }
  };
}
