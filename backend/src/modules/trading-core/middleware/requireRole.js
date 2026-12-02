import { getContext } from '../context.js';

/**
 * Role guard delegate.
 *
 * The module compares lowercase roles (`'user' | 'admin'`); the host application
 * maps them onto its own RBAC (`USER`/`ADMIN`) and produces its own 403 shape.
 * Delegating keeps authorisation in exactly one place: the host's middleware.
 *
 * @param {...('user'|'admin')} roles
 */
export function requireRole(...roles) {
  return function requireRoleMiddleware(req, res, next) {
    getContext().requireRole(...roles)(req, res, next);
  };
}
