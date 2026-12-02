import { Router, type RequestHandler } from "express";
import { setContext } from "./context.js";
import { closePool, pool, primePool } from "./db/pool.js";
import { authenticate, csrfGuard } from "./middleware/authenticate.js";
import { tradingCoreErrorHandler } from "./middleware/errorHandler.js";
import { mountTradingCoreRoutes } from "./routes/index.js";
import { env } from "./config/tradingConfig.js";
import { loadEnabledModules, parseEnabledModules } from "./config/modules.js";
import {
  startScheduler,
  stopSchedulerAndWait,
} from "./services/marketData/scheduler.service.js";
import {
  startTradingScheduler,
  stopTradingSchedulerAndWait,
} from "./services/trading/scheduler.service.js";

/**
 * Trading-core module facade.
 *
 * Everything the module needs from the host application is injected here, once,
 * at startup. The module's own code is plain JavaScript and never imports the
 * host's TypeScript files; it reads these bindings from `context.js`.
 *
 *   const tradingCore = createTradingCoreRouter({
 *     requireAuth,                       // host session authentication
 *     requireRole,                       // host role guard (USER/ADMIN)
 *     requireCsrf,                       // host CSRF guard (X-CSRF-Token)
 *     databaseUrl: getConfig().databaseUrl,
 *   });
 *   app.use("/api", noCache, tradingCore);
 *
 * The mount line must come AFTER the host's own routers so that existing paths
 * keep winning, and after the host's global middleware (JSON parser, cookies,
 * CORS, security headers). CSRF is applied per request by this router because
 * the host applies it per route rather than globally.
 */

/** Minimal structured-logger surface used by the ported code. */
export interface TradingCoreLogger {
  trace?: (...args: unknown[]) => void;
  debug?: (...args: unknown[]) => void;
  info?: (...args: unknown[]) => void;
  warn?: (...args: unknown[]) => void;
  error?: (...args: unknown[]) => void;
  fatal?: (...args: unknown[]) => void;
}

export interface TradingCoreOptions {
  /** The host's authenticated-session middleware (`requireAuth`). */
  requireAuth: RequestHandler;
  /** The host's role guard, taking the host's role names (`USER` | `ADMIN`). */
  requireRole: (...roles: Array<"USER" | "ADMIN">) => RequestHandler;
  /** The host's CSRF guard (`requireCsrf`). */
  requireCsrf: RequestHandler;
  /** Sanitised connection string (the host's `DATABASE_URL`). */
  databaseUrl: string;
  /** Optional list of enabled modules (overrides env). */
  enabledModules?: string[];
  /** Optional host logger; `console` is used when absent. */
  logger?: TradingCoreLogger;
}

/** The user shape the module's controllers rely on. */
export interface TradingCoreUser {
  id: string;
  role: "user" | "admin";
  email: string;
}

interface HostRequest {
  auth?: {
    user: { id: string; email: string; role: "USER" | "ADMIN" };
  };
  user?: TradingCoreUser;
}

/**
 * Maps the host's authenticated session onto the module's user shape.
 *
 * The host's session resolver already refuses revoked, expired, suspended
 * (`isActive = false`) and deleted accounts, so a deactivated account never
 * reaches this point: it is rejected with the host's own 401 before the module
 * runs. No extra query is needed here.
 */
const attachTradingUser: RequestHandler = (req, _res, next) => {
  const host = req as unknown as HostRequest;

  if (!host.auth) {
    next();
    return;
  }

  host.user = {
    id: host.auth.user.id,
    role: host.auth.user.role === "ADMIN" ? "admin" : "user",
    email: host.auth.user.email,
  };

  next();
};

/** Module roles are lowercase; the host's guard expects its own enum. */
function hostRoles(roles: string[]): Array<"USER" | "ADMIN"> {
  return roles.map((role) => (role.toLowerCase() === "admin" ? "ADMIN" : "USER"));
}

let initialised = false;
let enabledModulesState: string[] = [];

export function getEnabledModules(): string[] {
  return enabledModulesState;
}

/**
 * Registers the host bindings and validates the module configuration.
 *
 * Throws on an invalid configuration (including the production mock-provider
 * guard) instead of calling `process.exit`, so the host decides how to fail.
 * Safe to call more than once; the last registration wins.
 */
