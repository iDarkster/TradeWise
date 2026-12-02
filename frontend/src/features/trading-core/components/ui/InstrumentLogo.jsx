import { cn } from '../../lib/cn.js';

const SIZES = {
  32: { box: 'h-8 w-8', text: 'text-[11px]' },
  36: { box: 'h-9 w-9', text: 'text-caption' },
  40: { box: 'h-10 w-10', text: 'text-body-s' },
};

/**
 * Symbol-initials avatar for instruments. TradeWise never invents or hotlinks
 * brand logos: `logoUrl` is only used when the API actually supplies one.
 */
export function InstrumentLogo({ symbol = '', logoUrl = null, size = 32, className }) {
  const initials =
    String(symbol)
      .replace(/[^A-Za-z0-9]/g, '')
      .slice(0, 2)
      .toUpperCase() || '?';
  const styles = SIZES[size] ?? SIZES[32];

  return (
    <span
      aria-hidden="true"
      className={cn(
        'inline-flex shrink-0 select-none items-center justify-center overflow-hidden rounded-sm border border-default bg-surface-2 font-semibold text-secondary',
        styles.box,
        styles.text,
        className,
      )}
    >
      {logoUrl ? <img src={logoUrl} alt="" className="h-full w-full object-cover" /> : initials}
    </span>
  );
}
