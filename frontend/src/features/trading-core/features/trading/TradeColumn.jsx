import { useRef, useState } from 'react';
import { Button } from '../../components/ui/Button.jsx';
import { Sheet } from '../../components/ui/Sheet.jsx';
import { useHoldingForInstrument } from '../../hooks/trading/index.js';
import { useMediaQuery } from '../../hooks/useMediaQuery.js';
import { TradePanel } from './TradePanel.jsx';
import { InstrumentOpenOrders, YourPositionCard } from './InstrumentCards.jsx';

/** A trade panel inside a right drawer (tablet) / bottom sheet (mobile). */
export function TradeSheet({ open, onClose, instrument, initialSide = 'BUY' }) {
  return (
    <Sheet open={open} onClose={onClose} title="Trade" label="Trade panel">
      <TradePanel
        instrument={instrument}
        initialSide={initialSide}
        variant="sheet"
        onClose={onClose}
      />
    </Sheet>
  );
}

/**
 * The whole right-hand trading column for a stock detail page:
 * inline panel >=1024, `Trade` drawer at tablet, sticky Buy/Sell bar on mobile,
 * plus the user's position and that instrument's pending orders.
 */
export function TradeColumn({ instrument }) {
  const isDesktop = useMediaQuery('(min-width: 1024px)');
  const holdingQuery = useHoldingForInstrument(instrument?.id);
  const holding = holdingQuery.data?.holding ?? null;

  const [panelSide, setPanelSide] = useState('BUY');
  const [panelNonce, setPanelNonce] = useState(0);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [sheetSide, setSheetSide] = useState('BUY');
  const lastTrigger = useRef(null);

  function openSheet(side, event) {
    lastTrigger.current = event?.currentTarget ?? null;
    setSheetSide(side);
    setSheetOpen(true);
  }

  function closeSheet() {
    setSheetOpen(false);
    requestAnimationFrame(() => lastTrigger.current?.focus?.());
  }

  function startSell() {
    if (isDesktop) {
      setPanelSide('SELL');
      setPanelNonce((value) => value + 1);
      return;
    }
    setSheetSide('SELL');
    setSheetOpen(true);
  }

  if (!instrument) return null;

  return (
    <>
      <div className="hidden lg:block">
        <TradePanel
          key={`${instrument.id}-${panelNonce}`}
          instrument={instrument}
          initialSide={panelSide}
        />
      </div>

      <div className="hidden space-y-6 lg:block">
        <YourPositionCard holding={holding} onSell={holding ? startSell : undefined} />
        <InstrumentOpenOrders instrumentId={instrument.id} />
      </div>

      <div className="hidden md:block lg:hidden">
        <Button variant="primary" className="w-full" onClick={(event) => openSheet('BUY', event)}>
          Trade
        </Button>
      </div>

      <div aria-hidden="true" className="h-16 md:hidden" />

      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-divider bg-surface px-4 pb-[calc(0.625rem+env(safe-area-inset-bottom))] pt-2.5 md:hidden">
        <div className="flex gap-3">
          <Button
            variant="primary"
            size="touch"
            className="flex-1"
            onClick={(event) => openSheet('BUY', event)}
          >
            Buy
          </Button>
          <Button
            variant="danger"
            size="touch"
            className="flex-1"
            onClick={(event) => openSheet('SELL', event)}
          >
            Sell
          </Button>
        </div>
      </div>

      <TradeSheet
        open={sheetOpen}
        onClose={closeSheet}
        instrument={instrument}
        initialSide={sheetSide}
      />
    </>
  );
}
