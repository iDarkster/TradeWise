import { forwardRef } from 'react';
import { cn } from '../../lib/cn.js';

const SIZES = {
  sm: 'h-8 w-8',
  md: 'h-10 w-10',
  lg: 'h-11 w-11',
};

/** 40x40 circular icon control by default. `label` is required for a11y. */
export const IconButton = forwardRef(function IconButton(
  { label, size = 'md', className, type = 'button', children, ...props },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      aria-label={label}
      title={label}
      className={cn(
        'inline-flex select-none items-center justify-center rounded-full text-secondary transition-colors hover:bg-hover hover:text-primary active:bg-pressed disabled:pointer-events-none disabled:opacity-50',
        SIZES[size] ?? SIZES.md,
        className,
      )}
      {...props}
    >
      {children}
    </button>
  );
});
