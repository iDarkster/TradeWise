import { logger } from '../config/logger.js';
import {
  ADMIN_ADJUSTMENT_MAX_AMOUNT,
  ADMIN_WALLET_RECENT_ENTRIES,
  DEFAULT_INITIAL_BALANCE,
  INITIAL_BALANCE_SETTING_KEY,
  MAX_AMOUNT_DECIMAL_PLACES,
  MAX_AMOUNT_INTEGER_DIGITS,
  TRANSACTIONS_DEFAULT_PAGE_SIZE,
  TRANSACTIONS_MAX_PAGE_SIZE,
  WALLET_ENTRY_TYPES,
} from '../config/wallet.js';
import { pool, withTransaction } from '../db/pool.js';
import * as auditLog from '../repositories/adminAuditLog.repository.js';
import * as settings from '../repositories/platformSettings.repository.js';
import * as wallets from '../repositories/wallet.repository.js';
import * as ledger from '../repositories/walletTransaction.repository.js';
import { AppError } from '../utils/AppError.js';
import { Decimal, add, toDecimal, toMoneyString } from '../utils/money.js';

/**
 * INTERNAL WALLET API — used by the trading module (Module 4+).
 *
 * Every mutating function takes a pg `client` and therefore runs inside the
 * CALLER's transaction: the wallet change and whatever the caller writes (an
 * order row, an audit entry) commit or roll back together. No function opens
 * its own transaction except `getOrCreateWallet` / `backfillWallets`, which are
 * read/repair paths.
 *
 * PROJECT-WIDE LOCK ORDER (documented in the README, enforced by convention):
 *   orders -> wallets -> holdings
 * A function may lock at most ONE wallet, so wallet-vs-wallet deadlocks are
 * impossible; future modules must take their locks in the order above.
 *
 * Every movement locks the wallet row (`SELECT ... FOR UPDATE`), validates the
 * result, updates the balances and appends exactly one ledger entry whose
 * *_after columns equal the new balances. There is no API that sets a balance.
 */

const ZERO = new Decimal(0);

const AMOUNT_PATTERN = new RegExp(
  `^\\d{1,${MAX_AMOUNT_INTEGER_DIGITS}}(\\.\\d{1,${MAX_AMOUNT_DECIMAL_PLACES}})?$`,
);

function validationError(message, details) {
  return AppError.badRequest(message, details, 'VALIDATION_ERROR');
}

/**
 * Parses a decimal STRING (never a JSON number) into a Decimal.
 * Rejects NaN, exponents, >4dp, >14 integer digits and — depending on the
 * flags — zero and negatives.
 */
export function parseAmount(
  value,
  { allowNegative = false, allowZero = false, field = 'amount' } = {},
) {
  if (typeof value !== 'string') {
    throw validationError(`${field} must be a decimal string such as "5000.00"`);
  }
  const text = value.trim();
  const negative = allowNegative && text.startsWith('-');
  const body = negative ? text.slice(1) : text;

  if (!AMOUNT_PATTERN.test(body)) {
    throw validationError(
      `${field} must be a positive decimal with at most ${MAX_AMOUNT_DECIMAL_PLACES} decimal places and ${MAX_AMOUNT_INTEGER_DIGITS} integer digits`,
    );
  }

  const decimal = new Decimal(negative ? `-${body}` : body);
  if (!allowZero && decimal.isZero()) {
    throw validationError(`${field} must be greater than zero`);
  }
  return decimal;
}

function normaliseDescription(value) {
  if (typeof value !== 'string') {
    throw validationError('description must be a string');
  }
  const text = value.trim();
  if (text.length < 1 || text.length > 300) {
    throw validationError('description must be between 1 and 300 characters');
  }
  return text;
}

export function normaliseIdempotencyKey(value) {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string') {
    throw validationError('idempotencyKey must be a string');
  }
  const key = value.trim();
  if (key.length < 1 || key.length > 100) {
    throw validationError('idempotencyKey must be between 1 and 100 characters');
  }
  return key;
}

function assertEntryType(entryType) {
  if (!WALLET_ENTRY_TYPES.includes(entryType)) {
    throw validationError(`Unknown wallet entry type: ${entryType}`);
  }
}

export function initialCreditKey(userId) {
  return `initial-credit:${userId}`;
}

export function toWalletView(row) {
  if (!row) return null;
  return {
    walletId: row.id,
    currency: row.currency.trim(),
    availableBalance: row.available_balance,
    reservedBalance: row.reserved_balance,
    totalBalance: row.total_balance,
    updatedAt: row.updated_at,
  };
}

