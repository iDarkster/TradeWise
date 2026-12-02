import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { cn } from '../../lib/cn.js';
import { useDebouncedValue } from '../../hooks/useDebouncedValue.js';
import { useMovers, useSearch } from '../../hooks/market/index.js';
import { useAuth } from '../../adapters/useAuth.js';
import { useTcPortalRoot } from '../layout/TcPortalRoot.jsx';
import {
  addRecentSearch,
  clearRecentSearches,
  readRecentSearches,
} from '../../lib/recentSearches.js';
import { InstrumentLogo } from '../ui/InstrumentLogo.jsx';
import { pathForInstrument } from '../../lib/instrumentPath.js';
import { Skeleton } from '../ui/Skeleton.jsx';
import { XIcon } from '../ui/icons.jsx';

const FILTERS = [
  { value: 'all', label: 'All', type: undefined },
  { value: 'stock', label: 'Stocks', type: 'equity' },
  { value: 'index', label: 'Indices', type: 'index' },
];

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])';

function SearchRow({ item, index, active, onSelect }) {
  const optionId = `search-option-${index}`;
  return (
    <li role="none">
      <button
        type="button"
        id={optionId}
        role="option"
        aria-selected={active}
        tabIndex={-1}
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => onSelect(item)}
        className={cn(
          'flex h-12 w-full items-center gap-3 px-3 text-left transition-colors',
          active ? 'bg-pill-selected' : 'hover:bg-hover',
        )}
      >
        <InstrumentLogo symbol={item.symbol} logoUrl={item.logoUrl} size={32} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-body font-medium text-primary">{item.name}</span>
          <span className="block truncate text-caption text-muted">
            {item.symbol}
            {item.exchange ? ` · ${item.exchange}` : ''}
          </span>
        </span>
        <span className="shrink-0 text-caption text-secondary">
          {item.instrumentType === 'index' ? 'Index' : 'Stock'}
        </span>
        {item.sector ? (
          <span className="hidden w-32 shrink-0 truncate text-caption text-muted sm:block">
            {item.sector}
          </span>
        ) : null}
      </button>
    </li>
  );
}

/**
 * Global instrument search overlay. Opens from the header field/icon or
 * Ctrl/⌘+K anywhere. Keyboard: ↑/↓ move, Enter opens, Esc closes.
 */
