import { app } from '../../../src/app.js';

/**
 * The HOST application (OLD), with the trading-core module already mounted.
 *
 * The ported suites used to call `buildApp()` from the source project. Here the
 * host composition root builds the app once at import time, so `buildApp()` is a
 * thin accessor that keeps the ported call sites unchanged:
 *
 *   import { buildApp } from './helpers/app.js';
 *   const app = buildApp();
 *
 * Importing this module also registers the module's context (host auth, CSRF,
 * logger and database URL) through `registerRoutes`, which is why the DB helper
 * imports it first.
 */
export const hostApp = app;

export function buildApp() {
  return app;
}
