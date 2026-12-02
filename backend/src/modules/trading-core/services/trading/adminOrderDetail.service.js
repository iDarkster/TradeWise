import { pool } from '../../db/pool.js';
import * as holdings from '../../repositories/holdingTransaction.repository.js';
import * as instruments from '../../repositories/instrument.repository.js';
import * as orders from '../../repositories/order.repository.js';
import * as trades from '../../repositories/trade.repository.js';
import { AppError } from '../../utils/AppError.js';
import { toOrderView, toTradeView } from './orderViews.js';

/**
 * Display data for one account, read through the `trading.user_directory`
 * view (a read-only projection of public."User" + public."Profile").
 */
async function findUserById(userId, client = pool) {
  const { rows } = await client.query(
    `SELECT id, email, full_name FROM trading.user_directory WHERE id = $1`,
    [userId],
  );
  return rows[0] ?? null;
}

async function ledgerEntries(referenceType, referenceId, client = pool) {
  const { rows } = await client.query(
    `SELECT id, entry_type, available_delta, reserved_delta, created_at
       FROM wallet_transactions
      WHERE reference_type = $1 AND reference_id = $2
      ORDER BY created_at, id`,
    [referenceType, referenceId],
  );
  return rows.map((row) => ({
    id: row.id,
    entryType: row.entry_type,
    availableDelta: row.available_delta,
    reservedDelta: row.reserved_delta,
    createdAt: row.created_at,
  }));
}

export async function getOrderDetail(orderId) {
  const order = await orders.findById(orderId);
  if (!order) throw AppError.notFound('Order not found', undefined, 'ORDER_NOT_FOUND');

  const [user, instrument, trade] = await Promise.all([
    findUserById(order.user_id),
    instruments.findById(order.instrument_id),
    trades.findByOrderId(order.id),
  ]);

  const walletEntries = [
    ...(await ledgerEntries('order', order.id)),
    ...(trade ? await ledgerEntries('trade', trade.id) : []),
  ];
  const holdingEntries = [
    ...(await holdings.findByReference('order', order.id)),
    ...(trade ? await holdings.findByReference('trade', trade.id) : []),
  ];

  return {
    order: toOrderView(order, { instrument, trade }),
    user: user ? { id: user.id, fullName: user.full_name, email: user.email } : null,
    instrument: instrument
      ? {
          id: instrument.id,
          symbol: instrument.symbol,
          exchange: instrument.exchange,
          name: instrument.name ?? instrument.symbol,
        }
      : null,
    trade: trade ? toTradeView(trade, instrument) : null,
    walletEntries,
    holdingEntries: holdingEntries.map((row) => ({
      id: row.id,
      entryType: row.entry_type,
      quantityDelta: row.quantity_delta,
      reservedQuantityDelta: row.reserved_quantity_delta,
      investedDelta: row.invested_delta,
      buyChargesDelta: row.buy_charges_delta,
      referenceType: row.reference_type,
      referenceId: row.reference_id,
      createdAt: row.created_at,
    })),
  };
}