export function GlobalSearch({ open, onClose }) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const portalRoot = useTcPortalRoot();

  const inputRef = useRef(null);
  const panelRef = useRef(null);
  const restoreRef = useRef(null);
  const listboxId = useId();

  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('all');
  const [activeIndex, setActiveIndex] = useState(-1);
  const [recents, setRecents] = useState([]);

  const debounced = useDebouncedValue(query, 250);
  // Clearing the field must clear the results immediately; the debounce only
  // applies while the user is typing.
  const term = query.trim() === '' ? '' : debounced.trim();

  const search = useSearch(
    { q: term, type: FILTERS.find((item) => item.value === filter)?.type },
    { enabled: open && term.length > 0 },
  );
  const movers = useMovers('volume', 6, { enabled: open && term.length === 0 });

  const close = useCallback(() => {
    onClose();
  }, [onClose]);

  // Reset the query each time the overlay opens, and remember the trigger.
  useEffect(() => {
    if (!open) return;
    restoreRef.current = document.activeElement;
    setQuery('');
    setFilter('all');
    setActiveIndex(-1);
    setRecents(readRecentSearches(userId));

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const focusTimer = setTimeout(() => inputRef.current?.focus(), 0);

    return () => {
      clearTimeout(focusTimer);
      document.body.style.overflow = previousOverflow;
      restoreRef.current?.focus?.();
    };
  }, [open, userId]);

  const rows = useMemo(() => {
    if (term.length === 0) {
      const recentRows = recents.map((item) => ({ ...item, key: `recent:${item.path}` }));
      const moverRows = (movers.data ?? []).map((item) => ({
        ...item,
        instrumentType: 'equity',
        key: `mover:${item.instrumentId}`,
      }));
      return [...recentRows, ...moverRows];
    }
    return (search.data ?? []).map((item) => ({ ...item, key: `result:${item.instrumentId}` }));
  }, [term, recents, movers.data, search.data]);

  useEffect(() => {
    setActiveIndex(rows.length > 0 ? 0 : -1);
  }, [rows.length, term]);

  const select = useCallback(
    (item) => {
      const path = item.path ?? pathForInstrument(item);
      addRecentSearch(userId, { ...item, path });
      close();
      navigate(path);
    },
    [close, navigate, userId],
  );

  const onKeyDown = (event) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      close();
      return;
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActiveIndex((index) => (rows.length === 0 ? -1 : (index + 1) % rows.length));
      return;
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIndex((index) => (rows.length === 0 ? -1 : (index - 1 + rows.length) % rows.length));
      return;
    }
    if (event.key === 'Enter' && activeIndex >= 0 && rows[activeIndex]) {
      event.preventDefault();
      select(rows[activeIndex]);
      return;
    }
    if (event.key === 'Tab') {
      const nodes = Array.from(panelRef.current?.querySelectorAll(FOCUSABLE) ?? []);
      if (nodes.length === 0) return;
      const first = nodes[0];
      const last = nodes[nodes.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }
  };

  if (!open) return null;

  const loading = term.length > 0 && search.isPending;
  const failed = search.isError || search.isRefetchError;
  const noResults = term.length > 0 && search.isSuccess && rows.length === 0;

  return createPortal(
    <div className="fixed inset-0 z-[1100]" role="presentation">
      <div
        className="absolute inset-0 bg-scrim"
        aria-hidden="true"
        onClick={close}
        data-testid="search-scrim"
      />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label="Search stocks and indices"
        onKeyDown={onKeyDown}
        className="absolute inset-x-3 top-20 flex max-h-[calc(100vh-6rem)] flex-col rounded-lg border border-default bg-elevated shadow-popover md:inset-x-auto md:left-1/2 md:top-20 md:h-auto md:max-h-[70vh] md:w-[600px] md:-translate-x-1/2 lg:w-[680px]"
      >
        <div className="flex h-14 shrink-0 items-center gap-3 border-b border-divider px-4 md:h-[56px]">
          <input
            ref={inputRef}
            type="text"
            role="combobox"
            aria-expanded="true"
            aria-controls={listboxId}
            aria-autocomplete="list"
            aria-activedescendant={
              activeIndex >= 0 && rows[activeIndex] ? `search-option-${activeIndex}` : undefined
            }
            aria-label="Search stocks and indices"
            placeholder="Search stocks and indices"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            className="h-full min-w-0 flex-1 bg-transparent text-body-l text-primary outline-none placeholder:text-muted"
          />
          <button
            type="button"
            onClick={close}
            aria-label="Close search"
            className="inline-flex h-9 w-9 items-center justify-center rounded-full text-secondary hover:bg-hover hover:text-primary"
          >
            <XIcon />
          </button>
        </div>

        <div className="flex shrink-0 gap-3 overflow-x-auto border-b border-divider px-4 py-2">
          {FILTERS.map((item) => (
            <button
              key={item.value}
              type="button"
              aria-pressed={filter === item.value}
              onClick={() => setFilter(item.value)}
              className={cn(
                'inline-flex h-9 shrink-0 items-center rounded-pill border px-4 text-body-s font-medium transition-colors',
                filter === item.value
                  ? 'border-primary bg-pill-selected text-primary'
                  : 'border-default bg-surface text-secondary hover:bg-hover hover:text-primary',
              )}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto p-2">
          {loading ? (
            <div className="space-y-2 p-2" role="status">
              <span className="sr-only">Searching…</span>
              {[0, 1, 2].map((row) => (
                <div key={row} className="flex h-12 items-center gap-3">
                  <Skeleton className="h-8 w-8" rounded="rounded-sm" />
                  <div className="flex-1 space-y-1.5">
                    <Skeleton className="h-3.5 w-40" />
                    <Skeleton className="h-3 w-24" />
                  </div>
                </div>
              ))}
            </div>
          ) : null}

          {failed && !loading ? (
            <div role="alert" className="flex flex-col items-center gap-3 px-4 py-10 text-center">
              <p className="text-body text-secondary">Search is unavailable right now.</p>
              <button
                type="button"
                onClick={() => search.refetch()}
                className="rounded-xs font-medium text-link-alt hover:underline"
              >
                Try again
              </button>
            </div>
          ) : null}

          {!loading && !failed && noResults ? (
            <div className="flex flex-col items-center gap-2 px-4 py-12 text-center">
              <div className="flex h-14 w-14 items-center justify-center rounded-full bg-surface-2 text-muted">
                <span aria-hidden="true" className="text-h4">
                  ?
                </span>
              </div>
              <p className="text-body font-medium text-primary">No results for “{term}”</p>
              <p className="text-body-s text-secondary">Try a company name or NSE symbol.</p>
            </div>
          ) : null}

          {!loading && !failed && rows.length > 0 ? (
            <div id={listboxId} role="listbox" aria-label="Search results">
              {term.length === 0 ? (
                <>
                  {recents.length > 0 ? (
                    <>
                      <div className="flex items-center justify-between px-3 pb-1 pt-2">
                        <h3 className="text-overline uppercase text-muted">Recent searches</h3>
                        <button
                          type="button"
                          onClick={() => setRecents(clearRecentSearches(userId))}
                          className="rounded-xs text-caption text-link-alt hover:underline"
                        >
                          Clear
                        </button>
                      </div>
                      <ul>
                        {rows.slice(0, recents.length).map((item, index) => (
                          <SearchRow
                            key={item.key}
                            item={item}
                            index={index}
                            active={index === activeIndex}
                            onSelect={select}
                          />
                        ))}
                      </ul>
                    </>
                  ) : null}

                  {rows.length > recents.length ? (
                    <>
                      <h3 className="px-3 pb-1 pt-2 text-overline uppercase text-muted">
                        Most active today
                      </h3>
                      <ul>
                        {rows.slice(recents.length).map((item, offset) => {
                          const index = recents.length + offset;
                          return (
                            <SearchRow
                              key={item.key}
                              item={item}
                              index={index}
                              active={index === activeIndex}
                              onSelect={select}
                            />
                          );
                        })}
                      </ul>
                    </>
                  ) : null}
                </>
              ) : (
                <ul>
                  {rows.map((item, index) => (
                    <SearchRow
                      key={item.key}
                      item={item}
                      index={index}
                      active={index === activeIndex}
                      onSelect={select}
                    />
                  ))}
                </ul>
              )}
            </div>
          ) : null}

          {term.length === 0 && !movers.isPending && rows.length === 0 ? (
            <p className="px-4 py-10 text-center text-body-s text-muted">
              Start typing to search stocks and indices.
            </p>
          ) : null}
        </div>

        <div className="hidden shrink-0 border-t border-divider px-4 py-2 text-caption text-muted md:block">
          ↑↓ to navigate · Enter to open · Esc to close
        </div>
      </div>
    </div>,
    portalRoot ?? document.body,
  );
}
