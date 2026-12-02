import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { cn } from '../lib/cn.js';
import { useTcPortalRoot } from '../components/layout/TcPortalRoot.jsx';
import { CheckIcon, InfoIcon, WarningIcon, XIcon } from '../components/ui/icons.jsx';
import { ToastContext } from './toast-context.js';

const TONES = {
  neutral: { icon: InfoIcon, iconClass: 'text-link-alt' },
  success: { icon: CheckIcon, iconClass: 'text-success' },
  danger: { icon: WarningIcon, iconClass: 'text-danger' },
};

/**
 * Lightweight toast queue rendered inside `#tc-portal-root` (`.tc-root`):
 * max 3 visible, auto-dismiss, polite live region.
 */
export function ToastProvider({ children }) {
  const portalRoot = useTcPortalRoot();
  const [toasts, setToasts] = useState([]);
  const timers = useRef(new Map());
  const nextId = useRef(0);

  const dismiss = useCallback((id) => {
    setToasts((current) => current.filter((item) => item.id !== id));
    const timer = timers.current.get(id);
    if (timer) {
      clearTimeout(timer);
      timers.current.delete(id);
    }
  }, []);

  const toast = useCallback(
    (input) => {
      const id = (nextId.current += 1);
      const item = typeof input === 'string' ? { title: input } : input;
      setToasts((current) => [...current.slice(-2), { tone: 'neutral', ...item, id }]);
      if (item.duration !== 0) {
        timers.current.set(
          id,
          setTimeout(() => dismiss(id), item.duration ?? 4000),
        );
      }
      return id;
    },
    [dismiss],
  );

  useEffect(() => {
    const pending = timers.current;
    return () => {
      pending.forEach((timer) => clearTimeout(timer));
      pending.clear();
    };
  }, []);

  const value = useMemo(() => ({ toast, dismiss }), [toast, dismiss]);

  const region = (
    <div
      aria-live="polite"
      aria-atomic="false"
      className="pointer-events-none fixed inset-x-4 bottom-4 z-[1200] flex flex-col items-stretch gap-2 sm:inset-x-auto sm:bottom-6 sm:right-6 sm:w-80"
    >
      {toasts.map((item) => {
        const tone = TONES[item.tone] ?? TONES.neutral;
        const ToneIcon = tone.icon;
        return (
          <div
            key={item.id}
            className="pointer-events-auto flex items-start gap-3 rounded-md border border-default bg-elevated p-3 shadow-popover"
          >
            <ToneIcon className={cn('mt-0.5 h-4 w-4 shrink-0', tone.iconClass)} />
            <div className="min-w-0 flex-1">
              <p className="text-body font-medium text-primary">{item.title}</p>
              {item.description ? (
                <p className="mt-0.5 text-body-s text-secondary">{item.description}</p>
              ) : null}
              {item.action ? (
                <button
                  type="button"
                  onClick={() => {
                    item.action.onClick?.();
                    dismiss(item.id);
                  }}
                  className="mt-1.5 text-body-s font-semibold text-link-alt hover:underline"
                >
                  {item.action.label}
                </button>
              ) : null}
            </div>
            <button
              type="button"
              aria-label="Dismiss notification"
              onClick={() => dismiss(item.id)}
              className="rounded-xs p-1 text-muted transition-colors hover:bg-hover hover:text-primary"
            >
              <XIcon className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );

  return (
    <ToastContext.Provider value={value}>
      {children}
      {createPortal(region, portalRoot)}
    </ToastContext.Provider>
  );
}
