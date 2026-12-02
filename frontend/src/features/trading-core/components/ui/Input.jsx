import { forwardRef, useId } from 'react';
import { cn } from '../../lib/cn.js';

export const Input = forwardRef(function Input(
  { label, hint, error, id, required = false, className, containerClassName, ...props },
  ref,
) {
  const generatedId = useId();
  const inputId = id ?? `input-${generatedId}`;
  const hintId = hint ? `${inputId}-hint` : undefined;
  const errorId = error ? `${inputId}-error` : undefined;
  const describedBy = [hintId, errorId].filter(Boolean).join(' ') || undefined;

  return (
    <div className={cn('w-full', containerClassName)}>
      {label ? (
        <label htmlFor={inputId} className="mb-1.5 block text-body-s font-medium text-primary">
          {label}
          {required ? (
            <span className="ml-0.5 text-danger" aria-hidden="true">
              *
            </span>
          ) : null}
        </label>
      ) : null}
      <input
        ref={ref}
        id={inputId}
        required={required}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        className={cn(
          'h-10 w-full rounded-sm border bg-input-bg px-3 text-body text-primary placeholder:text-muted',
          'disabled:cursor-not-allowed disabled:opacity-60',
          error ? 'border-danger' : 'border-input-border hover:border-secondary focus:border-focus',
          className,
        )}
        {...props}
      />
      {hint && !error ? (
        <p id={hintId} className="mt-1.5 text-body-s text-muted">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={errorId} className="mt-1.5 text-body-s text-danger-text">
          {error}
        </p>
      ) : null}
    </div>
  );
});
