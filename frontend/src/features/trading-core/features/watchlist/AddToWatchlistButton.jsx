import { useEffect, useId, useRef, useState } from 'react';
import { cn } from '../../lib/cn.js';
import {
  MAX_ITEMS_PER_WATCHLIST,
  MAX_WATCHLISTS_PER_USER,
  normalizeWatchlistName,
  useAddToWatchlist,
  useCreateWatchlist,
  useRemoveFromWatchlist,
  useWatchlistMembership,
  useWatchlists,
  validateWatchlistName,
  watchlistErrorMessage,
} from '../../hooks/watchlist/index.js';
import { useToast } from '../../providers/toast-context.js';
import { Badge } from '../../components/ui/Badge.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { Popover } from '../../components/ui/Popover.jsx';
import { Skeleton } from '../../components/ui/Skeleton.jsx';
import { BookmarkIcon, PlusIcon } from '../../components/ui/icons.jsx';

/**
 * Outline "Watchlist" trigger with a checkbox popover. Toggling a list updates
 * membership/counts optimistically; a new list can be created and populated in
 * one step. The embeddable panel becomes a bottom sheet below md.
 */
export function AddToWatchlistButton({ instrument, className }) {
  const instrumentId = instrument?.id ?? instrument?.instrumentId;
  const instrumentRef = useRef(instrument);
  instrumentRef.current = instrument;

  const listsQuery = useWatchlists({ enabled: Boolean(instrumentId) });
  const membershipQuery = useWatchlistMembership(instrumentId ? [instrumentId] : [], {
    enabled: Boolean(instrumentId),
  });
  const addMutation = useAddToWatchlist();
  const removeMutation = useRemoveFromWatchlist();
  const createMutation = useCreateWatchlist();
  const { toast } = useToast();

  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState('');
  const [newError, setNewError] = useState(null);
  const [pendingListId, setPendingListId] = useState(null);

  const inputRef = useRef(null);
  const newInputId = useId();
  const newErrorId = useId();

  useEffect(() => {
    if (creating) inputRef.current?.focus();
  }, [creating]);

  if (!instrumentId) return null;

  const lists = Array.isArray(listsQuery.data?.data) ? listsQuery.data.data : [];
  const memberIds = Array.isArray(membershipQuery.data?.[instrumentId])
    ? membershipQuery.data[instrumentId]
    : [];
  const active = memberIds.length > 0;
  const limitReached = lists.length >= MAX_WATCHLISTS_PER_USER;
  const loading = listsQuery.isPending || (membershipQuery.isPending && lists.length > 0);

  function buildInstrument() {
    const source = instrumentRef.current;
    return {
      id: source.id ?? source.instrumentId,
      symbol: source.symbol,
      exchange: source.exchange,
      name: source.name ?? source.symbol,
      instrumentType: source.instrumentType,
      sector: source.sector ?? null,
      isActive: true,
      isTradable: source.instrumentType !== 'index',
    };
  }

  async function toggle(list) {
    if (pendingListId) return;
    const isMember = memberIds.includes(list.id);
    if (!isMember && list.itemCount >= MAX_ITEMS_PER_WATCHLIST) {
      toast({
        title: `This watchlist is full (${MAX_ITEMS_PER_WATCHLIST} stocks).`,
        tone: 'danger',
      });
      return;
    }

    setPendingListId(list.id);
    try {
      if (isMember) {
        await removeMutation.mutateAsync({ watchlistId: list.id, instrumentId });
        toast({ title: `Removed from ${list.name}` });
      } else {
        await addMutation.mutateAsync({
          watchlistId: list.id,
          list,
          instrument: buildInstrument(),
          instrumentId,
        });
        toast({ title: `Added to ${list.name}`, tone: 'success' });
      }
    } catch (error) {
      toast({ title: watchlistErrorMessage(error), tone: 'danger' });
    } finally {
      setPendingListId(null);
    }
  }

  async function createAndAdd(event) {
    event.preventDefault();
    if (limitReached) {
      setNewError(`You can have up to ${MAX_WATCHLISTS_PER_USER} watchlists.`);
      return;
    }
    const validation = validateWatchlistName(newName);
    if (validation) {
      setNewError(validation);
      return;
    }

    setNewError(null);
    try {
      const created = await createMutation.mutateAsync(normalizeWatchlistName(newName));
      await addMutation.mutateAsync({
        watchlistId: created.id,
        list: created,
        instrument: buildInstrument(),
        instrumentId,
      });
      toast({ title: `Added to ${created.name}`, tone: 'success' });
      setNewName('');
      setCreating(false);
    } catch (error) {
      setNewError(watchlistErrorMessage(error));
    }
  }

  function cancelCreate() {
    setCreating(false);
    setNewName('');
    setNewError(null);
  }

  const retry = () => {
    listsQuery.refetch();
    membershipQuery.refetch();
  };

  return (
    <Popover
      label="Add to watchlist"
      align="end"
      className={className}
      caret
      panelClassName="fixed inset-x-3 bottom-3 z-50 max-h-[70vh] w-auto overflow-y-auto rounded-lg p-4 md:absolute md:inset-x-auto md:bottom-auto md:right-0 md:top-full md:mt-2 md:w-[360px]"
      trigger={
        <Button
          variant="outline"
          size="md"
          aria-pressed={active}
          className={cn('gap-1.5', active && 'border-primary text-primary')}
        >
          <BookmarkIcon filled={active} className="h-4 w-4" />
          Watchlist
        </Button>
      }
    >
      <div>
        <h2 className="text-body-l font-semibold text-primary">Add to watchlist</h2>

        {loading ? (
          <div role="status" className="mt-3 space-y-2">
            <span className="sr-only">Loading your watchlists…</span>
            {[0, 1, 2].map((row) => (
              <Skeleton key={row} className="h-12 w-full" />
            ))}
          </div>
        ) : null}

        {!loading && (listsQuery.isError || membershipQuery.isError) ? (
          <div role="alert" className="mt-3">
            <p className="text-body-s text-secondary">Your watchlists could not be loaded.</p>
            <Button variant="outline" size="sm" className="mt-2" onClick={retry}>
              Retry
            </Button>
          </div>
        ) : null}

        {!loading && !listsQuery.isError && !membershipQuery.isError ? (
          <ul className="mt-2 divide-y divide-divider">
            {lists.map((list) => {
              const checked = memberIds.includes(list.id);
              const full = !checked && list.itemCount >= MAX_ITEMS_PER_WATCHLIST;
              const disabled = pendingListId !== null || full;
              return (
                <li key={list.id}>
                  <label
                    className={cn(
                      'flex min-h-[48px] cursor-pointer items-center gap-3 py-2',
                      disabled && 'cursor-not-allowed opacity-60',
                    )}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={disabled}
                      onChange={() => toggle(list)}
                      className="h-4 w-4 shrink-0 accent-brand"
                      aria-label={`${checked ? 'Remove from' : 'Add to'} ${list.name}`}
                    />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-2">
                        <span className="truncate text-body text-primary">{list.name}</span>
                        {list.isDefault ? <Badge>Default</Badge> : null}
                      </span>
                      <span className="block text-caption text-muted">
                        {list.itemCount} {list.itemCount === 1 ? 'stock' : 'stocks'}
                        {full ? ` · Full (${MAX_ITEMS_PER_WATCHLIST})` : ''}
                      </span>
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
        ) : null}

        {!loading && !listsQuery.isError ? (
          <div className="mt-2 border-t border-divider pt-2">
            {creating ? (
              <form onSubmit={createAndAdd} className="py-1">
                <label htmlFor={newInputId} className="sr-only">
                  New watchlist name
                </label>
                <input
                  ref={inputRef}
                  id={newInputId}
                  value={newName}
                  maxLength={80}
                  onChange={(event) => {
                    setNewName(event.target.value);
                    setNewError(null);
                  }}
                  onKeyDown={(event) => {
                    if (event.key === 'Escape') {
                      event.stopPropagation();
                      cancelCreate();
                    }
                  }}
                  aria-invalid={Boolean(newError)}
                  aria-describedby={newError ? newErrorId : undefined}
                  placeholder="Watchlist name"
                  className="h-10 w-full rounded-sm border border-input-border bg-input-bg px-3 text-body text-primary placeholder:text-muted focus:border-focus"
                />
                {newError ? (
                  <p id={newErrorId} className="mt-1 text-caption text-danger-text" role="alert">
                    {newError}
                  </p>
                ) : null}
                <div className="mt-2 flex gap-2">
                  <Button
                    type="submit"
                    variant="primary"
                    size="sm"
                    disabled={createMutation.isPending || addMutation.isPending}
                  >
                    {createMutation.isPending || addMutation.isPending ? 'Creating…' : 'Create'}
                  </Button>
                  <Button variant="outline" size="sm" onClick={cancelCreate}>
                    Cancel
                  </Button>
                </div>
              </form>
            ) : (
              <button
                type="button"
                onClick={() => setCreating(true)}
                className="flex min-h-[44px] w-full items-center gap-2 rounded-xs px-1 text-body font-medium text-link-alt transition-colors hover:bg-hover disabled:cursor-not-allowed disabled:opacity-50"
                disabled={limitReached}
                aria-describedby={limitReached ? 'watchlist-limit-note' : undefined}
              >
                <PlusIcon className="h-4 w-4" />
                New watchlist
              </button>
            )}

            {limitReached ? (
              <p id="watchlist-limit-note" className="px-1 text-caption text-muted">
                You can have up to {MAX_WATCHLISTS_PER_USER} watchlists.
              </p>
            ) : null}
          </div>
        ) : null}
      </div>
    </Popover>
  );
}
