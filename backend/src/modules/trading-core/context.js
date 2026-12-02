/**
 * Dependency-injection registry for the trading-core module.
 *
 * The module is plain JavaScript (ported from the standalone server) and must
 * never import the host application's TypeScript files directly. Everything it
 * needs from the host is registered here ONCE by the TypeScript facade
 * (`../index.ts`) during startup:
 *
 *   authenticate(req, res, next)  OLD session authentication + `req.user` mapping
 *   csrf(req, res, next)          OLD CSRF guard (unsafe methods only)
 *   requireRole(...roles)         role guard, module-lowercase roles
 *   databaseUrl                   connection string (already sanitised)
 *   logger                        optional structured logger
 *
 * Reads happen at request time, never at import time, so the module can be
 * imported before the host has finished building its configuration.
 */

/** Names that must be present before the module can serve a request. */
const REQUIRED = ['authenticate', 'csrf', 'requireRole', 'databaseUrl'];

let registry = null;

/**
 * Registers the host bindings. Called exactly once by `initTradingCore`.
 *
 * @param {{ authenticate: Function | Function[], csrf: Function, requireRole: Function,
 *           databaseUrl: string, logger?: object | null }} bindings
 */
export function setContext(bindings) {
  for (const name of REQUIRED) {
    if (bindings[name] === undefined || bindings[name] === null) {
      throw new Error(`trading-core: missing required context binding "${name}"`);
    }
  }
  registry = Object.freeze({ ...bindings });
  return registry;
}

/** True once `setContext` has run. */
export function isInitialised() {
  return registry !== null;
}

/** Returns the registered bindings, or throws a clear startup error. */
export function getContext() {
  if (!registry) {
    throw new Error(
      'trading-core is not initialised: call initTradingCore() from the host composition root first',
    );
  }
  return registry;
}

/** Sanitised connection string for the module's own pg pool. */
export function getDatabaseUrl() {
  return getContext().databaseUrl;
}

/** Host logger, when one was provided. */
export function getLogger() {
  return registry?.logger ?? null;
}

/** Test helper: drops the registration. */
export function clearContext() {
  registry = null;
}
