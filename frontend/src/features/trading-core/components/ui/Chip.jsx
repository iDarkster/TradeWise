import { forwardRef } from 'react';
import { cn } from '../../lib/cn.js';

/**
 * Filter pill: selected = grey fill + dark border (light theme),
 * which becomes white outline against the dark theme via text-primary.
 *
 * With role="tab" it exposes tab semantics instead of aria-pressed, so the
 * same visual control can back a tablist without duplicated styles.
 */
export const Chip = forwardRef(function Chip(
  { selected = false, className, type = 'button', role, ...props },
  ref,
) {
  const isTab = role === 'tab';
  return (
    <button
      ref={ref}
      type={type}
      role={role}
      aria-pressed={isTab ? undefined : selected}
      aria-selected={isTab ? selected : undefined}
      className={cn(
        'inline-flex h-9 select-none items-center gap-1.5 whitespace-nowrap rounded-pill border px-4 text-body-s font-medium transition-colors disabled:pointer-events-none disabled:opacity-50',
        selected
          ? 'border-primary bg-pill-selected text-primary'
          : 'border-default bg-surface text-secondary hover:bg-hover hover:text-primary active:bg-pressed',
        className,
      )}
      {...props}
    />
  );
});

/** Alias used when the pill filters a list. */
export const FilterPill = Chip;
