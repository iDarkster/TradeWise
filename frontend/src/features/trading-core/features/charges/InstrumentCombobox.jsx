import { useEffect, useId, useRef, useState } from 'react';
import { cn } from '../../lib/cn.js';
import { useDebouncedValue } from '../../hooks/useDebouncedValue.js';
import { useSearch } from '../../hooks/market/index.js';
import { InstrumentLogo } from '../../components/ui/InstrumentLogo.jsx';
import { SearchIcon } from '../../components/ui/icons.jsx';

/**
 * Accessible stock picker for the calculator. Reuses the market search hook
 * (250ms debounce, equities only) and the GlobalSearch keyboard model:
 * ↑/↓ move, Enter selects, Esc closes.
 */
export function InstrumentCombobox({
  symbol,
  exchange,
  selected,
  onSelect,
  type = 'equity',
  label = 'Stock',
  placeholder = 'Choose a stock',
  optionHint,
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);

  const inputRef = useRef(null);
  const labelId = useId();
  const listId = useId();
  const inputId = useId();

  const debounced = useDebouncedValue(query, 250);
  const term = debounced.trim();
  const search = useSearch({ q: term, type, limit: 6 }, { enabled: open && term.length > 0 });
  const results = search.data ?? [];

  useEffect(() => {
    setActiveIndex(0);
  }, [results.length, term]);

  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  const close = () => {
    setOpen(false);
    setQuery('');
  };

  const choose = (item) => {
    onSelect?.(item);
    close();
  };

  const onKeyDown = (event) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      close();
      return;
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActiveIndex((index) => (results.length === 0 ? 0 : (index + 1) % results.length));
      return;
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIndex((index) =>
        results.length === 0 ? 0 : (index - 1 + results.length) % results.length,
      );
      return;
    }
    if (event.key === 'Enter' && results[activeIndex]) {
      event.preventDefault();
      choose(results[activeIndex]);
    }
  };

  const activeOptionId =
    results.length > 0 ? `${listId}-${Math.min(activeIndex, results.length - 1)}` : undefined;
  const selectedSymbol = selected?.symbol ?? symbol;
  const selectedExchange = selected?.exchange ?? exchange;

  return (
    <div>
      <span id={labelId} className="mb-1.5 block text-body-s font-medium text-primary">
        {label}
      </span>

      {open ? (
        <div className="relative">
          <div className="relative">
            <SearchIcon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
            <input
              ref={inputRef}
              id={inputId}
              type="text"
              role="combobox"
              aria-expanded="true"
              aria-controls={listId}
              aria-autocomplete="list"
              aria-labelledby={labelId}
              aria-activedescendant={activeOptionId}
              autoComplete="off"
              placeholder={
                placeholder === 'Choose a stock' ? 'Search by name or symbol' : placeholder
              }
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={onKeyDown}
              className="h-10 w-full rounded-sm border border-input-border bg-input-bg pl-9 pr-3 text-body text-primary placeholder:text-muted focus:border-focus"
            />
          </div>

          <ul
            role="listbox"
            id={listId}
            aria-label="Stocks"
            className="absolute z-30 mt-1 max-h-72 w-full overflow-y-auto rounded-md border border-default bg-elevated p-1 shadow-popover"
          >
            {term.length === 0 ? (
              <li className="px-3 py-3 text-body-s text-muted">
                Start typing a company name or NSE symbol.
              </li>
            ) : null}

            {term.length > 0 && search.isPending ? (
              <li className="px-3 py-3 text-body-s text-muted">Searching…</li>
            ) : null}

            {term.length > 0 && (search.isError || search.isRefetchError) ? (
              <li className="px-3 py-3 text-body-s text-secondary">
                Search is unavailable right now.
              </li>
            ) : null}

            {term.length > 0 && search.isSuccess && results.length === 0 ? (
              <li className="px-3 py-3 text-body-s text-muted">No stocks found.</li>
            ) : null}

            {results.map((item, index) => (
              <li key={item.instrumentId} role="none">
                <button
                  type="button"
                  id={`${listId}-${index}`}
                  role="option"
                  aria-selected={index === activeIndex}
                  tabIndex={-1}
                  onMouseDown={(event) => event.preventDefault()}
                  onMouseEnter={() => setActiveIndex(index)}
                  onClick={() => choose(item)}
                  className={cn(
                    'flex w-full items-center gap-3 rounded-xs px-2 py-2 text-left transition-colors',
                    index === activeIndex ? 'bg-pill-selected' : 'hover:bg-hover',
                  )}
                >
                  <InstrumentLogo symbol={item.symbol} logoUrl={item.logoUrl} size={32} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-body font-medium text-primary">
                      {item.name}
                    </span>
                    <span className="block truncate text-caption text-muted">
                      {item.symbol} · {item.exchange}
                    </span>
                  </span>
                  {optionHint?.(item) ? (
                    <span className="shrink-0 text-caption text-muted">{optionHint(item)}</span>
                  ) : null}
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="flex min-h-[44px] w-full items-center gap-3 rounded-sm border border-input-border bg-input-bg px-3 py-2 text-left transition-colors hover:border-secondary"
        >
          {selected ? (
            <>
              <InstrumentLogo symbol={selectedSymbol} logoUrl={selected.logoUrl} size={32} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-body font-medium text-primary">
                  {selected.name ?? selectedSymbol}
                </span>
                <span className="block truncate text-caption text-muted">
                  {selectedSymbol}
                  {selectedExchange ? ` · ${selectedExchange}` : ''}
                </span>
              </span>
              <span className="shrink-0 text-body-s font-medium text-link-alt">Change</span>
            </>
          ) : (
            <>
              <SearchIcon className="h-4 w-4 shrink-0 text-muted" />
              <span className="text-body text-muted">
                {symbol ? `Loading ${symbol}…` : placeholder}
              </span>
            </>
          )}
        </button>
      )}
    </div>
  );
}
