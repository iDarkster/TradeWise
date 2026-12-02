import { cn } from '../../lib/cn.js';
import { EM_DASH, formatCurrency } from '../../lib/format.js';
import { useValueVisibility } from '../../providers/value-visibility-context.js';

const MASK = '••••';

const TONE_CLASSES = {
  success: 'text-success-text',
  danger: 'text-danger-text',
  neutral: 'text-primary',
  muted: 'text-secondary',
};

/**
 * Renders a money decimal string, respecting the global hide-values toggle.
 */
export function Amount({ value, signed = false, tone = 'auto', className, empty = EM_DASH }) {
  const { hidden } = useValueVisibility();

  if (value === null || value === undefined || value === '') {
    return <span className={cn('tabular-nums text-secondary', className)}>{empty}</span>;
  }

  const text = String(value).trim();
  const numeric = Number(text);
  if (!Number.isFinite(numeric)) {
    return <span className={cn('tabular-nums text-secondary', className)}>{empty}</span>;
  }

  if (hidden) {
    return (
      <span className={cn('tabular-nums', className)}>
        <span aria-hidden="true">{MASK}</span>
        <span className="sr-only">Amount hidden</span>
      </span>
    );
  }

  const negative = text.startsWith('-');
  const magnitude = formatCurrency(negative ? text.slice(1) : text);
  const prefix = negative ? '−' : signed && numeric > 0 ? '+' : '';

  const toneClass =
    tone === 'auto'
      ? negative
        ? TONE_CLASSES.danger
        : numeric > 0 && signed
          ? TONE_CLASSES.success
          : undefined
      : TONE_CLASSES[tone];

  return (
    <span className={cn('tabular-nums', toneClass, className)}>
      {prefix}
      {magnitude}
    </span>
  );
}
