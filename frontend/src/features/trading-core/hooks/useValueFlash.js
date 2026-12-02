import { useEffect, useRef, useState } from 'react';

const FLASH_MS = 300;

function prefersReducedMotion() {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Returns the class for a 300ms flash when a displayed value changes.
 * Background-only, so nothing moves; disabled under reduced motion.
 */
export function useValueFlash(value) {
  const [flash, setFlash] = useState(null);
  const previous = useRef(value);

  useEffect(() => {
    const previousValue = previous.current;
    if (previousValue === value) return undefined;
    previous.current = value;

    if (prefersReducedMotion()) return undefined;
    if (previousValue === null || previousValue === undefined) return undefined;

    const numericValue = Number(value);
    const numericPrevious = Number(previousValue);
    if (!Number.isFinite(numericValue) || !Number.isFinite(numericPrevious)) return undefined;
    if (numericValue === numericPrevious) return undefined;

    setFlash(numericValue > numericPrevious ? 'flash-up' : 'flash-down');
    const timer = setTimeout(() => setFlash(null), FLASH_MS);
    return () => clearTimeout(timer);
  }, [value]);

  return flash ?? '';
}
