import { ChargeCalculator } from '../features/charges/ChargeCalculator.jsx';
import { CurrentChargesCard } from '../features/charges/CurrentChargesCard.jsx';
import { CHARGES_DISCLAIMER, CHARGES_INTRO } from '../features/charges/constants.js';
import { useDocumentTitle } from '../hooks/useDocumentTitle.js';

/** Brokerage & charges: the active schedule and a per-trade calculator. */
export default function Charges() {
  useDocumentTitle('Brokerage & charges');

  return (
    <div className="space-y-6">
      <header className="space-y-1">
        <h1 className="text-h1 text-primary">Brokerage &amp; charges</h1>
        <p className="max-w-3xl text-body text-secondary">{CHARGES_INTRO}</p>
      </header>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] xl:items-start">
        <CurrentChargesCard />
        <ChargeCalculator />
      </div>

      <p className="text-body-s text-muted">{CHARGES_DISCLAIMER}</p>
    </div>
  );
}