export function initTradingCore(options: TradingCoreOptions): void {
  if (!options.databaseUrl || options.databaseUrl.trim() === "") {
    throw new Error("trading-core: databaseUrl is required");
  }

  // `env` is parsed at import time; touching it here makes a bad configuration
  // fail during startup rather than on the first request.
  void env;

  if (options.enabledModules) {
    enabledModulesState = parseEnabledModules(options.enabledModules);
  } else {
    enabledModulesState = loadEnabledModules(process.env);
  }

  setContext({
    authenticate: [options.requireAuth, attachTradingUser],
    csrf: options.requireCsrf,
    requireRole: (...roles: string[]) => options.requireRole(...hostRoles(roles)),
    databaseUrl: options.databaseUrl,
    logger: options.logger ?? null,
  });

  // Creates the pool objects without opening a connection.
  primePool();
  initialised = true;

  // Start the market and trading schedulers only when explicitly enabled, the
  // owning module is live, and we are not in the test environment.
  // Single-process assumption; advisory locks make multi-instance safe.
  if (
    enabledModulesState.includes('market') &&
    env.ENABLE_SCHEDULER === true &&
    env.isTest !== true
  ) {
    startScheduler();
  }
  if (
    enabledModulesState.includes('trading') &&
    env.ENABLE_SCHEDULER === true &&
    env.isTest !== true
  ) {
    startTradingScheduler();
  }
}

/** True once `initTradingCore` has registered the host bindings. */
export function isTradingCoreInitialised(): boolean {
  return initialised;
}

/**
 * Builds the module router.
 *
 * Each prefix is authenticated and CSRF-guarded explicitly so that unknown
 * `/api/*` paths still fall through to the host's 404 handler instead of
 * turning into 401s. `/api/admin/*` additionally requires the host ADMIN role.
 */
export function createTradingCoreRouter(options?: TradingCoreOptions): Router {
  if (options) {
    initTradingCore(options);
  } else if (!initialised) {
    throw new Error(
      "trading-core: initTradingCore(options) must run before createTradingCoreRouter()",
    );
  }

  const router = Router();
  const guard: RequestHandler[] = [authenticate, csrfGuard];
  const schedulerEnabled = env.ENABLE_SCHEDULER === true && env.isTest !== true;

  mountTradingCoreRoutes(router, guard, getEnabledModules(), { schedulerEnabled });

  // The module's own error boundary: AppError, ZodError and unknown failures
  // become the host's error envelope.
  router.use(tradingCoreErrorHandler);

  return router;
}

/** Closes the module's database pool. Call from the host's shutdown hook. */
export async function shutdownTradingCore(): Promise<void> {
  initialised = false;
  await Promise.all([stopSchedulerAndWait(10000), stopTradingSchedulerAndWait(10000)]);
  await closePool();
}

export interface TradingCoreHealth {
  ok: boolean;
  database: { reachable: boolean; error?: string };
  schema: {
    present: boolean;
    migrations: number;
    userDirectory: boolean;
  };
}

/**
 * Readiness probe for the module. Returns a plain object; it registers no route.
 *
 * Verifies that the `trading` schema exists, that migrations have been applied
 * and that the `user_directory` view (added with the server phase) is present.
 */
export async function tradingCoreHealth(): Promise<TradingCoreHealth> {
  const health: TradingCoreHealth = {
    ok: false,
    database: { reachable: false },
    schema: { present: false, migrations: 0, userDirectory: false },
  };

  try {
    await pool.query("SELECT 1");
    health.database.reachable = true;
  } catch (error) {
    health.database.error = error instanceof Error ? error.message : "unknown error";
    return health;
  }

  const result = await pool.query<{
    present: boolean;
    migrations: string;
    user_directory: boolean;
  }>(
    `SELECT
       to_regnamespace('trading') IS NOT NULL AS present,
       COALESCE((SELECT count(*)::text FROM trading.trading_migrations), '0') AS migrations,
       to_regclass('trading.user_directory') IS NOT NULL AS user_directory`,
  );

  const row = result.rows[0];
  if (row) {
    health.schema.present = row.present === true;
    health.schema.migrations = Number(row.migrations ?? "0");
    health.schema.userDirectory = row.user_directory === true;
  }

  health.ok = health.database.reachable && health.schema.present && health.schema.userDirectory;
  return health;
}
