import { useMemo, useState } from 'react';
import { cn } from '../../lib/cn.js';
import { SortIcon } from './icons.jsx';

const ALIGN = {
  left: 'text-left',
  center: 'text-center',
  right: 'text-right',
};

function compareValues(a, b) {
  if (a === b) return 0;
  if (a === null || a === undefined || a === '') return 1;
  if (b === null || b === undefined || b === '') return -1;
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  return String(a).localeCompare(String(b), 'en-IN', { numeric: true });
}

/**
 * Real table with a grey header row, 64px rows, hairline separators,
 * row hover and 3-state sortable headers (none -> asc -> desc -> none).
 *
 * Sorting is local by default. Pass `onSortChange` to make it controlled:
 * the caller then owns sorting (server-side) and receives the next sort state.
 *
 * columns: [{ key, header, align, numeric, sortable, sortValue?, render?, className? }]
 */
export function DataTable({
  columns = [],
  rows = [],
  rowKey = (row) => row.id ?? row.symbol,
  defaultSort = null,
  caption,
  emptyMessage = 'No data yet.',
  className,
  headerClassName = 'text-overline uppercase',
  dashedHeader = false,
  sort: controlledSort,
  onSortChange,
  onRowClick,
}) {
  const controlled = typeof onSortChange === 'function';
  const [localSort, setLocalSort] = useState(defaultSort);
  const sort = controlled ? (controlledSort ?? null) : localSort;

  const sortedRows = useMemo(() => {
    if (controlled || !sort) return rows;
    const column = columns.find((item) => item.key === sort.key);
    if (!column) return rows;
    const accessor = column.sortValue ?? ((row) => row[column.key]);
    const direction = sort.direction === 'asc' ? 1 : -1;
    return [...rows].sort((a, b) => compareValues(accessor(a), accessor(b)) * direction);
  }, [rows, columns, sort, controlled]);

  const toggleSort = (column) => {
    if (!column.sortable) return;
    const next = (current) => {
      if (!current || current.key !== column.key) return { key: column.key, direction: 'asc' };
      if (current.direction === 'asc') return { key: column.key, direction: 'desc' };
      return null;
    };
    if (controlled) onSortChange(next(sort));
    else setLocalSort(next);
  };

  return (
    <div
      className={cn(
        'w-full overflow-x-auto rounded-lg border border-default bg-surface',
        className,
      )}
    >
      <table className="w-full min-w-[640px] border-collapse">
        {caption ? <caption className="sr-only">{caption}</caption> : null}
        <thead>
          <tr
            className={cn(
              'border-b bg-surface-2',
              dashedHeader ? 'border-dashed border-divider-dashed' : 'border-divider',
            )}
          >
            {columns.map((column) => {
              const align = ALIGN[column.align] ?? ALIGN.left;
              const active = sort?.key === column.key ? sort.direction : 'none';
              return (
                <th
                  key={column.key}
                  scope="col"
                  aria-sort={
                    active === 'asc' ? 'ascending' : active === 'desc' ? 'descending' : 'none'
                  }
                  className={cn(
                    'h-10 px-4 text-secondary',
                    headerClassName,
                    align,
                    column.className,
                  )}
                >
                  {column.sortable ? (
                    <button
                      type="button"
                      onClick={() => toggleSort(column)}
                      className={cn(
                        'inline-flex items-center gap-1 transition-colors hover:text-primary',
                        column.align === 'right' && 'flex-row-reverse',
                      )}
                    >
                      {column.header}
                      <SortIcon direction={active} />
                    </button>
                  ) : (
                    column.header
                  )}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 ? (
            <tr>
              <td
                colSpan={columns.length}
                className="px-4 py-10 text-center text-body text-secondary"
              >
                {emptyMessage}
              </td>
            </tr>
          ) : (
            sortedRows.map((row, rowIndex) => (
              <tr
                key={rowKey(row, rowIndex)}
                onClick={
                  onRowClick
                    ? (event) => {
                        if (event.target.closest('a, button')) return;
                        onRowClick(row);
                      }
                    : undefined
                }
                className={cn(
                  'h-16 border-b border-divider transition-colors last:border-b-0 hover:bg-hover',
                  onRowClick && 'cursor-pointer',
                )}
              >
                {columns.map((column) => (
                  <td
                    key={column.key}
                    className={cn(
                      'px-4 text-body text-primary',
                      ALIGN[column.align] ?? ALIGN.left,
                      column.numeric && 'tabular-nums',
                      column.className,
                    )}
                  >
                    {column.render ? column.render(row) : row[column.key]}
                  </td>
                ))}
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}
