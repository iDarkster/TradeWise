import { cn } from '../../lib/cn.js';
import { orderStatusLabel, orderStatusTone } from '../../lib/trading.js';
import { Badge } from './Badge.jsx';

/** BUY / SELL pill: success tint for buys, danger tint for sells. */
export function SideBadge({ side, className }) {
  const isBuy = side === 'BUY';
  return (
    <span
      className={cn(
        'inline-flex h-6 items-center rounded-pill px-2.5 text-caption font-semibold',
        isBuy ? 'bg-success-bg text-success-text' : 'bg-danger-bg text-danger-text',
        className,
      )}
    >
      {isBuy ? 'Buy' : 'Sell'}
    </span>
  );
}

/** OPEN = success tint, CLOSED = neutral. */
export function PositionStatusBadge({ status, className }) {
  const open = status === 'OPEN';
  return (
    <Badge tone={open ? 'success' : 'neutral'} className={className}>
      {open ? 'Open' : 'Closed'}
    </Badge>
  );
}

export function StatusBadge({ status, className }) {
  return (
    <Badge tone={orderStatusTone(status)} className={className}>
      {orderStatusLabel(status)}
    </Badge>
  );
}
