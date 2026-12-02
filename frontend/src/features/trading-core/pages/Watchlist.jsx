import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { formatAsOf } from '../lib/format.js';
import { instrumentKey } from '../lib/trading.js';
import { instrumentPath } from '../lib/instrumentPath.js';
import { MARKET_STATE_LABEL } from '../config/market.js';
import { useDocumentTitle } from '../hooks/useDocumentTitle.js';
import { useMediaQuery } from '../hooks/useMediaQuery.js';
import { useMarketStatus } from '../hooks/market/index.js';
import {
  MAX_ITEMS_PER_WATCHLIST,
  MAX_WATCHLISTS_PER_USER,
  watchlistErrorMessage,
  validateWatchlistName,
  useAddToWatchlist,
  useCreateWatchlist,
  useDeleteWatchlist,
  useRemoveFromWatchlist,
  useRenameWatchlist,
  useWatchlistItems,
  useWatchlists,
} from '../hooks/watchlist/index.js';
import { useToast } from '../providers/toast-context.js';
import { InstrumentCombobox } from '../features/charges/InstrumentCombobox.jsx';
import { TradePanel } from '../features/trading/TradePanel.jsx';
import { TradeSheet } from '../features/trading/TradeColumn.jsx';
import { BalanceFooter } from '../components/market/BalanceFooter.jsx';
import { Badge } from '../components/ui/Badge.jsx';
import { Button } from '../components/ui/Button.jsx';
import { Card } from '../components/ui/Card.jsx';
import { Chip } from '../components/ui/Chip.jsx';
import { EmptyState } from '../components/ui/EmptyState.jsx';
import { IconButton } from '../components/ui/IconButton.jsx';
import { Modal } from '../components/ui/Modal.jsx';
import { Popover } from '../components/ui/Popover.jsx';
import { Skeleton } from '../components/ui/Skeleton.jsx';
import { MoreIcon } from '../components/ui/icons.jsx';
import { WatchlistTable } from '../features/watchlist/WatchlistTable.jsx';
import { WatchlistNameDialog } from '../features/watchlist/WatchlistNameDialog.jsx';

function IndexInfoCard({ item }) {
  return (
    <Card>
      <h2 className="text-h4 text-primary">Indices can&apos;t be traded</h2>
      <p className="mt-2 text-body text-secondary">
        {item.instrument.name} is market reference data, so it can be followed here but not bought
        or sold.
      </p>
      <Link to={instrumentPath(item.instrument)} className="mt-4 inline-block">
        <Button variant="outline">View details</Button>
      </Link>
    </Card>
  );
}

function ErrorCard({ message, onRetry }) {
  return (
    <div role="alert" className="rounded-lg border border-default bg-surface p-5">
      <p className="text-body text-secondary">{message}</p>
      <Button variant="outline" size="sm" className="mt-3" onClick={onRetry}>
        Retry
      </Button>
    </div>
  );
}

