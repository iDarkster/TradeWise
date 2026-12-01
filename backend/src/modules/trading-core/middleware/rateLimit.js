import rateLimit, { ipKeyGenerator } from 'express-rate-limit';

const WINDOW_MS = 15 * 60 * 1000;

const registry = [];

function tooManyRequestsHandler(_req, res) {
  res.status(429).json({
    success: false,
    error: {
      code: 'RATE_LIMITED',
      message: 'Too many requests. Please wait a few minutes and try again.',
    },
  });
}

function createLimiter({ windowMs = WINDOW_MS, limit, message }) {
  const limiter = rateLimit({
    windowMs,
    limit,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    handler: tooManyRequestsHandler,
    ...(message ? { message } : {}),
  });
  registry.push(limiter);
  return limiter;
}

// The isolated E2E suite creates many accounts from one IP in a few minutes.
// Production defaults stay at 20; only the dedicated suite opts out.
const AUTH_ATTEMPT_LIMIT = process.env.E2E_RELAX_RATE_LIMITS === 'true' ? 500 : 20;

/** 20 login attempts per IP per 15 minutes (500 for the isolated E2E suite). */
export const loginLimiter = createLimiter({ limit: AUTH_ATTEMPT_LIMIT });

/** 20 registrations per IP per 15 minutes (500 for the isolated E2E suite). */
export const registerLimiter = createLimiter({ limit: AUTH_ATTEMPT_LIMIT });

/** Password-reset requests are stricter: 5 per IP per 15 minutes. */
export const forgotPasswordLimiter = createLimiter({ limit: 5 });

/** 10 reset submissions per IP per 15 minutes. */
export const resetPasswordLimiter = createLimiter({ limit: 10 });

/** Market reads: 300 requests per minute per IP. */
export const marketLimiter = createLimiter({ windowMs: 60 * 1000, limit: 300 });

/**
 * Admin wallet adjustments: 30 per minute per ADMIN (not per IP), because every
 * call moves virtual money. `ipKeyGenerator` normalises the IPv6 fallback.
 */
export const adminWalletAdjustLimiter = createLimiter({
  windowMs: 60 * 1000,
  limit: 30,
  keyGenerator: (req) => req.user?.id ?? ipKeyGenerator(req.ip),
});

/**
 * Charge estimates: 120 per minute per signed-in user. The route is behind
 * authenticate, so the user id is always available.
 */
export const chargeEstimateLimiter = createLimiter({
  windowMs: 60 * 1000,
  limit: 120,
  keyGenerator: (req) => req.user?.id ?? ipKeyGenerator(req.ip),
});

/**
 * Order placement: 30 per minute per user. Reads (lists, portfolio) are not
 * limited by this; only the mutation that moves virtual money shares.
 */
export const orderPlacementLimiter = createLimiter({
  windowMs: 60 * 1000,
  limit: 30,
  keyGenerator: (req) => req.user?.id ?? ipKeyGenerator(req.ip),
});

/**
 * CSV export: 10 downloads per minute per user. Each one can scan 10,000 rows,
 * so it is bounded more tightly than ordinary reads.
 */
export const tradesExportLimiter = createLimiter({
  windowMs: 60 * 1000,
  limit: 10,
  keyGenerator: (req) => req.user?.id ?? ipKeyGenerator(req.ip),
});

/**
 * Watchlist writes: 60 per minute per user. Reads are not limited here; this
 * covers create/rename/delete and add/remove item.
 */
export const watchlistWriteLimiter = createLimiter({
  windowMs: 60 * 1000,
  limit: 60,
  keyGenerator: (req) => req.user?.id ?? ipKeyGenerator(req.ip),
});

/** Price-alert creation: 30 per minute per user. */
export const alertCreateLimiter = createLimiter({
  windowMs: 60 * 1000,
  limit: 30,
  keyGenerator: (req) => req.user?.id ?? ipKeyGenerator(req.ip),
});

/** Analytics reads: 120 per minute per signed-in user. */
export const analyticsReadLimiter = createLimiter({
  windowMs: 60 * 1000,
  limit: 120,
  keyGenerator: (req) => req.user?.id ?? ipKeyGenerator(req.ip),
});

/** Analytics CSV export: 10 per minute per user. */
export const analyticsExportLimiter = createLimiter({
  windowMs: 60 * 1000,
  limit: 10,
  keyGenerator: (req) => req.user?.id ?? ipKeyGenerator(req.ip),
});

