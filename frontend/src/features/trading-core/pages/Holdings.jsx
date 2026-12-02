import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Button } from '../components/ui/Button.jsx';
import { Card } from '../components/ui/Card.jsx';
import { EmptyState } from '../components/ui/EmptyState.jsx';
import { Skeleton } from '../components/ui/Skeleton.jsx';
import { BalanceFooter } from '../components/market/BalanceFooter.jsx';
import { useDocumentTitle } from '../hooks/useDocumentTitle.js';
import { useMediaQuery } from '../hooks/useMediaQuery.js';
import { useQuotes } from '../hooks/market/index.js';
import { useHoldings, useSparklines } from '../hooks/trading/index.js';
import { TradePanel } from '../features/trading/TradePanel.jsx';
import { TradeSheet } from '../features/trading/TradeColumn.jsx';
import { PortfolioSummaryCard } from '../features/holdings/PortfolioSummaryCard.jsx';
import { HoldingsTable } from '../features/holdings/HoldingsTable.jsx';
import { instrumentKey } from '../lib/trading.js';

/** Holdings (spec §4.2): summary + sortable table and a sticky trade panel. */
export default function Holdings() {
  useDocumentTitle('Holdings');
  const isDesktop = useMediaQuery('(min-width: 1024px)');
  const [searchParams, setSearchParams] = useSearchParams();
  const [sheetOpen, setSheetOpen] = useState(false);

  const query = useHoldings();
  const holdings = query.data?.data ?? [];
  const meta = query.data?.meta ?? null;

  const selectedSymbol = searchParams.get('symbol');
  const selected =
    holdings.find((holding) => instrumentKey(holding.instrument) === selectedSymbol) ?? null;

  const sparklines = useSparklines(holdings.map((holding) => holding.instrument.id));
  const selectedQuote = useQuotes(selected ? [selected.instrument.id] : [], {
    enabled: Boolean(selected),
  });

  const selectedInstrument = selected
    ? {
        ...selected.instrument,
        instrumentType: 'equity',
        isTradable: true,
        quote: selectedQuote.data?.[0] ?? null,
      }
    : null;

  function selectHolding(holding) {
    setSearchParams(
      (previous) => {
        const next = new URLSearchParams(previous);
        next.set('symbol', instrumentKey(holding.instrument));
        return next;
      },
      { replace: true },
    );
    if (!isDesktop) setSheetOpen(true);
  }

  // A fully sold holding disappears: clear the selection with it.
  useEffect(() => {
    if (!selectedSymbol || query.isPending || query.isError) return;
    if (selected) return;
    setSearchParams(
      (previous) => {
        const next = new URLSearchParams(previous);
        next.delete('symbol');
        return next;
      },
      { replace: true },
    );
    setSheetOpen(false);
  }, [selectedSymbol, selected, query.isPending, query.isError, setSearchParams]);

  const noHoldings = !query.isPending && !query.isError && holdings.length === 0;

  return (
    <div className="space-y-6">
      <header className="space-y-1">
        <h1 className="text-h1 text-primary">Holdings</h1>
        <p className="text-body text-secondary">
          The shares you own with virtual money, valued at the latest price.
        </p>
      </header>

      <div className="grid gap-8 lg:grid-cols-[minmax(0,681px)_327px] lg:gap-7">
        <div className="min-w-0 space-y-6">
          <PortfolioSummaryCard />

          {query.isPending ? (
            <div role="status" className="space-y-2">
              <span className="sr-only">Loading your holdings…</span>
              {[0, 1, 2].map((row) => (
                <Skeleton key={row} className="h-16 w-full" />
              ))}
            </div>
          ) : null}

          {query.isError ? (
            <div role="alert" className="rounded-lg border border-default bg-surface p-5">
              <p className="text-body text-secondary">Your holdings could not be loaded.</p>
              <Button variant="outline" size="sm" className="mt-3" onClick={() => query.refetch()}>
                Retry
              </Button>
            </div>
          ) : null}

          {noHoldings ? (
            <div className="rounded-lg border border-default bg-surface">
              <EmptyState
                title="No holdings yet"
                description="Buy your first stock with virtual funds to start building a portfolio."
                action={
                  <Link to="/explore">
                    <Button variant="primary">Explore stocks</Button>
                  </Link>
                }
              />
            </div>
          ) : null}

          {!query.isPending && !query.isError && holdings.length > 0 ? (
            <>
              <HoldingsTable
                holdings={holdings}
                selectedKey={selectedSymbol ?? undefined}
                onSelect={selectHolding}
                sparklines={sparklines.data ?? {}}
              />
              {meta?.isStale || meta?.incompleteValuation ? (
                <p className="text-caption text-secondary">
                  Some prices are delayed or unavailable, so totals may be incomplete.
                </p>
              ) : null}
            </>
          ) : null}

          <div className="lg:hidden">
            <BalanceFooter />
          </div>
        </div>

        <aside className="hidden min-w-0 lg:sticky lg:top-[88px] lg:block lg:self-start">
          <div className="space-y-6">
            {selectedInstrument ? (
              <TradePanel key={selectedInstrument.id} instrument={selectedInstrument} />
            ) : (
              <Card>
                <EmptyState
                  title="Select a stock to get started"
                  description="Pick a holding to buy more shares or sell what you own."
                />
              </Card>
            )}
            {!selectedInstrument ? <BalanceFooter /> : null}
          </div>
        </aside>
      </div>

      <TradeSheet
        open={sheetOpen && Boolean(selectedInstrument)}
        onClose={() => setSheetOpen(false)}
        instrument={selectedInstrument}
        initialSide="BUY"
      />
    </div>
  );
}
