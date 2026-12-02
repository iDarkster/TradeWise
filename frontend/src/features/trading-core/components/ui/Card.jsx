import { cn } from '../../lib/cn.js';

const VARIANTS = {
  default: 'bg-surface',
  tinted: 'bg-surface-2',
};

export function Card({ as: Component = 'div', variant = 'default', className, ...props }) {
  return (
    <Component
      className={cn(
        'rounded-lg border border-default p-5',
        VARIANTS[variant] ?? VARIANTS.default,
        className,
      )}
      {...props}
    />
  );
}
