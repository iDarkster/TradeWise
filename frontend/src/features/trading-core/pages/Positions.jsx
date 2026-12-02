import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { UnderlineTabs } from '../components/ui/UnderlineTabs.jsx';
import { useDocumentTitle } from '../hooks/useDocumentTitle.js';
import { PositionsSummaryStrip } from '../features/positions/PositionsSummaryStrip.jsx';
import { OpenPositionsSection } from '../features/positions/OpenPositionsSection.jsx';
import { ClosedPositionsSection } from '../features/positions/ClosedPositionsSection.jsx';
import { TradeHistorySection } from '../features/positions/TradeHistorySection.jsx';
import { PositionDetailSheet } from '../features/positions/PositionDetailSheet.jsx';
import { OrderDetailSheet } from '../features/orders/OrderDetailSheet.jsx';

const TABS = [
  { value: 'open', label: 'Open' },
  { value: 'closed', label: 'Closed' },
  { value: 'history', label: 'Trade history' },
];

const VALID_TABS = new Set(TABS.map((tab) => tab.value));

/** Positions: lifecycle overview plus Open / Closed / Trade history views. */
export default function Positions() {
  useDocumentTitle('Positions');
  const [searchParams, setSearchParams] = useSearchParams();
  const [selectedInstrument, setSelectedInstrument] = useState(null);

  const requestedTab = searchParams.get('tab');
  const tab = VALID_TABS.has(requestedTab) ? requestedTab : 'open';
  const positionId = searchParams.get('position');
  const orderId = searchParams.get('order');

  function update(patch) {
    setSearchParams(
      (previous) => {
        const next = new URLSearchParams(previous);
        for (const [key, value] of Object.entries(patch)) {
          if (value === undefined || value === null || value === '' || value === 'all') {
            next.delete(key);
          } else if (
            (key === 'page' && Number(value) === 1) ||
            (key === 'tab' && value === 'open')
          ) {
            next.delete(key);
          } else {
            next.set(key, String(value));
          }
        }
        return next;
      },
      { replace: true },
    );
  }

  function selectTab(value) {
    update({
      tab: value,
      position: undefined,
      order: undefined,
      page: undefined,
      sort: undefined,
      side: undefined,
    });
  }

  function selectInstrument(item) {
    setSelectedInstrument(item);
    update({ instrumentId: item.instrumentId, page: 1 });
  }

  const closedFilters = {
    from: searchParams.get('from') ?? undefined,
    to: searchParams.get('to') ?? undefined,
    instrumentId: searchParams.get('instrumentId') ?? undefined,
    sort: searchParams.get('sort') ?? undefined,
    page: Number(searchParams.get('page')) || 1,
  };

  const historyFilters = {
    side: searchParams.get('side') ?? 'all',
    from: searchParams.get('from') ?? undefined,
    to: searchParams.get('to') ?? undefined,
    instrumentId: searchParams.get('instrumentId') ?? undefined,
    page: Number(searchParams.get('page')) || 1,
  };

  return (
    <div className="space-y-6">
      <header className="space-y-1">
        <h1 className="text-h1 text-primary">Positions</h1>
        <p className="text-body text-secondary">
          Every buy-to-sell round trip, from the positions you still hold to your closed trades.
        </p>
      </header>

      <PositionsSummaryStrip />

      <UnderlineTabs
        items={TABS}
        value={tab}
        onChange={selectTab}
        ariaLabel="Position views"
        className="max-w-md"
      />

      {tab === 'open' ? (
        <OpenPositionsSection onOpenPosition={(position) => update({ position: position.id })} />
      ) : null}

      {tab === 'closed' ? (
        <ClosedPositionsSection
          filters={closedFilters}
          onChange={update}
          onOpenPosition={(position) => update({ position: position.id })}
          selectedInstrument={selectedInstrument}
          onInstrumentSelect={selectInstrument}
        />
      ) : null}

      {tab === 'history' ? (
        <TradeHistorySection
          filters={historyFilters}
          onChange={update}
          onOpenOrder={(trade) => update({ order: trade.orderId })}
          selectedInstrument={selectedInstrument}
          onInstrumentSelect={selectInstrument}
        />
      ) : null}

      <PositionDetailSheet
        positionId={positionId}
        open={Boolean(positionId)}
        onClose={() => update({ position: undefined })}
        onViewOrder={(id) => update({ position: undefined, order: id })}
      />

      <OrderDetailSheet
        orderId={orderId}
        open={Boolean(orderId)}
        onClose={() => update({ order: undefined })}
      />
    </div>
  );
}
