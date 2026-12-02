import {
  DEFAULT_TRADING_CONFIG,
  TRADING_CONFIG_CACHE_TTL_MS,
  TRADING_CONFIG_KEY,
  TRADING_CONFIG_LIMITS,
  TRADING_MODES,
} from '../../config/trading.js';
import { logger } from '../../config/logger.js';
import { pool, withTransaction } from '../../db/pool.js';
import * as auditLog from '../../repositories/adminAuditLog.repository.js';
import * as settings from '../../repositories/platformSettings.repository.js';
import { AppError } from '../../utils/AppError.js';
import { Decimal, toDecimal, toMoneyString } from '../../utils/money.js';

/**
 * trading_config lives in platform_settings. It is read on every placement and
 * execution decision, so the pool path caches it briefly; an admin update
 * invalidates the cache immediately.
 */
let cache = null;

export function invalidateTradingConfigCache() {
  cache = null;
}

function normalise(raw = {}) {
  const merged = { ...DEFAULT_TRADING_CONFIG, ...(raw ?? {}) };

  return {
    mode: TRADING_MODES.includes(merged.mode) ? merged.mode : DEFAULT_TRADING_CONFIG.mode,
    priceBandPercent: String(merged.priceBandPercent ?? DEFAULT_TRADING_CONFIG.priceBandPercent),
    maxOrderValue: toMoneyString(merged.maxOrderValue ?? DEFAULT_TRADING_CONFIG.maxOrderValue),
    pendingOrderExpiryDays: Number(
      merged.pendingOrderExpiryDays ?? DEFAULT_TRADING_CONFIG.pendingOrderExpiryDays,
    ),
    maxPendingOrdersPerUser: Number(
      merged.maxPendingOrdersPerUser ?? DEFAULT_TRADING_CONFIG.maxPendingOrdersPerUser,
    ),
  };
}

/**
 * `getTradingConfig(client?)` — the org is (client?,). A client reads straight
 * from the database inside the caller's transaction; only the pool path caches.
 */
export async function getTradingConfig(first) {
  const client = first && typeof first.query === 'function' ? first : pool;

  if (client === pool && cache && cache.expiresAt > Date.now()) {
    return { ...cache.value };
  }

  const row = await settings.findByKey(TRADING_CONFIG_KEY, client);
  const value = normalise(row?.value);

  if (client === pool) {
    cache = { value, expiresAt: Date.now() + TRADING_CONFIG_CACHE_TTL_MS };
  }
  return { ...value };
}

function validationError(message, details) {
  return AppError.badRequest(message, details, 'VALIDATION_ERROR');
}

function parseBand(value) {
  let band;
  try {
    band = toDecimal(value);
  } catch {
    throw validationError('priceBandPercent must be a decimal string such as "20"');
  }
  if (
    band.lessThan(toDecimal(TRADING_CONFIG_LIMITS.minPriceBandPercent)) ||
    band.greaterThan(toDecimal(TRADING_CONFIG_LIMITS.maxPriceBandPercent))
  ) {
    throw validationError(
      `priceBandPercent must be between ${TRADING_CONFIG_LIMITS.minPriceBandPercent} and ${TRADING_CONFIG_LIMITS.maxPriceBandPercent}`,
    );
  }
  return band.toFixed(band.decimalPlaces() > 4 ? 4 : band.decimalPlaces());
}

function parseMaxOrderValue(value) {
  let amount;
  try {
    amount = toDecimal(value);
  } catch {
    throw validationError('maxOrderValue must be a decimal string such as "10000000.0000"');
  }
  if (
    amount.lessThan(toDecimal(TRADING_CONFIG_LIMITS.minMaxOrderValue)) ||
    amount.greaterThan(toDecimal(TRADING_CONFIG_LIMITS.maxMaxOrderValue))
  ) {
    throw validationError(
      `maxOrderValue must be between ${TRADING_CONFIG_LIMITS.minMaxOrderValue} and ${TRADING_CONFIG_LIMITS.maxMaxOrderValue}`,
    );
  }
  return toMoneyString(amount);
}

function parseIntegerInRange(value, { field, min, max }) {
  const number = Number(value);
  if (!Number.isInteger(number) || number < min || number > max) {
    throw validationError(`${field} must be a whole number between ${min} and ${max}`);
  }
  return number;
}

export function toTradingConfigView(config) {
  return {
    mode: config.mode,
    priceBandPercent: config.priceBandPercent,
    maxOrderValue: config.maxOrderValue,
    pendingOrderExpiryDays: config.pendingOrderExpiryDays,
    maxPendingOrdersPerUser: config.maxPendingOrdersPerUser,
  };
}

/**
 * Replaces the whole config. Audited in the same transaction; a config change
 * only affects decisions made after it commits (never recorded history).
 */
export async function updateTradingConfig({ adminId, input }) {
  const next = {
    mode: input.mode,
    priceBandPercent: parseBand(input.priceBandPercent),
    maxOrderValue: parseMaxOrderValue(input.maxOrderValue),
    pendingOrderExpiryDays: parseIntegerInRange(input.pendingOrderExpiryDays, {
      field: 'pendingOrderExpiryDays',
      min: TRADING_CONFIG_LIMITS.minExpiryDays,
      max: TRADING_CONFIG_LIMITS.maxExpiryDays,
    }),
    maxPendingOrdersPerUser: parseIntegerInRange(input.maxPendingOrdersPerUser, {
      field: 'maxPendingOrdersPerUser',
      min: TRADING_CONFIG_LIMITS.minPendingOrders,
      max: TRADING_CONFIG_LIMITS.maxPendingOrders,
    }),
  };

  if (!TRADING_MODES.includes(next.mode)) {
    throw validationError(`mode must be one of: ${TRADING_MODES.join(', ')}`);
  }

  const result = await withTransaction(async (client) => {
    const previous = await settings.findByKey(TRADING_CONFIG_KEY, client);
    const row = await settings.upsert(
      { key: TRADING_CONFIG_KEY, value: next, updatedBy: adminId },
      client,
    );

    await auditLog.create(
      {
        actorId: adminId,
        action: 'trading.config.update',
        targetType: 'platform_setting',
        targetId: null,
        details: {
          key: TRADING_CONFIG_KEY,
          previous: normalise(previous?.value),
          next,
        },
      },
      client,
    );

    return row;
  });

  invalidateTradingConfigCache();
  logger.info({ adminId, mode: next.mode }, 'Trading configuration updated');
  return toTradingConfigView(normalise(result.value));
}

/** Sanity helper used by tests and the admin page. */
export function assertPositiveDecimal(value, field) {
  const decimal = new Decimal(value);
  if (decimal.lessThanOrEqualTo(0)) throw validationError(`${field} must be greater than zero`);
  return decimal;
}
