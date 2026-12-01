import * as tradeRows from '../../repositories/trade.repository.js';

/**
 * Trade history CSV (A4).
 *
 * The export is bounded at 10,000 rows, so it is built in memory and streamed
 * as one response. Every text cell is quoted/escaped per RFC 4180, and any cell
 * that a spreadsheet could execute is prefixed with a single quote.
 */
export const EXPORT_MAX_ROWS = 10_000;

export const CSV_COLUMNS = [
  'trade_id',
  'order_id',
  'executed_at',
  'symbol',
  'exchange',
  'side',
  'quantity',
  'price',
  'turnover',
  'total_charges',
  'net_amount',
  'cost_basis',
  'allocated_buy_charges',
  'gross_pnl',
  'net_pnl',
  'charge_schedule_version',
  'executed_while_market_closed',
];

const NUMERIC_COLUMNS = new Set([
  'quantity',
  'price',
  'turnover',
  'total_charges',
  'net_amount',
  'cost_basis',
  'allocated_buy_charges',
  'gross_pnl',
  'net_pnl',
]);

const INJECTION_PREFIX = /^[=+\-@\t\r]/;

/** RFC-4180 quoting plus spreadsheet formula neutralisation. */
export function escapeCsvCell(value, { numeric = false } = {}) {
  if (value === null || value === undefined) return '';
  let text = String(value);

  if (!numeric && INJECTION_PREFIX.test(text)) {
    text = `'${text}`;
  }

  if (/[",\n\r]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

function rowToCells(row) {
  return {
    trade_id: row.id,
    order_id: row.order_id,
    executed_at: row.executed_at?.toISOString?.() ?? row.executed_at,
    symbol: row.symbol,
    exchange: row.exchange,
    side: row.side,
    quantity: row.quantity,
    price: row.price,
    turnover: row.turnover,
    total_charges: row.total_charges,
    net_amount: row.net_amount,
    cost_basis: row.cost_basis,
    allocated_buy_charges: row.allocated_buy_charges,
    gross_pnl: row.gross_pnl,
    net_pnl: row.net_pnl,
    charge_schedule_version: row.charges?.schedule?.version ?? '',
    executed_while_market_closed: row.executed_while_market_closed ? 'true' : 'false',
  };
}

export function buildTradesCsv(rows) {
  const lines = [CSV_COLUMNS.join(',')];

  for (const row of rows) {
    const cells = rowToCells(row);
    lines.push(
      CSV_COLUMNS.map((column) =>
        escapeCsvCell(cells[column], { numeric: NUMERIC_COLUMNS.has(column) }),
      ).join(','),
    );
  }

  return `${lines.join('\r\n')}\r\n`;
}

export function exportFilename(date = new Date()) {
  return `tradewise-trades-${date.toISOString().slice(0, 10)}.csv`;
}

/**
 * @returns {{ csv: string, truncated: boolean, rowCount: number }}
 */
export async function exportTrades({ userId, query, maxRows = EXPORT_MAX_ROWS, client }) {
  const rows = await tradeRows.listForExport(
    {
      userId,
      side: query.side ?? null,
      instrumentId: query.instrumentId ?? null,
      from: query.from ?? null,
      to: query.to ?? null,
    },
    { limit: maxRows + 1, client },
  );

  const truncated = rows.length > maxRows;
  const visible = truncated ? rows.slice(0, maxRows) : rows;

  return {
    csv: buildTradesCsv(visible),
    truncated,
    rowCount: visible.length,
  };
}
