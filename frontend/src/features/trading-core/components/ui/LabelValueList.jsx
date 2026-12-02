import { cn } from '../../lib/cn.js';
import { EM_DASH } from '../../lib/format.js';

/**
 * Two-column definition list used by the key-stats card.
 * `items: [{ label, value, hint? }]`; a null/undefined value renders "—".
 */
export function LabelValueList({ items = [], className }) {
  return (
    <dl className={cn('divide-y divide-divider', className)}>
      {items.map((item) => (
        <div
          key={item.label}
          className="flex items-baseline justify-between gap-6 py-2.5 first:pt-0 last:pb-0"
        >
          <dt className="text-body text-secondary">{item.label}</dt>
          <dd className="text-right text-body font-medium tabular-nums text-primary">
            {item.value === null || item.value === undefined || item.value === ''
              ? EM_DASH
              : item.value}
          </dd>
        </div>
      ))}
    </dl>
  );
}
