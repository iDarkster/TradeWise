import { cn } from '../../lib/cn.js';

const TONES = {
  neutral: 'border-transparent bg-surface-2 text-secondary',
  success: 'border-transparent bg-success-bg text-success-text',
  danger: 'border-transparent bg-danger-bg text-danger-text',
  warning: 'border-warning bg-surface-2 text-primary',
  info: 'border-transparent bg-surface-2 text-link-alt',
};

export function Badge({ variant = 'status', tone = 'neutral', className, ...props }) {
  if (variant === 'count') {
    return (
      <span
        className={cn(
          'inline-flex h-5 min-w-[1.25rem] items-center justify-center rounded-pill bg-brand px-1.5 text-caption font-semibold tabular-nums text-on-accent',
          className,
        )}
        {...props}
      />
    );
  }

  return (
    <span
      className={cn(
        'inline-flex h-6 items-center gap-1.5 rounded-pill border px-2.5 text-caption',
        TONES[tone] ?? TONES.neutral,
        className,
      )}
      {...props}
    />
  );
}
