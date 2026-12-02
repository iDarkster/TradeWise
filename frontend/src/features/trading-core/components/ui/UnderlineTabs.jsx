import { cn } from '../../lib/cn.js';

/**
 * Text tabs with a 3px active underline.
 * items: [{ value, label }]
 */
export function UnderlineTabs({ items = [], value, onChange, ariaLabel = 'Sections', className }) {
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
      className={cn('flex items-center gap-6 overflow-x-auto border-b border-divider', className)}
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
              '-mb-px whitespace-nowrap border-b-[3px] pb-3 pt-1 text-body font-medium transition-colors',
              selected
                ? 'border-brand text-primary'
                : 'border-transparent text-secondary hover:text-primary',
            )}
          >
            {item.label}
          </button>
        );
      })}
    </div>
  );
}
