import { useEffect, useId, useState } from 'react';
import { Button } from '../../components/ui/Button.jsx';
import { Modal } from '../../components/ui/Modal.jsx';
import { normalizeWatchlistName, validateWatchlistName } from '../../hooks/watchlist/name.js';

/** Shared create/rename dialog; validation mirrors the server rules. */
export function WatchlistNameDialog({
  open,
  mode = 'create',
  initialName = '',
  onClose,
  onSubmit,
  pending = false,
  error = null,
}) {
  const [value, setValue] = useState(initialName);
  const [localError, setLocalError] = useState(null);
  const inputId = useId();
  const errorId = useId();

  useEffect(() => {
    if (open) {
      setValue(initialName);
      setLocalError(null);
    }
  }, [open, initialName]);

  const title = mode === 'rename' ? 'Rename watchlist' : 'New watchlist';
  const message = localError ?? error;

  function submit(event) {
    event.preventDefault();
    const validation = validateWatchlistName(value);
    if (validation) {
      setLocalError(validation);
      return;
    }
    setLocalError(null);
    onSubmit?.(normalizeWatchlistName(value));
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      size="sm"
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" disabled={pending} type="submit" form={inputId}>
            {pending ? 'Saving…' : mode === 'rename' ? 'Save' : 'Create'}
          </Button>
        </>
      }
    >
      <form id={inputId} onSubmit={submit}>
        <label htmlFor={`${inputId}-name`} className="text-body-s font-medium text-primary">
          Watchlist name
        </label>
        <input
          id={`${inputId}-name`}
          autoFocus
          value={value}
          maxLength={80}
          onChange={(event) => {
            setValue(event.target.value);
            setLocalError(null);
          }}
          aria-invalid={Boolean(message)}
          aria-describedby={message ? errorId : undefined}
          placeholder="e.g. Long-term ideas"
          className="mt-1.5 h-10 w-full rounded-sm border border-input-border bg-input-bg px-3 text-body text-primary placeholder:text-muted focus:border-focus"
        />
        {message ? (
          <p id={errorId} role="alert" className="mt-1.5 text-body-s text-danger-text">
            {message}
          </p>
        ) : (
          <p className="mt-1.5 text-caption text-muted">
            Up to 40 characters. Names are case-insensitive.
          </p>
        )}
      </form>
    </Modal>
  );
}
