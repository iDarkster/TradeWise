import { cn } from '../../lib/cn.js';
import { formatPercent } from '../../lib/format.js';
import { useValueVisibility } from '../../providers/value-visibility-context.js';
import { Amount } from './Amount.jsx';

function signOf(value) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric) || numeric === 0) return '';
  return numeric < 0 ? '−' : '+';
}

/** A standalone signed percentage with direction colours and true minus. */
export function PercentValue({ value, className }) {
  const { hidden } = useValueVisibility();
  if (value === null || value === undefined || value === '') {
    return <span className={cn('tabular-nums text-secondary', className)}>—</span>;
  }
  if (hidden) {
    return (
      <span className={cn('tabular-nums text-secondary', className)} aria-label="Percentage hidden">
        ••••
      </span>
    );
  }
  const numeric = Number(value);
  const tone =
    Number.isFinite(numeric) && numeric < 0
      ? 'text-danger-text'
      : Number.isFinite(numeric) && numeric > 0
        ? 'text-success-text'
        : 'text-secondary';
  return (
    <span className={cn('tabular-nums', tone, className)}>
      {signOf(value)}
      {formatPercent(Math.abs(numeric))}
    </span>
  );
}

/** Profit/loss figure with signed colouring and optional percentage. */
export function PnlCell({ value, percent = null, className, showPercent = true }) {
  const { hidden } = useValueVisibility();

  if (value === null || value === undefined || value === '') {
    return (
      <span className={cn('tabular-nums text-secondary', className)} aria-label="Not available">
        —
      </span>
    );
  }

  const negative = String(value).trim().startsWith('-');

  return (
    <span
      className={cn(
        'inline-flex flex-wrap items-baseline justify-end gap-x-1 tabular-nums',
        negative ? 'text-danger-text' : 'text-success-text',
        className,
      )}
    >
      <Amount value={value} signed tone="auto" />
      {showPercent && percent !== null && percent !== undefined ? (
        <span className="text-caption">
          {hidden ? (
            <span aria-label="Percentage hidden">••••</span>
          ) : (
            `${signOf(percent)}${formatPercent(Math.abs(Number(percent)))}`
          )}
        </span>
      ) : null}
    </span>
  );
}
