import { useId, useMemo, useState } from 'react';
import { cn } from '../../lib/cn.js';
import { formatCurrency, formatPercent } from '../../lib/format.js';
import { groupDonutSlices } from '../../lib/donut.js';
import { Amount } from '../ui/Amount.jsx';

const SIZE = 200;
const CENTER = SIZE / 2;
const RADIUS = 70;
const STROKE = 24;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;
const GAP_DEGREES = 1.5;

const SERIES_STROKE = [
  'stroke-chart-1',
  'stroke-chart-2',
  'stroke-chart-3',
  'stroke-chart-4',
  'stroke-chart-5',
  'stroke-chart-6',
  'stroke-chart-7',
  'stroke-chart-8',
];
const SERIES_BG = [
  'bg-chart-1',
  'bg-chart-2',
  'bg-chart-3',
  'bg-chart-4',
  'bg-chart-5',
  'bg-chart-6',
  'bg-chart-7',
  'bg-chart-8',
];

function useSlices(slices) {
  return useMemo(() => groupDonutSlices(slices), [slices]);
}

function ariaSummary(slices, centerLabel, centerValue) {
  const top = slices
    .slice(0, 3)
    .map((slice) => `${slice.label} ${slice.weightPercent}%`)
    .join(', ');
  const value = formatCurrency(centerValue);
  return `${centerLabel}: ${value}. ${top ? `Largest allocations: ${top}.` : 'No allocations yet.'}`;
}

/**
 * Hand-built SVG donut with accessible legend + sr-only table.
 */
export function DonutChart({ slices = [], centerLabel = 'Net worth', centerValue, className }) {
  const grouped = useSlices(slices);
  const [activeId, setActiveId] = useState(null);
  const tableId = useId();

  const total = grouped.length;
  const active = grouped.find((slice) => slice.id === activeId) ?? null;

  let cursor = 0;
  const segments = grouped.map((slice, index) => {
    const weight = Math.max(0, Number(slice.weightPercent) || 0);
    const unGapped = total === 1 ? CIRCUMFERENCE : (weight / 100) * CIRCUMFERENCE;
    const gap = total === 1 ? 0 : (GAP_DEGREES / 360) * CIRCUMFERENCE;
    const length = Math.max(total === 1 ? CIRCUMFERENCE : 2, unGapped - gap);
    const offset = cursor;
    cursor += unGapped;
    return { ...slice, index, length, offset };
  });

  return (
    <div className={cn('flex flex-col gap-5 sm:flex-row sm:items-center', className)}>
      <div className="relative mx-auto w-full max-w-[200px] shrink-0 sm:mx-0 sm:max-w-[240px]">
        <svg
          viewBox={`0 0 ${SIZE} ${SIZE}`}
          role="img"
          aria-label={ariaSummary(grouped, centerLabel, centerValue)}
          className="h-auto w-full"
        >
          <circle
            cx={CENTER}
            cy={CENTER}
            r={RADIUS}
            fill="none"
            stroke="var(--color-divider)"
            strokeWidth={STROKE}
          />
          <g transform={`rotate(-90 ${CENTER} ${CENTER})`}>
            {segments.map((segment) => (
              <circle
                key={segment.id}
                cx={CENTER}
                cy={CENTER}
                r={RADIUS}
                fill="none"
                strokeWidth={activeId === segment.id ? STROKE + 4 : STROKE}
                strokeDasharray={`${segment.length} ${CIRCUMFERENCE - segment.length}`}
                strokeDashoffset={-segment.offset}
                strokeLinecap="butt"
                opacity={activeId && activeId !== segment.id ? 0.45 : 1}
                onMouseEnter={() => setActiveId(segment.id)}
                onMouseLeave={() => setActiveId(null)}
                className={cn(
                  SERIES_STROKE[segment.index % SERIES_STROKE.length],
                  'transition-[stroke-dasharray,stroke-width] duration-500 motion-reduce:transition-none',
                )}
              />
            ))}
          </g>
        </svg>

        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="text-caption text-secondary">{centerLabel}</span>
          <span className="mt-0.5 max-w-[120px] text-body font-semibold tabular-nums text-primary">
            <Amount value={centerValue} tone="neutral" />
          </span>
        </div>

        {active ? (
          <p
            role="status"
            className="absolute inset-x-2 bottom-0 rounded-sm border border-default bg-elevated px-2 py-1 text-center text-caption text-primary shadow-popover"
          >
            {active.label} · {formatPercent(active.weightPercent)} ·{' '}
            <Amount value={active.value} tone="neutral" />
          </p>
        ) : null}
      </div>

      {grouped.length === 0 ? (
        <p className="text-body-s text-secondary">Nothing to chart yet.</p>
      ) : (
        <ul className="min-w-0 flex-1 space-y-1" aria-label="Allocation legend">
          {grouped.map((slice) => (
            <li key={slice.id}>
              <button
                type="button"
                onMouseEnter={() => setActiveId(slice.id)}
                onMouseLeave={() => setActiveId(null)}
                onFocus={() => setActiveId(slice.id)}
                onBlur={() => setActiveId(null)}
                aria-pressed={activeId === slice.id}
                className={cn(
                  'flex w-full items-center gap-2 rounded-xs px-1.5 py-1.5 text-left transition-colors',
                  activeId === slice.id ? 'bg-surface-2' : 'hover:bg-hover',
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    'h-2.5 w-2.5 shrink-0 rounded-sm',
                    SERIES_BG[slice.index % SERIES_BG.length],
                  )}
                />
                <span className="min-w-0 flex-1 truncate text-body-s text-primary">
                  {slice.label}
                </span>
                <span className="shrink-0 text-caption tabular-nums text-secondary">
                  {formatPercent(slice.weightPercent)}
                </span>
                <span className="shrink-0 text-body-s tabular-nums text-primary">
                  <Amount value={slice.value} tone="neutral" />
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}

      <table className="sr-only" id={tableId}>
        <caption>{centerLabel} allocation</caption>
        <thead>
          <tr>
            <th scope="col">Slice</th>
            <th scope="col">Weight</th>
            <th scope="col">Value</th>
          </tr>
        </thead>
        <tbody>
          {grouped.map((slice) => (
            <tr key={slice.id}>
              <td>{slice.label}</td>
              <td>{slice.weightPercent}%</td>
              <td>{slice.value}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
