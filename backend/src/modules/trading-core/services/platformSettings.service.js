import { logger } from '../config/logger.js';
import {
  DEFAULT_INITIAL_BALANCE,
  INITIAL_BALANCE_MAX_AMOUNT,
  INITIAL_BALANCE_SETTING_KEY,
  WALLET_CURRENCY,
} from '../config/wallet.js';
import { withTransaction } from '../db/pool.js';
import * as auditLog from '../repositories/adminAuditLog.repository.js';
import * as settings from '../repositories/platformSettings.repository.js';
import { AppError } from '../utils/AppError.js';
import { toMoneyString } from '../utils/money.js';
import { parseAmount } from './wallet.service.js';

function toSettingView(row) {
  return {
    amount: row?.value?.amount ?? DEFAULT_INITIAL_BALANCE.amount,
    currency: row?.value?.currency ?? WALLET_CURRENCY,
    updatedAt: row?.updated_at ?? null,
    updatedBy: row?.updated_by ?? null,
  };
}

export async function getInitialBalance() {
  return toSettingView(await settings.findByKey(INITIAL_BALANCE_SETTING_KEY));
}

/**
 * Updates the starting balance for FUTURE registrations only. Existing wallets
 * are never touched — they keep the balance they were created with.
 */
export async function updateInitialBalance({ adminId, amount }) {
  const value = parseAmount(amount, { field: 'amount' });
  if (value.gt(INITIAL_BALANCE_MAX_AMOUNT)) {
    throw AppError.badRequest(
      `The starting balance cannot exceed ${INITIAL_BALANCE_MAX_AMOUNT}`,
      { maxAmount: INITIAL_BALANCE_MAX_AMOUNT },
      'VALIDATION_ERROR',
    );
  }

  const normalised = toMoneyString(value);

  const row = await withTransaction(async (client) => {
    const previous = await settings.findByKey(INITIAL_BALANCE_SETTING_KEY, client);
    const updated = await settings.upsert(
      {
        key: INITIAL_BALANCE_SETTING_KEY,
        value: { amount: normalised, currency: WALLET_CURRENCY },
        updatedBy: adminId,
      },
      client,
    );

    await auditLog.create(
      {
        actorId: adminId,
        action: 'settings.initial_balance',
        targetType: 'platform_setting',
        targetId: null,
        details: {
          key: INITIAL_BALANCE_SETTING_KEY,
          previousAmount: previous?.value?.amount ?? null,
          amount: normalised,
        },
      },
      client,
    );

    return updated;
  });

  logger.info({ adminId, amount: normalised }, 'Initial virtual balance updated');
  return toSettingView(row);
}