export function toTransactionView(row) {
  return {
    id: row.id,
    entryType: row.entry_type,
    availableDelta: row.available_delta,
    reservedDelta: row.reserved_delta,
    availableAfter: row.available_after,
    reservedAfter: row.reserved_after,
    description: row.description,
    referenceType: row.reference_type,
    referenceId: row.reference_id,
    createdAt: row.created_at,
  };
}

async function lockWallet(client, target) {
  const wallet = target?.walletId
    ? await wallets.findByIdForUpdate(target.walletId, client)
    : await wallets.findByUserIdForUpdate(target?.userId, client);

  if (!wallet) {
    throw AppError.notFound('No wallet exists for this account.', undefined, 'WALLET_NOT_FOUND');
  }
  return wallet;
}

/**
 * The single mutation primitive. All five public movements funnel through it so
 * locking, idempotency, validation and ledger writing cannot drift apart.
 */
async function move(client, target, spec) {
  assertEntryType(spec.entryType);
  const description = normaliseDescription(spec.description);
  const idempotencyKey = normaliseIdempotencyKey(spec.idempotencyKey);
  const availableDelta = toDecimal(spec.availableDelta);
  const reservedDelta = toDecimal(spec.reservedDelta);

  if (availableDelta.isZero() && reservedDelta.isZero()) {
    throw validationError('A wallet entry must change the available or reserved balance');
  }

  const wallet = await lockWallet(client, target);

  if (idempotencyKey) {
    const existing = await ledger.findByIdempotencyKey(wallet.id, idempotencyKey, client);
    if (existing) {
      const sameRequest =
        existing.entry_type === spec.entryType &&
        toDecimal(existing.available_delta).eq(availableDelta) &&
        toDecimal(existing.reserved_delta).eq(reservedDelta);

      if (!sameRequest) {
        throw AppError.conflict(
          'This idempotency key was already used for a different wallet operation.',
          undefined,
          'IDEMPOTENCY_KEY_REUSED',
        );
      }

      return { entry: toTransactionView(existing), replayed: true };
    }
  }

  const availableAfter = add(wallet.available_balance, availableDelta);
  const reservedAfter = add(wallet.reserved_balance, reservedDelta);

  // Reserved funds are held for pending orders and are NOT spendable.
  if (availableAfter.lessThan(0)) {
    throw AppError.conflict(
      'Not enough available balance for this operation.',
      {
        availableBalance: wallet.available_balance,
        requestedAmount: toMoneyString(availableDelta.abs()),
      },
      'INSUFFICIENT_FUNDS',
    );
  }
  if (reservedAfter.lessThan(0)) {
    throw AppError.conflict(
      'The reserved balance does not cover this operation.',
      {
        reservedBalance: wallet.reserved_balance,
        requestedAmount: toMoneyString(reservedDelta.abs()),
      },
      'RESERVED_FUNDS_MISMATCH',
    );
  }

  await wallets.updateBalances(
    wallet.id,
    {
      availableBalance: toMoneyString(availableAfter),
      reservedBalance: toMoneyString(reservedAfter),
    },
    client,
  );

  const row = await ledger.insert(
    {
      walletId: wallet.id,
      entryType: spec.entryType,
      availableDelta: toMoneyString(availableDelta),
      reservedDelta: toMoneyString(reservedDelta),
      availableAfter: toMoneyString(availableAfter),
      reservedAfter: toMoneyString(reservedAfter),
      description,
      referenceType: spec.referenceType ?? null,
      referenceId: spec.referenceId ?? null,
      idempotencyKey,
      createdBy: spec.actorId ?? null,
      metadata: spec.metadata ?? {},
    },
    client,
  );

  return { entry: toTransactionView(row), replayed: false };
}

function movementSpec(input, entryType, availableDelta, reservedDelta) {
  return {
    entryType,
    availableDelta,
    reservedDelta,
    description: input.description,
    referenceType: input.referenceType,
    referenceId: input.referenceId,
    idempotencyKey: input.idempotencyKey,
    actorId: input.actorId,
    metadata: input.metadata,
  };
}

/** available += amount */
export function credit(client, target, input) {
  const amount = parseAmount(input.amount);
  return move(client, target, movementSpec(input, input.entryType ?? 'ADMIN_CREDIT', amount, ZERO));
}

/** available -= amount; reserved funds are not spendable. */
export function debit(client, target, input) {
  const amount = parseAmount(input.amount);
  return move(
    client,
    target,
    movementSpec(input, input.entryType ?? 'ADMIN_DEBIT', amount.negated(), ZERO),
  );
}

