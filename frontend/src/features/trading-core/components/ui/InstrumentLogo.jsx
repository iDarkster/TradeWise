import { useEffect, useState } from 'react';
import { cn } from '../../lib/cn.js';

const SIZES = {
  32: { box: 'h-8 w-8', text: 'text-[11px]' },
  36: { box: 'h-9 w-9', text: 'text-caption' },
  40: { box: 'h-10 w-10', text: 'text-body-s' },
};

/**
 * Instrument brand avatar with symbol-initials fallback.
 * `logoUrl` is only used when the API supplies one.
 */
export function InstrumentLogo({ symbol = '', logoUrl = null, size = 32, className }) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [logoUrl]);

  const showImage = Boolean(logoUrl && !failed);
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
        'inline-flex shrink-0 select-none items-center justify-center overflow-hidden rounded-sm border border-default font-semibold text-secondary',
        !showImage && 'bg-surface-2',
        styles.box,
        styles.text,
        className,
      )}
      style={showImage ? { backgroundColor: '#ffffff' } : undefined}
    >
      {showImage ? (
        <img
          src={logoUrl}
          alt=""
          className="h-full w-full object-cover"
          onError={() => setFailed(true)}
        />
      ) : (
        initials
      )}
    </span>
  );
}
