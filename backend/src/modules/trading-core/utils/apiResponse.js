/**
 * Mandatory success envelope: { success: true, data, meta? }.
 *
 * @param {import('express').Response} res
 * @param {unknown} data
 * @param {{ status?: number, meta?: Record<string, unknown>, extra?: Record<string, unknown> }} [options]
 */
export function sendSuccess(res, data, { status = 200, meta, extra } = {}) {
  const body = { success: true, data };
  if (meta !== undefined) body.meta = meta;
  if (extra !== undefined) Object.assign(body, extra);
  return res.status(status).json(body);
}