/** available -= amount, reserved += amount (a pending buy order). */
export function reserve(client, target, input) {
  const amount = parseAmount(input.amount);
  return move(
    client,
    target,
    movementSpec(input, input.entryType ?? 'ORDER_RESERVE', amount.negated(), amount),
  );
}

/** reserved -= amount, available += amount (order cancelled or expired). */
export function release(client, target, input) {
  const amount = parseAmount(input.amount);
  return move(
    client,
    target,
    movementSpec(input, input.entryType ?? 'ORDER_RELEASE', amount, amount.negated()),
  );
}

/**
 * reserved -= reservedAmount, available += availableDelta (which may be
 * negative for a settlement shortfall or positive when returning reserve
 * excess). Used by BUY_SETTLEMENT, and by SELL_SETTLEMENT with
 * reservedAmount "0".
 */
export function settle(client, target, input) {
  const reservedAmount = parseAmount(input.reservedAmount ?? '0', {
    allowZero: true,
    field: 'reservedAmount',
  });
  const availableDelta = parseAmount(input.availableDelta ?? '0', {
    allowNegative: true,
    allowZero: true,
    field: 'availableDelta',
  });

  return move(
    client,
    target,
    movementSpec(
      input,
      input.entryType ?? 'BUY_SETTLEMENT',
      availableDelta,
      reservedAmount.negated(),
    ),
  );
}

/**
 * Creates the wallet and credits the configured starting balance. Safe to call
 * twice (and concurrently): the wallet insert and the ledger entry are both
 * keyed, so the second call replays the original entry.
 */
export async function createWalletWithInitialCredit(client, userId) {
  await client.query(
    "SELECT pg_advisory_xact_lock(hashtextextended('wallet-create:' || $1, 0))",
    [userId],
  );
  const setting = await settings.findByKey(INITIAL_BALANCE_SETTING_KEY, client);
  const amountText = setting?.value?.amount ?? DEFAULT_INITIAL_BALANCE.amount;
  const currency = setting?.value?.currency ?? DEFAULT_INITIAL_BALANCE.currency;
  const amount = parseAmount(String(amountText), { field: 'initial balance' });

  await wallets.insertIfAbsent({ userId, currency }, client);
  const wallet = await lockWallet(client, { userId });

  const result = await move(
    client,
    { walletId: wallet.id },
    {
      entryType: 'INITIAL_CREDIT',
      availableDelta: amount,
      reservedDelta: ZERO,
      description: 'Initial virtual balance',
      referenceType: 'system',
      idempotencyKey: initialCreditKey(userId),
      metadata: { source: 'registration' },
    },
  );

  const updated = await wallets.findByUserId(userId, client);
  return { wallet: toWalletView(updated), entry: result.entry, replayed: result.replayed };
}

/**
 * Read path used by GET /api/wallet. Should a user somehow have no wallet it is
 * created with the initial credit in its own transaction, so the page heals
 * instead of failing.
 */
export async function getOrCreateWallet(userId) {
  const existing = await wallets.findByUserId(userId);
  if (existing) return toWalletView(existing);

  await withTransaction((client) => createWalletWithInitialCredit(client, userId));
  const created = await wallets.findByUserId(userId);
  return toWalletView(created);
}

export async function getWalletSummary(userId) {
  return getOrCreateWallet(userId);
}

function parseDateRange({
  from,
  to,
  order = 'desc',
  page = 1,
  pageSize = TRANSACTIONS_DEFAULT_PAGE_SIZE,
}) {
  if (from && to && from > to) {
    throw validationError('from must be on or before to');
  }
  const size = Math.min(Math.max(1, Number(pageSize) || 1), TRANSACTIONS_MAX_PAGE_SIZE);
  const currentPage = Math.max(1, Number(page) || 1);

  return {
    from: from ?? null,
    to: to ?? null,
    order: order === 'asc' ? 'asc' : 'desc',
    page: currentPage,
    pageSize: size,
    limit: size,
    offset: (currentPage - 1) * size,
  };
}

async function pagedTransactions(walletId, query, client = pool) {
  const params = parseDateRange(query);
  const [rows, total] = await Promise.all([
    ledger.listTransactions(
      {
        walletId,
        types: query.types,
        from: params.from,
        to: params.to,
        order: params.order,
        limit: params.limit,
        offset: params.offset,
      },
      client,
    ),
    ledger.countTransactions(
      { walletId, types: query.types, from: params.from, to: params.to },
      client,
    ),
  ]);

  return {
    data: rows.map(toTransactionView),
    meta: { page: params.page, pageSize: params.pageSize, total },
  };
}

