import { Button } from '../../components/ui/Button.jsx';
import { Input } from '../../components/ui/Input.jsx';
import { dateRangeError, fiveYearsAgo, isoDate } from '../../lib/dateRange.js';
import { InstrumentCombobox } from '../charges/InstrumentCombobox.jsx';

/**
 * Instrument + closed-date filters shared by the Closed and Trade history tabs.
 * The date inputs are wrapped so their `w-40` is not overridden by Input's `w-full`.
 */
export function PositionFilterBar({
  from,
  to,
  instrumentId,
  selectedInstrument,
  onChange,
  onInstrumentSelect,
  onClearInstrument,
  children,
}) {
  const rangeError = dateRangeError(from, to);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-[220px] flex-1">
          <InstrumentCombobox
            selected={selectedInstrument}
            onSelect={onInstrumentSelect}
            symbol={selectedInstrument?.symbol}
            exchange={selectedInstrument?.exchange}
          />
          {instrumentId ? (
            <button
              type="button"
              onClick={onClearInstrument}
              className="mt-1 text-caption font-medium text-link-alt hover:underline"
            >
              Clear stock filter
            </button>
          ) : null}
        </div>

        <div className="w-40">
          <Input
            label="From"
            type="date"
            value={from ?? ''}
            min={fiveYearsAgo()}
            max={isoDate(new Date())}
            onChange={(event) => onChange({ from: event.target.value || undefined, page: 1 })}
          />
        </div>
        <div className="w-40">
          <Input
            label="To"
            type="date"
            value={to ?? ''}
            min={fiveYearsAgo()}
            max={isoDate(new Date())}
            onChange={(event) => onChange({ to: event.target.value || undefined, page: 1 })}
          />
        </div>

        {children}
      </div>

      {rangeError ? (
        <p role="alert" className="text-body-s text-danger-text">
          {rangeError}
        </p>
      ) : null}
    </div>
  );
}

export function ClearFiltersButton({ onClick }) {
  return (
    <Button variant="outline" size="sm" onClick={onClick}>
      Clear filters
    </Button>
  );
}
