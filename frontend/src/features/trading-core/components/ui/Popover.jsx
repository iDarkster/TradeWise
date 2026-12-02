import { cloneElement, useCallback, useEffect, useId, useRef, useState } from 'react';
import { cn } from '../../lib/cn.js';

export const POPOVER_OPEN_EVENT = 'tradewise:popover-open';
const OPEN_EVENT = POPOVER_OPEN_EVENT;
const ALIGN = { start: 'left-0', end: 'right-0' };

/**
 * Non-modal popover. Closes on outside click and Escape, and only one
 * popover can be open at a time.
 *
 * Uncontrolled by default. Pass `open` + `onOpenChange` to control it (the
 * notifications bell closes the panel after navigating).
 *
 * trigger: a single element (Button, Chip, ...) that receives the toggle.
 */
export function Popover({
  trigger,
  children,
  align = 'start',
  label = 'Popover',
  className,
  panelClassName,
  sheetOnMobile = false,
  caret = false,
  open: controlledOpen,
  onOpenChange,
}) {
  const [internalOpen, setInternalOpen] = useState(false);
  const open = controlledOpen ?? internalOpen;
  const onOpenChangeRef = useRef(onOpenChange);
  onOpenChangeRef.current = onOpenChange;

  const rootRef = useRef(null);
  const panelRef = useRef(null);
  const panelId = useId();
  const instanceId = useId();
  const controlled = controlledOpen !== undefined;

  const setOpen = useCallback(
    (next) => {
      if (!controlled) setInternalOpen(next);
      onOpenChangeRef.current?.(next);
    },
    [controlled],
  );

  const close = useCallback(
    ({ restoreFocus = false } = {}) => {
      setOpen(false);
      if (restoreFocus) {
        rootRef.current?.querySelector('button, [href], [tabindex]')?.focus();
      }
    },
    [setOpen],
  );

  useEffect(() => {
    if (!open) return undefined;

    const onPointerDown = (event) => {
      if (!rootRef.current?.contains(event.target)) setOpen(false);
    };
    const onKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        close({ restoreFocus: true });
      }
    };
    const onOtherOpen = (event) => {
      if (event.detail !== instanceId) setOpen(false);
    };

    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    window.addEventListener(OPEN_EVENT, onOtherOpen);
    panelRef.current?.focus();

    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
      window.removeEventListener(OPEN_EVENT, onOtherOpen);
    };
  }, [open, close, instanceId, setOpen]);

  const toggle = () => {
    if (open) {
      close();
      return;
    }
    window.dispatchEvent(new CustomEvent(OPEN_EVENT, { detail: instanceId }));
    setOpen(true);
  };

  const triggerNode = cloneElement(trigger, {
    onClick: (event) => {
      trigger.props.onClick?.(event);
      toggle();
    },
    'aria-expanded': open,
    'aria-controls': panelId,
    'aria-haspopup': 'dialog',
  });

  return (
    <div ref={rootRef} className={cn('relative inline-flex', className)}>
      {triggerNode}
      {open ? (
        <div
          ref={panelRef}
          id={panelId}
          role="dialog"
          aria-label={label}
          tabIndex={-1}
          className={cn(
            'z-40 min-w-[14rem] border border-default bg-elevated shadow-popover',
            sheetOnMobile
              ? 'fixed inset-y-0 right-0 flex w-[86vw] max-w-[380px] flex-col rounded-none rounded-l-md border-y-0 border-r-0 p-0 md:absolute md:inset-auto md:top-full md:mt-2 md:w-[380px] md:max-w-none md:flex-none md:rounded-md md:border md:p-3'
              : 'absolute top-full mt-2 rounded-md p-3',
            ALIGN[align] ?? ALIGN.start,
            panelClassName,
          )}
        >
          {caret ? (
            <span
              aria-hidden="true"
              className="absolute -top-1.5 right-6 hidden h-3 w-3 rotate-45 border-l border-t border-default bg-elevated md:block"
            />
          ) : null}
          {children}
        </div>
      ) : null}
    </div>
  );
}
