import { Card } from '../../components/ui/Card.jsx';
import { LabelValueList } from '../../components/ui/LabelValueList.jsx';
import { formatPrice, formatVolume } from '../../lib/format.js';

function statsItems({ quote, stats, instrument, isIndex }) {
  const items = [
    { label: 'Open', value: formatPrice(quote?.open) },
    { label: 'High', value: formatPrice(quote?.high) },
    { label: 'Low', value: formatPrice(quote?.low) },
    { label: 'Prev close', value: formatPrice(quote?.previousClose) },
    { label: '52W high', value: formatPrice(stats?.fiftyTwoWeekHigh, { showCurrency: false }) },
    { label: '52W low', value: formatPrice(stats?.fiftyTwoWeekLow, { showCurrency: false }) },
  ];

  if (!isIndex) {
    items.splice(5, 0, { label: 'Volume', value: formatVolume(quote?.volume) });
    items.push({ label: 'Sector', value: instrument?.sector ?? null });
    items.push({ label: 'Industry', value: instrument?.industry ?? null });
  }

  return items;
}

/** Key stats card. Index pages show the price block only. */
export function KeyStatsCard({ instrument, quote, stats, isIndex = false }) {
  return (
    <Card>
      <h2 className="text-h4 text-primary">Key stats</h2>
      <LabelValueList className="mt-3" items={statsItems({ quote, stats, instrument, isIndex })} />
      {stats?.fiftyTwoWeekTo ? (
        <p className="mt-3 text-caption text-muted">52 weeks to {stats.fiftyTwoWeekTo}</p>
      ) : null}
    </Card>
  );
}
