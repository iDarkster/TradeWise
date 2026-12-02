import { useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { cn } from '../../lib/cn.js';
import { useTcPortalRoot } from '../layout/TcPortalRoot.jsx';
import { IconButton } from './IconButton.jsx';
import { XIcon } from './icons.jsx';

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Right-hand drawer at md and up, bottom sheet below it. Portaled into
 * `#tc-portal-root` (`.tc-root`) so scoped Tailwind utilities apply.
 */
export function Sheet({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  label,
  width = 'md',
  className,
}) {
  const portalRoot = useTcPortalRoot();
  const panelRef = useRef(null);
  const titleId = useId();
  const descriptionId = useId();
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return undefined;

    const previouslyFocused = document.activeElement;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const getFocusable = () => Array.from(panelRef.current?.querySelectorAll(FOCUSABLE) ?? []);
    const first = getFocusable()[0] ?? panelRef.current;
    first?.focus();

    const onKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onCloseRef.current?.();
        return;
      }
      if (event.key !== 'Tab') return;

      const nodes = getFocusable();
      if (nodes.length === 0) {
        event.preventDefault();
        panelRef.current?.focus();
        return;
      }
      const firstNode = nodes[0];
      const lastNode = nodes[nodes.length - 1];
      if (
        event.shiftKey &&
        (document.activeElement === firstNode || document.activeElement === panelRef.current)
      ) {
        event.preventDefault();
        lastNode.focus();
      } else if (!event.shiftKey && document.activeElement === lastNode) {
        event.preventDefault();
        firstNode.focus();
      }
    };

    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = previousOverflow;
      previouslyFocused?.focus?.();
    };
  }, [open]);

  if (!open) return null;

  return createPortal(
    <div className="fixed inset-0 z-[1100] flex items-end justify-center md:items-stretch md:justify-end">
      <div className="absolute inset-0 bg-scrim" aria-hidden="true" onClick={() => onClose?.()} />

      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={title ? titleId : undefined}
        aria-label={title ? undefined : (label ?? 'Panel')}
        aria-describedby={description ? descriptionId : undefined}
        tabIndex={-1}
        className={cn(
          'relative flex max-h-[92vh] w-full flex-col rounded-t-2xl border border-default bg-elevated shadow-popover',
          'md:ml-auto md:h-full md:max-h-none md:w-[440px] md:max-w-[calc(100vw-2rem)]',
          'md:rounded-none md:rounded-l-2xl',
          width === 'wide' && 'md:w-[520px]',
          className,
        )}
      >
        <div
          aria-hidden="true"
          className="mx-auto mt-2 h-1 w-10 shrink-0 rounded-pill bg-divider-dashed md:hidden"
        />

        <div className="flex items-start justify-between gap-4 px-5 pb-3 pt-4 md:pt-5">
          <div className="min-w-0">
            {title ? (
              <h2 id={titleId} className="text-h3 text-primary" tabIndex={-1}>
                {title}
              </h2>
            ) : null}
            {description ? (
              <p id={descriptionId} className="mt-1 text-body-s text-secondary">
                {description}
              </p>
            ) : null}
          </div>
          <IconButton label="Close panel" size="sm" onClick={() => onClose?.()}>
            <XIcon />
          </IconButton>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-5 text-body text-primary">
          {children}
        </div>

        {footer ? <div className="border-t border-divider px-5 py-4">{footer}</div> : null}
      </div>
    </div>,
    portalRoot,
  );
}
