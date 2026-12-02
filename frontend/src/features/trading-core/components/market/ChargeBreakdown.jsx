import { useId, useState } from 'react';
import { cn } from '../../lib/cn.js';
import { Amount } from '../ui/Amount.jsx';
import { Button } from '../ui/Button.jsx';
import { Skeleton } from '../ui/Skeleton.jsx';
import { ChevronDownIcon, WarningIcon } from '../ui/icons.jsx';
import { explanationFor } from '../../features/charges/chargeExplanations.js';
import { CHARGES_DISCLAIMER } from '../../features/charges/constants.js';

/**
 * Charge estimate breakdown. Reused by the /charges calculator and, later, by
 * the trade panel: it only needs the estimate response.
 */
export function ChargeBreakdown({
  estimate,
  status = 'ready',
  onRetry,
  defaultExpanded = false,
  className,
}) {
  const [expanded, setExpanded] = useState(defaultExpanded);
  const panelId = useId();

  if (status === 'loading') {
    return (
      <div role="status" className={cn('space-y-3', className)}>
        <span className="sr-only">Calculating charges…</span>
        {[0, 1, 2, 3, 4].map((row) => (
          <div key={row} className="flex items-center justify-between gap-4">
            <Skeleton className="h-3.5 w-32" />
            <Skeleton className="h-3.5 w-16" />
          </div>
        ))}
        <Skeleton className="h-12 w-full" />
      </div>
    );
  }

  if (status === 'error') {
    return (
      <div
        role="alert"
        className={cn('rounded-md border border-default bg-surface p-4', className)}
      >
        <p className="text-body text-secondary">The charges could not be calculated.</p>
        {onRetry ? (
          <Button variant="outline" size="sm" className="mt-3" onClick={onRetry}>
            Retry
          </Button>
        ) : null}
      </div>
    );
  }

  if (!estimate) return null;

  const isBuy = estimate.side === 'BUY';
  const netValue = isBuy ? estimate.netPayable : estimate.netProceeds;
  const warning = (estimate.warnings ?? []).find((item) => item.code === 'PROCEEDS_BELOW_CHARGES');
  const codes = [...new Set((estimate.charges ?? []).map((charge) => charge.code))];

  return (
    <div className={cn('space-y-4', className)}>
      {warning ? (
        <div
          role="status"
          className="flex items-start gap-2 rounded-md border border-warning bg-surface-2 p-3"
        >
          <WarningIcon className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
          <p className="text-body-s text-primary">{warning.message}</p>
        </div>
      ) : null}

      <dl className="space-y-2">
        <div className="flex items-baseline justify-between gap-4">
          <dt className="text-body text-secondary">Order value</dt>
          <dd className="text-body text-primary">
            <Amount value={estimate.turnover} tone="neutral" />
          </dd>
        </div>
        {(estimate.charges ?? []).map((charge) => (
          <div
            key={`${charge.code}:${charge.side}`}
            className="flex items-baseline justify-between gap-4"
          >
            <dt className="min-w-0 text-body text-secondary">{charge.label}</dt>
            <dd className="shrink-0 text-body text-primary">
              <Amount value={charge.amount} tone="neutral" />
            </dd>
          </div>
        ))}
      </dl>

      <div className="flex items-baseline justify-between gap-4 border-t border-divider pt-3">
        <span className="text-body font-medium text-primary">Total charges</span>
        <span className="text-body font-medium text-primary">
          <Amount value={estimate.totalCharges} tone="neutral" />
        </span>
      </div>

      <div className="flex items-baseline justify-between gap-4 rounded-md bg-surface-2 px-3 py-3">
        <span className="text-body font-semibold text-primary">
          {isBuy ? 'Net payable' : 'Net proceeds'}
        </span>
        <span className="text-body-l font-semibold text-primary">
          <Amount value={netValue} tone="neutral" />
        </span>
      </div>

      <div>
        <button
          type="button"
          aria-expanded={expanded}
          aria-controls={panelId}
          onClick={() => setExpanded((value) => !value)}
          className="inline-flex items-center gap-1 rounded-xs text-body-s font-medium text-link-alt hover:underline"
        >
          How are these calculated?
          <ChevronDownIcon
            className={cn('h-3.5 w-3.5 transition-transform', expanded && 'rotate-180')}
          />
        </button>
        <div id={panelId} hidden={!expanded} className="mt-2 space-y-3">
          {codes.map((code) => (
            <div key={code}>
              <p className="text-body-s font-medium text-primary">
                {(estimate.charges ?? []).find((charge) => charge.code === code)?.label ?? code}
              </p>
              <p className="mt-0.5 text-body-s text-secondary">{explanationFor(code)}</p>
            </div>
          ))}
        </div>
      </div>

      <div className="space-y-1">
        <p className="text-caption text-muted">
          Schedule v{estimate.schedule?.version} · {estimate.schedule?.name}
        </p>
        <p className="text-caption text-muted">{estimate.disclaimer ?? CHARGES_DISCLAIMER}</p>
      </div>
    </div>
  );
}
