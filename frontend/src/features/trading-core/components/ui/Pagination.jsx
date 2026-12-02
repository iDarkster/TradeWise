import { cn } from '../../lib/cn.js';
import { ArrowLeftIcon, ArrowRightIcon } from './icons.jsx';

const BUTTON =
  'inline-flex h-9 items-center gap-1.5 rounded-sm border border-default px-3 text-body-s font-medium text-primary transition-colors hover:bg-hover disabled:pointer-events-none disabled:opacity-40';

/** Prev/next pager with an explicit "Page X of Y" label. */
export function Pagination({ page = 1, pageCount = 1, onPageChange, className }) {
  const total = Math.max(1, pageCount);
  const current = Math.min(Math.max(1, page), total);

  return (
    <nav
      aria-label="Pagination"
      className={cn('flex items-center justify-between gap-4', className)}
    >
      <button
        type="button"
        className={BUTTON}
        aria-label="Previous page"
        disabled={current <= 1}
        onClick={() => onPageChange(current - 1)}
      >
        <ArrowLeftIcon className="h-3.5 w-3.5" />
        Prev
      </button>

      <p aria-live="polite" className="text-body-s tabular-nums text-secondary">
        Page {current} of {total}
      </p>

      <button
        type="button"
        className={BUTTON}
        aria-label="Next page"
        disabled={current >= total}
        onClick={() => onPageChange(current + 1)}
      >
        Next
        <ArrowRightIcon className="h-3.5 w-3.5" />
      </button>
    </nav>
  );
}
