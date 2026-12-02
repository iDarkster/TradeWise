import { cn } from '../../lib/cn.js';
import { InboxIcon } from './icons.jsx';

export function EmptyState({ title, description, action, illustration, className }) {
  return (
    <div
      className={cn('flex flex-col items-center justify-center px-6 py-12 text-center', className)}
    >
      <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-surface-2 text-muted">
        {illustration ?? <InboxIcon className="h-6 w-6" />}
      </div>
      <h3 className="text-h4 text-primary">{title}</h3>
      {description ? <p className="mt-1 max-w-sm text-body text-secondary">{description}</p> : null}
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  );
}
