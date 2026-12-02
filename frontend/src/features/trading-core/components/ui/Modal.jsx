import { useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { cn } from '../../lib/cn.js';
import { useTcPortalRoot } from '../layout/TcPortalRoot.jsx';
import { IconButton } from './IconButton.jsx';
import { XIcon } from './icons.jsx';

const SIZES = {
  sm: 'max-w-sm',
  md: 'max-w-lg',
  lg: 'max-w-2xl',
};

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function Modal({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  size = 'md',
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
    <div className="fixed inset-0 z-[1100] flex items-end justify-center p-4 sm:items-center">
      <div className="absolute inset-0 bg-scrim" aria-hidden="true" onClick={() => onClose?.()} />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={title ? titleId : undefined}
        aria-describedby={description ? descriptionId : undefined}
        tabIndex={-1}
        className={cn(
          'relative max-h-[calc(100vh-2rem)] w-full overflow-y-auto rounded-xl border border-default bg-elevated p-6 shadow-popover',
          SIZES[size] ?? SIZES.md,
          className,
        )}
      >
        {title ? (
          <div className="mb-4 flex items-start justify-between gap-4">
            <div>
              <h2 id={titleId} className="text-h3 text-primary">
                {title}
              </h2>
              {description ? (
                <p id={descriptionId} className="mt-1 text-body text-secondary">
                  {description}
                </p>
              ) : null}
            </div>
            <IconButton label="Close dialog" onClick={() => onClose?.()} size="sm">
              <XIcon />
            </IconButton>
          </div>
        ) : null}
        <div className="text-body text-primary">{children}</div>
        {footer ? <div className="mt-6 flex justify-end gap-2">{footer}</div> : null}
      </div>
    </div>,
    portalRoot,
  );
}
