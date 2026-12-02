import { cn } from '../../lib/cn.js';

/** Shimmer placeholder; animation is disabled under prefers-reduced-motion. */
export function Skeleton({ className, rounded = 'rounded-sm' }) {
  return <div aria-hidden="true" className={cn('skeleton bg-surface-2', rounded, className)} />;
}
