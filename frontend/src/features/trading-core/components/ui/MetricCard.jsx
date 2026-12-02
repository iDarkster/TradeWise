import { cn } from '../../lib/cn.js';

/** Small metric tile used by summary strips and analysis cards. */
export function MetricCard({ label, value, caption, className }) {
  return (
    <div className={cn('min-w-0 rounded-lg border border-default bg-surface p-4', className)}>
      <p className="text-body-s text-secondary">{label}</p>
      <p className="mt-1 truncate text-body-l font-medium tabular-nums text-primary">{value}</p>
      {caption ? <p className="mt-1 text-caption text-muted">{caption}</p> : null}
    </div>
  );
}
