import { getContext } from '../context.js';

/**
 * Authentication delegate.
 *
 * The host application owns authentication: opaque session cookie, CSRF token,
 * sliding expiry and the rejection of deactivated or deleted accounts. This
 * middleware only runs the host chain registered in `context.js`, which
 * attaches `req.user = { id, role: 'user'|'admin', email }`.
 *
 * It is idempotent: the module router authenticates once per mounted prefix and
 * the individual routers also call `authenticate`, so an already-authenticated
 * request skips the session lookup instead of resolving it twice.
 */

/** Runs a handler or an array of handlers in order, stopping on the first error. */
function runChain(chain, req, res, next) {
  const handlers = Array.isArray(chain) ? chain : [chain];
  let index = 0;

  const step = (error) => {
    if (error) {
      next(error);
      return;
    }
    const handler = handlers[index];
    index += 1;
    if (!handler) {
      next();
      return;
    }
    Promise.resolve(handler(req, res, step)).catch(next);
  };

  step();
}

export function authenticate(req, res, next) {
  if (req.user) {
    next();
    return;
  }
  runChain(getContext().authenticate, req, res, next);
}

/**
 * CSRF guard. The host's CSRF middleware is authoritative; this wrapper only
 * decides when it applies (state-changing methods), matching the host's
 * per-route usage so safe methods keep working.
 */
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

export function csrfGuard(req, res, next) {
  if (SAFE_METHODS.has(req.method.toUpperCase())) {
    next();
    return;
  }
  getContext().csrf(req, res, next);
}