/** A user can only ever page through their own wallet. */
export async function listTransactionsForUser(userId, query = {}) {
  const wallet = await getOrCreateWallet(userId);
  return pagedTransactions(wallet.walletId, query);
}

export async function getWalletForAdmin(userId) {
  const wallet = await wallets.findByUserId(userId);
  if (!wallet) {
    throw AppError.notFound('No wallet exists for this account.', undefined, 'WALLET_NOT_FOUND');
  }

  const recent = await ledger.findLatest(wallet.id, ADMIN_WALLET_RECENT_ENTRIES);
  return {
    wallet: toWalletView(wallet),
    transactions: recent.map(toTransactionView),
  };
}

export async function listTransactionsForAdmin(userId, query = {}) {
  const wallet = await wallets.findByUserId(userId);
  if (!wallet) {
    throw AppError.notFound('No wallet exists for this account.', undefined, 'WALLET_NOT_FOUND');
  }
  return pagedTransactions(wallet.id, query);
}

/**
 * Admin credit/debit. One transaction writes the ledger entry, the balance
 * change and the audit row; the per-adjustment cap is enforced here so no route
 * can bypass it.
 */
export async function adjustWallet({ adminId, userId, direction, amount, reason, idempotencyKey }) {
  const value = parseAmount(amount);
  if (value.gt(ADMIN_ADJUSTMENT_MAX_AMOUNT)) {
    throw validationError(`A single adjustment cannot exceed ${ADMIN_ADJUSTMENT_MAX_AMOUNT}`, {
      maxAmount: ADMIN_ADJUSTMENT_MAX_AMOUNT,
    });
  }

  const result = await withTransaction(async (client) => {
    let wallet = await wallets.findByUserIdForUpdate(userId, client);
    if (!wallet) {
      const { rows: userRows } = await client.query(
        'SELECT id FROM trading.user_directory WHERE id = $1',
        [userId],
      );
      if (userRows.length === 0) {
        throw AppError.notFound('No account found for this user.', undefined, 'WALLET_NOT_FOUND');
      }
      await createWalletWithInitialCredit(client, userId);
      wallet = await wallets.findByUserIdForUpdate(userId, client);
    }

    const entryType = direction === 'credit' ? 'ADMIN_CREDIT' : 'ADMIN_DEBIT';
    // The ledger description is the admin's reason (validated 3-200 chars), so
    // history explains WHY the balance changed, not just which type it was.
    const description = reason;

    const movement =
      direction === 'credit'
        ? await credit(
            client,
            { walletId: wallet.id },
            {
              amount: toMoneyString(value),
              entryType,
              description,
              referenceType: 'admin_adjustment',
              referenceId: userId,
              idempotencyKey,
              actorId: adminId,
              metadata: { reason, direction },
            },
          )
        : await debit(
            client,
            { walletId: wallet.id },
            {
              amount: toMoneyString(value),
              entryType,
              description,
              referenceType: 'admin_adjustment',
              referenceId: userId,
              idempotencyKey,
              actorId: adminId,
              metadata: { reason, direction },
            },
          );

    if (!movement.replayed) {
      await auditLog.create(
        {
          actorId: adminId,
          action: 'wallet.adjust',
          targetType: 'user',
          targetId: userId,
          details: {
            direction,
            amount: toMoneyString(value),
            reason,
            entryId: movement.entry.id,
          },
        },
        client,
      );
      logger.info(
        { adminId, userId, direction, entryId: movement.entry.id },
        'Wallet adjustment applied',
      );
    }

    const updated = await wallets.findByUserId(userId, client);
    return {
      wallet: toWalletView(updated),
      entry: movement.entry,
      replayed: movement.replayed,
    };
  });

  return result;
}

/**
 * Creates any missing wallets with the current initial balance. Idempotent and
 * safe to run repeatedly (`npm run wallet:backfill`).
 */
export async function backfillWallets() {
  const userIds = await wallets.findUserIdsWithoutWallet();
  let created = 0;

  for (const userId of userIds) {
    // One transaction per user: a single bad row cannot block the rest.
    const result = await withTransaction((client) => createWalletWithInitialCredit(client, userId));
    if (!result.replayed) created += 1;
  }

  logger.info(
    { usersChecked: userIds.length, walletsCreated: created },
    'Wallet backfill complete',
  );
  return {
    usersChecked: userIds.length,
    walletsCreated: created,
    walletsSkipped: userIds.length - created,
  };
}
