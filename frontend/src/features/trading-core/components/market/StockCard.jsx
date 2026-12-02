import { Link } from 'react-router-dom';
import { cn } from '../../lib/cn.js';
import { formatPrice } from '../../lib/format.js';
import { instrumentPath } from '../../lib/instrumentPath.js';
import { InstrumentLogo } from '../ui/InstrumentLogo.jsx';
import { PriceDelta } from '../ui/PriceDelta.jsx';

/**
 * ~160x155 quote card. The whole card is the link; name truncates to one line
 * and the price sits on the baseline grid at the bottom.
 */
export function StockCard({ item, className }) {
  if (!item) return null;

  return (
    <Link
      to={instrumentPath(item)}
      className={cn(
        'flex min-h-[155px] flex-col rounded-lg border border-default bg-surface p-4 transition-colors hover:bg-surface-2 focus-visible:bg-surface-2',
        className,
      )}
    >
      <InstrumentLogo symbol={item.symbol} logoUrl={item.logoUrl} size={32} />
      <p className="mt-3 shrink-0 truncate text-body text-primary" title={item.name}>
        {item.name ?? item.symbol}
      </p>
      <div className="mt-auto pt-2">
        <p className="text-body-l font-semibold leading-6 tabular-nums text-primary">
          {formatPrice(item.price, { currency: item.currency, showCurrency: false })}
        </p>
        <PriceDelta value={item.change} changePercent={item.changePercent} />
      </div>
    </Link>
  );
}
