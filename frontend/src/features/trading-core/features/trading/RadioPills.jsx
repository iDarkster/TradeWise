import { cn } from '../../lib/cn.js';

/**
 * Accessible radio group rendered as pills. Each option is a real radio with
 * arrow-key navigation, so the panel works with a keyboard only.
 */
export function RadioPills({ label, value, options, onChange, className, size = 'md' }) {
  const handleKeyDown = (event) => {
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return;
    event.preventDefault();
    const index = options.findIndex((option) => option.value === value);
    const forward = event.key === 'ArrowRight' || event.key === 'ArrowDown';
    const next = options[(index + (forward ? 1 : -1) + options.length) % options.length];
    if (next) onChange?.(next.value);
  };

  return (
    <div
      role="radiogroup"
      aria-label={label}
      onKeyDown={handleKeyDown}
      className={cn('inline-flex rounded-pill bg-surface-2 p-1', className)}
    >
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={selected}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange?.(option.value)}
            className={cn(
              'inline-flex items-center justify-center rounded-pill px-4 font-medium transition-colors',
              size === 'sm' ? 'h-7 text-body-s' : 'h-8 text-body-s',
              selected
                ? 'bg-elevated text-primary shadow-sm ring-1 ring-inset ring-border-default'
                : 'text-secondary hover:text-primary',
            )}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