/** Learning progress writes: 60 per minute per user. */
export const learningWriteLimiter = createLimiter({
  windowMs: 60 * 1000,
  limit: 60,
  keyGenerator: (req) => req.user?.id ?? ipKeyGenerator(req.ip),
});

/** Learning content administration: 60 per minute per admin. */
export const learningAdminLimiter = createLimiter({
  windowMs: 60 * 1000,
  limit: 60,
  keyGenerator: (req) => req.user?.id ?? ipKeyGenerator(req.ip),
});

/** Starting a quiz attempt: 20 per minute per user. */
export const quizStartLimiter = createLimiter({
  windowMs: 60 * 1000,
  limit: 20,
  keyGenerator: (req) => req.user?.id ?? ipKeyGenerator(req.ip),
});

/** Autosaving an answer: 180 per minute per user. */
export const quizAutosaveLimiter = createLimiter({
  windowMs: 60 * 1000,
  limit: 180,
  keyGenerator: (req) => req.user?.id ?? ipKeyGenerator(req.ip),
});

/** Submitting an attempt: 30 per minute per user. */
export const quizSubmitLimiter = createLimiter({
  windowMs: 60 * 1000,
  limit: 30,
  keyGenerator: (req) => req.user?.id ?? ipKeyGenerator(req.ip),
});

/** Quiz authoring: 60 per minute per admin. */
export const quizAdminLimiter = createLimiter({
  windowMs: 60 * 1000,
  limit: 60,
  keyGenerator: (req) => req.user?.id ?? ipKeyGenerator(req.ip),
});

/** Leaderboard reads: 120 per minute per user. */
export const leaderboardReadLimiter = createLimiter({
  windowMs: 60 * 1000,
  limit: 120,
  keyGenerator: (req) => req.user?.id ?? ipKeyGenerator(req.ip),
});

/** Leaderboard identity changes: 10 per minute per user. */
export const leaderboardWriteLimiter = createLimiter({
  windowMs: 60 * 1000,
  limit: 10,
  keyGenerator: (req) => req.user?.id ?? ipKeyGenerator(req.ip),
});

/** Achievement reads: 120 per minute per user. */
export const achievementsReadLimiter = createLimiter({
  windowMs: 60 * 1000,
  limit: 120,
  keyGenerator: (req) => req.user?.id ?? ipKeyGenerator(req.ip),
});

/** Leaderboard moderation: 60 per minute per admin. */
export const leaderboardAdminLimiter = createLimiter({
  windowMs: 60 * 1000,
  limit: 60,
  keyGenerator: (req) => req.user?.id ?? ipKeyGenerator(req.ip),
});

/** Achievement administration: 60 per minute per admin. */
export const achievementsAdminLimiter = createLimiter({
  windowMs: 60 * 1000,
  limit: 60,
  keyGenerator: (req) => req.user?.id ?? ipKeyGenerator(req.ip),
});

/** Admin console reads: 120 per minute per admin. */
export const adminReadLimiter = createLimiter({
  windowMs: 60 * 1000,
  limit: 120,
  keyGenerator: (req) => req.user?.id ?? ipKeyGenerator(req.ip),
});

/** Admin console writes: 60 per minute per admin. */
export const adminWriteLimiter = createLimiter({
  windowMs: 60 * 1000,
  limit: 60,
  keyGenerator: (req) => req.user?.id ?? ipKeyGenerator(req.ip),
});

/** Audit CSV export: 10 per minute per admin. */
export const auditExportLimiter = createLimiter({
  windowMs: 60 * 1000,
  limit: 10,
  keyGenerator: (req) => req.user?.id ?? ipKeyGenerator(req.ip),
});

/** Notification mutations: 120 per minute per user. */
export const notificationMutationLimiter = createLimiter({
  windowMs: 60 * 1000,
  limit: 120,
  keyGenerator: (req) => req.user?.id ?? ipKeyGenerator(req.ip),
});

/**
 * Test helper: clears the in-memory counters for loopback addresses so each
 * test starts from a clean window.
 */
export function resetRateLimits() {
  for (const limiter of registry) {
    for (const key of ['127.0.0.1', '::1', '::ffff:127.0.0.1']) {
      limiter.resetKey(key);
    }
  }
}