/** Watchlist page: lists, live quotes, sparklines and a trade panel. */
export default function Watchlist() {
  useDocumentTitle('Watchlist');
  const isDesktop = useMediaQuery('(min-width: 1024px)');
  const { toast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();

  const listsQuery = useWatchlists();
  const lists = Array.isArray(listsQuery.data?.data) ? listsQuery.data.data : [];
  const meta = listsQuery.data?.meta ?? null;

  const requestedListId = searchParams.get('list');
  const selectedList =
    lists.find((list) => list.id === requestedListId) ??
    lists.find((list) => list.isDefault) ??
    lists[0] ??
    null;

  const itemsQuery = useWatchlistItems(selectedList?.id);
  const items = itemsQuery.data?.items ?? [];
  const itemsMeta = itemsQuery.data?.meta ?? null;

  const marketStatus = useMarketStatus();
  const addMutation = useAddToWatchlist();
  const removeMutation = useRemoveFromWatchlist();
  const createMutation = useCreateWatchlist();
  const renameMutation = useRenameWatchlist();
  const deleteMutation = useDeleteWatchlist();

  const [createOpen, setCreateOpen] = useState(false);
  const [renameOpen, setRenameOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [addMessage, setAddMessage] = useState(null);
  const [removingId, setRemovingId] = useState(null);

  const searchRef = useRef(null);
  const pillRefs = useRef(new Map());

  const selectedSymbol = searchParams.get('symbol');
  const selectedItem =
    items.find((item) => instrumentKey(item.instrument) === selectedSymbol) ?? null;
  const selectedInstrument =
    selectedItem && selectedItem.instrument.instrumentType !== 'index'
      ? {
          ...selectedItem.instrument,
          isTradable: Boolean(selectedItem.instrument.isTradable),
          quote: selectedItem.quote,
        }
      : null;

  function updateParams(patch) {
    setSearchParams(
      (previous) => {
        const next = new URLSearchParams(previous);
        for (const [key, value] of Object.entries(patch)) {
          if (value === undefined || value === null || value === '') next.delete(key);
          else next.set(key, String(value));
        }
        return next;
      },
      { replace: true },
    );
  }

  // Keep the selected list in the URL, even when the default was chosen
  // implicitly or a deep link pointed at a list that no longer exists.
  useEffect(() => {
    if (!selectedList) return;
    if (requestedListId === selectedList.id) return;
    updateParams({ list: selectedList.id });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedList?.id, requestedListId]);

  // A removed instrument must not leave a dangling pane selection.
  useEffect(() => {
    if (!selectedSymbol || itemsQuery.isPending || itemsQuery.isError) return;
    if (selectedItem) return;
    updateParams({ symbol: undefined });
    setSheetOpen(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedSymbol, selectedItem, itemsQuery.isPending, itemsQuery.isError]);

  function selectList(id) {
    setAddMessage(null);
    updateParams({ list: id, symbol: undefined });
    setSheetOpen(false);
  }

  function onPillKeyDown(event, index) {
    if (!['ArrowRight', 'ArrowLeft', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    let next = index;
    if (event.key === 'ArrowRight') next = (index + 1) % lists.length;
    if (event.key === 'ArrowLeft') next = (index - 1 + lists.length) % lists.length;
    if (event.key === 'Home') next = 0;
    if (event.key === 'End') next = lists.length - 1;
    const target = lists[next];
    if (!target) return;
    selectList(target.id);
    pillRefs.current.get(target.id)?.focus();
  }

  function selectItem(item) {
    updateParams({ symbol: instrumentKey(item.instrument) });
    if (!isDesktop && item.instrument.instrumentType !== 'index') setSheetOpen(true);
  }

  async function addInstrument(result) {
    if (!selectedList) return;
    setAddMessage(null);

    if (items.some((item) => item.instrument.id === result.instrumentId)) {
      setAddMessage('Already in this watchlist');
      toast({ title: 'Already in this watchlist' });
      return;
    }
    if (selectedList.itemCount >= MAX_ITEMS_PER_WATCHLIST) {
      setAddMessage(`This watchlist is full (${MAX_ITEMS_PER_WATCHLIST} stocks).`);
      return;
    }

    try {
      await addMutation.mutateAsync({
        watchlistId: selectedList.id,
        list: selectedList,
        instrumentId: result.instrumentId,
        instrument: {
          id: result.instrumentId,
          symbol: result.symbol,
          exchange: result.exchange,
          name: result.name ?? result.symbol,
          instrumentType: result.instrumentType,
          sector: result.sector ?? null,
          isActive: true,
          isTradable: result.instrumentType !== 'index',
        },
      });
      toast({ title: `Added ${result.symbol} to ${selectedList.name}`, tone: 'success' });
      setAddMessage(null);
    } catch (error) {
      const message = watchlistErrorMessage(error);
      setAddMessage(message);
      toast({ title: message, tone: 'danger' });
    }
  }

  function removeItem(item) {
    if (!selectedList) return;
    const { instrument } = item;
    setRemovingId(instrument.id);

    removeMutation.mutate(
      { watchlistId: selectedList.id, instrumentId: instrument.id },
      {
        onSuccess: () => {
          setRemovingId(null);
          toast({
            title: `Removed ${instrument.symbol} from ${selectedList.name}`,
            action: {
              label: 'Undo',
              onClick: () =>
                addMutation.mutate({
                  watchlistId: selectedList.id,
                  list: selectedList,
                  instrumentId: instrument.id,
                  instrument,
                }),
            },
          });
        },
        onError: (error) => {
          setRemovingId(null);
          toast({ title: watchlistErrorMessage(error), tone: 'danger' });
        },
      },
    );
  }

  async function submitCreate(name) {
    try {
      const created = await createMutation.mutateAsync(name);
      toast({ title: `Created ${created.name}`, tone: 'success' });
      setCreateOpen(false);
      selectList(created.id);
    } catch {
      // The dialog renders the mapped error from the mutation.
    }
  }

  async function submitRename(name) {
    if (!selectedList) return;
    const validation = validateWatchlistName(name);
    if (validation) return;
    try {
      await renameMutation.mutateAsync({ watchlistId: selectedList.id, name });
      toast({ title: 'Watchlist renamed', tone: 'success' });
      setRenameOpen(false);
    } catch {
      // The dialog renders the mapped error from the mutation.
    }
  }

  function confirmDelete() {
    if (!selectedList || selectedList.isDefault) return;
    deleteMutation.mutate(
      { watchlistId: selectedList.id },
      {
        onSuccess: () => {
          toast({ title: `Deleted ${selectedList.name}` });
          setDeleteOpen(false);
          updateParams({ symbol: undefined });
          const fallback = lists.find((list) => list.id !== selectedList.id && list.isDefault);
          if (fallback) updateParams({ list: fallback.id });
        },
        onError: (error) => toast({ title: watchlistErrorMessage(error), tone: 'danger' }),
      },
    );
  }

  const listLimitReached = lists.length >= MAX_WATCHLISTS_PER_USER;
  const showEmpty = !itemsQuery.isPending && !itemsQuery.isError && items.length === 0;

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <h1 className="text-h1 text-primary">Watchlists</h1>
          <p className="text-body text-secondary">
            The stocks and indices you follow, with live prices and a one-click trade.
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          className="rounded-pill"
          onClick={() => setCreateOpen(true)}
          disabled={listsQuery.isPending || listLimitReached}
          aria-describedby={listLimitReached ? 'watchlist-limit-page-note' : undefined}
        >
          + New
        </Button>
      </header>

      {listLimitReached ? (
        <p id="watchlist-limit-page-note" className="text-caption text-muted">
          You can have up to {MAX_WATCHLISTS_PER_USER} watchlists.
        </p>
      ) : null}

      {listsQuery.isError ? (
        <ErrorCard
          message="Your watchlists could not be loaded."
          onRetry={() => listsQuery.refetch()}
        />
      ) : null}

      {listsQuery.isPending ? (
        <div role="status" className="flex gap-2">
          <span className="sr-only">Loading your watchlists…</span>
          {[0, 1, 2].map((pill) => (
            <Skeleton key={pill} className="h-9 w-28" rounded="rounded-pill" />
          ))}
        </div>
      ) : null}

      {!listsQuery.isPending && !listsQuery.isError && selectedList ? (
        <div className="flex items-center gap-2">
          <div
            role="tablist"
            aria-label="Watchlists"
            className="-mx-1 flex min-w-0 flex-1 gap-2 overflow-x-auto px-1 py-1"
          >
            {lists.map((list, index) => {
              const selected = list.id === selectedList.id;
              return (
                <Chip
                  key={list.id}
                  role="tab"
                  selected={selected}
                  aria-selected={selected}
                  tabIndex={selected ? 0 : -1}
                  ref={(node) => {
                    if (node) pillRefs.current.set(list.id, node);
                    else pillRefs.current.delete(list.id);
                  }}
                  onClick={() => selectList(list.id)}
                  onKeyDown={(event) => onPillKeyDown(event, index)}
                  className="shrink-0"
                >
                  <span className="max-w-[12rem] truncate">{list.name}</span>
                  <span className="text-muted tabular-nums">{list.itemCount}</span>
                </Chip>
              );
            })}
          </div>

          <Popover
            label="Watchlist actions"
            align="end"
            trigger={
              <IconButton label="Watchlist actions" size="sm">
                <MoreIcon />
              </IconButton>
            }
          >
            <div className="w-44 py-1">
              <button
                type="button"
                onClick={() => setRenameOpen(true)}
                className="flex min-h-[40px] w-full items-center rounded-xs px-2 text-left text-body text-primary hover:bg-hover"
              >
                Rename
              </button>
              <button
                type="button"
                disabled={selectedList.isDefault}
                aria-describedby={selectedList.isDefault ? 'default-list-note' : undefined}
                onClick={() => setDeleteOpen(true)}
                className="flex min-h-[40px] w-full items-center rounded-xs px-2 text-left text-body text-danger-text hover:bg-hover disabled:cursor-not-allowed disabled:text-muted"
              >
                Delete
              </button>
              {selectedList.isDefault ? (
                <p id="default-list-note" className="px-2 pb-1 text-caption text-muted">
                  The default watchlist can&apos;t be deleted.
                </p>
              ) : null}
            </div>
          </Popover>
        </div>
      ) : null}

      {!listsQuery.isPending && !listsQuery.isError && !selectedList ? (
        <Card>
          <EmptyState
            title="No watchlists yet"
            description="Create a watchlist to start following stocks."
            action={
              <Button variant="primary" onClick={() => setCreateOpen(true)}>
                New watchlist
              </Button>
            }
          />
        </Card>
      ) : null}

      {selectedList ? (
        <div className="grid gap-8 lg:grid-cols-[minmax(0,681px)_327px] lg:gap-7">
          <div className="min-w-0 space-y-4">
            <div ref={searchRef}>
              <InstrumentCombobox
                label="Add stocks"
                placeholder="Add stocks"
                type={null}
                onSelect={addInstrument}
                optionHint={(item) =>
                  items.some((entry) => entry.instrument.id === item.instrumentId)
                    ? 'In list'
                    : undefined
                }
              />
            </div>
            {addMessage ? (
              <p role="status" className="text-body-s text-danger-text">
                {addMessage}
              </p>
            ) : null}

            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-caption text-secondary">
              {itemsMeta?.asOf ? <span>{formatAsOf(itemsMeta.asOf)}</span> : null}
              <span>
                {MARKET_STATE_LABEL[marketStatus.data?.state] ?? 'Market state unavailable'}
              </span>
              {itemsMeta?.isStale ? <Badge tone="warning">Delayed data</Badge> : null}
              {meta ? (
                <span className="text-muted">
                  {Math.min(selectedList.itemCount, meta.maxItemsPerWatchlist)}/
                  {meta.maxItemsPerWatchlist} stocks
                </span>
              ) : null}
            </div>

            {itemsMeta?.quotesUnavailable ? (
              <div
                role="status"
                className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-warning bg-surface-2 px-4 py-2.5"
              >
                <span className="text-body-s text-secondary">
                  Prices are temporarily unavailable
                </span>
                <Button variant="outline" size="sm" onClick={() => itemsQuery.refetch()}>
                  Retry
                </Button>
              </div>
            ) : null}

            {itemsQuery.isError ? (
              <ErrorCard
                message="This watchlist could not be loaded."
                onRetry={() => itemsQuery.refetch()}
              />
            ) : null}

            {itemsQuery.isPending ? (
              <div role="status" className="space-y-2">
                <span className="sr-only">Loading watchlist stocks…</span>
                {[0, 1, 2, 3].map((row) => (
                  <Skeleton key={row} className="h-16 w-full" />
                ))}
              </div>
            ) : null}

            {showEmpty ? (
              <Card>
                <EmptyState
                  title="This watchlist is empty"
                  description="Search above to add stocks, or explore the market."
                  action={
                    <div className="flex flex-wrap justify-center gap-2">
                      <Button
                        variant="primary"
                        onClick={() => searchRef.current?.querySelector('button')?.focus()}
                      >
                        Add stocks
                      </Button>
                      <Link to="/explore">
                        <Button variant="outline">Explore stocks</Button>
                      </Link>
                    </div>
                  }
                />
              </Card>
            ) : null}

            {!itemsQuery.isPending && !itemsQuery.isError && items.length > 0 ? (
              <WatchlistTable
                items={items}
                listName={selectedList.name}
                selectedKey={selectedSymbol ?? undefined}
                onSelect={selectItem}
                onRemove={removeItem}
                removingId={removingId}
              />
            ) : null}

            {selectedItem && selectedItem.instrument.instrumentType === 'index' ? (
              <div className="lg:hidden">
                <IndexInfoCard item={selectedItem} />
              </div>
            ) : null}
          </div>

          <aside className="hidden min-w-0 lg:sticky lg:top-[88px] lg:block lg:self-start">
            <div className="space-y-6">
              {selectedInstrument ? (
                <>
                  <TradePanel key={selectedInstrument.id} instrument={selectedInstrument} />
                  <Link
                    to={instrumentPath(selectedItem.instrument)}
                    className="inline-block text-body-s font-medium text-link-alt hover:underline"
                  >
                    View stock
                  </Link>
                </>
              ) : selectedItem ? (
                <IndexInfoCard item={selectedItem} />
              ) : (
                <>
                  <Card>
                    <EmptyState
                      title="Select a stock to get started"
                      description="Pick a row to trade it or open its details."
                    />
                  </Card>
                  <BalanceFooter />
                </>
              )}
            </div>
          </aside>
        </div>
      ) : null}

      <TradeSheet
        open={sheetOpen && Boolean(selectedInstrument)}
        onClose={() => setSheetOpen(false)}
        instrument={selectedInstrument}
        initialSide="BUY"
      />

      <WatchlistNameDialog
        open={createOpen}
        mode="create"
        onClose={() => setCreateOpen(false)}
        onSubmit={submitCreate}
        pending={createMutation.isPending}
        error={createMutation.error ? watchlistErrorMessage(createMutation.error) : null}
      />

      <WatchlistNameDialog
        open={renameOpen}
        mode="rename"
        initialName={selectedList?.name ?? ''}
        onClose={() => setRenameOpen(false)}
        onSubmit={submitRename}
        pending={renameMutation.isPending}
        error={renameMutation.error ? watchlistErrorMessage(renameMutation.error) : null}
      />

      <Modal
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        title={`Delete ${selectedList?.name ?? 'watchlist'}?`}
        size="sm"
        footer={
          <>
            <Button variant="outline" onClick={() => setDeleteOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              onClick={confirmDelete}
              disabled={deleteMutation.isPending || selectedList?.isDefault}
            >
              {deleteMutation.isPending ? 'Deleting…' : 'Delete'}
            </Button>
          </>
        }
      >
        <p className="text-body text-secondary">
          The stocks in it won&apos;t be affected elsewhere.
        </p>
      </Modal>
    </div>
  );
}
