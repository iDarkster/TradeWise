import { cn } from '../../lib/cn.js';
import { formatNumber } from '../../lib/format.js';
import { TriangleDownIcon, TriangleUpIcon } from './icons.jsx';

const SIZES = {
  sm: 'text-body-s',
  md: 'text-body',
  lg: 'text-h4',
};

function toNumber(value) {
  if (value === null || value === undefined || value === '') return null;
  const numeric = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(numeric) ? numeric : null;
}

/**
 * The single place that decides how a price change is signed, coloured and
 * spoken. Gains show an arrow and no leading "+" (per the spec); losses always
 * show the true minus sign "−".
 *
 * <PriceDelta value={change} changePercent={changePercent} /> renders
 * "30.80 (8.70%)". Without `changePercent` it keeps the percent-only form.
 */
export function PriceDelta({
  value,
  changePercent = null,
  suffix = '%',
  showSign = false,
  size = 'sm',
  hideArrow = false,
  className,
}) {
  const numeric = toNumber(value);
  const percent = toNumber(changePercent);
  const valid = numeric !== null;
  const direction = !valid || numeric === 0 ? 'flat' : numeric > 0 ? 'up' : 'down';

  const magnitude = valid ? formatNumber(Math.abs(numeric), 2) : '—';
  const percentText = percent === null ? null : formatNumber(Math.abs(percent), 2);
  const text =
    percentText === null ? `${magnitude}${valid ? suffix : ''}` : `${magnitude} (${percentText}%)`;

  const sign = direction === 'down' ? '−' : showSign && direction === 'up' ? '+' : '';

  const spoken = valid
    ? `${direction === 'up' ? 'up' : direction === 'down' ? 'down' : 'unchanged'} ${magnitude}${
        percentText === null ? (suffix === '%' ? ' percent' : '') : `, ${percentText} percent`
      }`
    : 'change unavailable';

  const tone =
    direction === 'up'
      ? 'text-success-text'
      : direction === 'down'
        ? 'text-danger-text'
        : 'text-muted';

  return (
    <span
      role="img"
      aria-label={spoken}
      className={cn(
        'inline-flex items-center gap-1 font-medium tabular-nums',
        tone,
        SIZES[size] ?? SIZES.sm,
        className,
      )}
    >
      {!hideArrow && direction !== 'flat' ? (
        direction === 'up' ? (
          <TriangleUpIcon className="h-2.5 w-2.5" />
        ) : (
          <TriangleDownIcon className="h-2.5 w-2.5" />
        )
      ) : null}
      <span aria-hidden="true">
        {sign}
        {text}
      </span>
    </span>
  );
}
