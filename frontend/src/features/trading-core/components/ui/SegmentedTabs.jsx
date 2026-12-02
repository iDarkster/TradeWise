import { cn } from '../../lib/cn.js';

/**
 * Pill segmented control with overline labels.
 * items: [{ value, label }]
 */
export function SegmentedTabs({ items = [], value, onChange, ariaLabel = 'View', className }) {
  const handleKeyDown = (event) => {
    if (!['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
    event.preventDefault();
    const index = items.findIndex((item) => item.value === value);
    const offset = event.key === 'ArrowRight' ? 1 : -1;
    const next = items[(index + offset + items.length) % items.length];
    if (next) onChange?.(next.value);
  };

  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      onKeyDown={handleKeyDown}
      className={cn('inline-flex rounded-pill bg-surface-2 p-1', className)}
    >
      {items.map((item) => {
        const selected = item.value === value;
        return (
          <button
            key={item.value}
            role="tab"
            type="button"
            aria-selected={selected}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange?.(item.value)}
            className={cn(
              'inline-flex h-8 items-center justify-center rounded-pill px-4 text-overline uppercase transition-colors',
              selected
                ? 'border border-default bg-elevated text-primary'
                : 'border border-transparent text-secondary hover:text-primary',
            )}
          >
            {item.label}
          </button>
        );
      })}
    </div>
  );
}
