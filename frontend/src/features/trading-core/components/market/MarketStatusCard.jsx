import { MARKET_DATA_NOTICE, MARKET_STATE_LABEL } from '../../config/market.js';
import { useMarketStatus } from '../../hooks/market/index.js';
import { formatAsOf } from '../../lib/format.js';
import { Badge } from '../ui/Badge.jsx';
import { Card } from '../ui/Card.jsx';
import { LabelValueList } from '../ui/LabelValueList.jsx';
import { Skeleton } from '../ui/Skeleton.jsx';

/** Replaces NEW's investments/tools rail with data the market module owns. */
export function MarketStatusCard() {
  const query = useMarketStatus();
  const status = query.data;

  if (query.isPending) {
    return (
      <Card>
        <Skeleton className="h-5 w-32" />
        <div className="mt-4 space-y-2">
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-full" />
        </div>
      </Card>
    );
  }

  if (query.isError) {
    return (
      <Card>
        <h2 className="text-h4 text-primary">Market status</h2>
        <p className="mt-2 text-body text-secondary">Market status is unavailable right now.</p>
      </Card>
    );
  }

  return (
    <Card>
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-h4 text-primary">Market status</h2>
        <Badge tone={status?.state === 'open' ? 'success' : 'neutral'}>
          {MARKET_STATE_LABEL[status?.state] ?? MARKET_STATE_LABEL.closed}
        </Badge>
      </div>

      <LabelValueList
        className="mt-3"
        items={[
          { label: 'Exchange', value: status?.exchange ?? null },
          { label: 'Timezone', value: status?.timezone ?? null },
          { label: 'As of', value: status?.asOf ? formatAsOf(status.asOf) : null },
        ]}
      />

      <p className="mt-3 text-caption text-muted">{MARKET_DATA_NOTICE}</p>
    </Card>
  );
}
