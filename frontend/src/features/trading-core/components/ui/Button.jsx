import { forwardRef } from 'react';
import { cn } from '../../lib/cn.js';

const BASE_CLASSES =
  'inline-flex select-none items-center justify-center whitespace-nowrap rounded-sm font-medium transition-colors disabled:pointer-events-none disabled:opacity-50';

const VARIANT_CLASSES = {
  primary: 'bg-brand text-on-accent hover:brightness-95 active:brightness-90',
  outline:
    'border border-btn-secondary-border bg-surface text-primary hover:bg-hover active:bg-pressed',
  tint: 'bg-tint-bg text-tint-text hover:brightness-95 active:brightness-90',
  danger: 'bg-danger text-on-accent hover:brightness-95 active:brightness-90',
  'text-link': 'text-link-alt hover:bg-hover active:bg-pressed',
  'icon-only': 'text-secondary hover:bg-hover hover:text-primary active:bg-pressed',
};

const SIZE_CLASSES = {
  sm: 'h-8 gap-1.5 px-3 text-body-s',
  md: 'h-9 gap-2 px-4 text-body',
  touch: 'h-11 gap-2 px-5 text-body',
};

const ICON_ONLY_SIZES = {
  sm: 'h-8 w-8 p-0',
  md: 'h-9 w-9 p-0',
  touch: 'h-11 w-11 p-0',
};

export const Button = forwardRef(function Button(
  { variant = 'outline', size = 'md', fullWidth = false, type = 'button', className, ...props },
  ref,
) {
  const iconOnly = variant === 'icon-only';
  return (
    <button
      ref={ref}
      type={type}
      className={cn(
        BASE_CLASSES,
        VARIANT_CLASSES[variant] ?? VARIANT_CLASSES.outline,
        iconOnly ? ICON_ONLY_SIZES[size] : SIZE_CLASSES[size],
        fullWidth && 'w-full',
        className,
      )}
      {...props}
    />
  );
});
