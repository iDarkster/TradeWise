import { Amount } from '../../components/ui/Amount.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { Card } from '../../components/ui/Card.jsx';
import { IconButton } from '../../components/ui/IconButton.jsx';
import { Popover } from '../../components/ui/Popover.jsx';
import { Skeleton } from '../../components/ui/Skeleton.jsx';
import { ValueVisibilityToggle } from '../../components/ui/ValueVisibilityToggle.jsx';
import { InfoIcon } from '../../components/ui/icons.jsx';
import { useWallet } from '../../hooks/wallet/index.js';

function Metric({ label, value, info }) {
  return (
    <div className="min-w-0">
      <dt className="flex items-center gap-1 text-body-s text-secondary">
        {label}
        {info}
      </dt>
      <dd className="mt-1 truncate text-body-l font-semibold tabular-nums text-primary">
        <Amount value={value} />
      </dd>
    </div>
  );
}

/** Total balance, the three-metric breakdown and the "virtual money" note. */
export function WalletSummaryCard() {
  const wallet = useWallet();
  const failed = wallet.isError || wallet.isRefetchError;
  const data = wallet.data;

  return (
    <Card variant="tinted" className="rounded-lg p-6">
      <div className="flex items-start justify-between gap-4">
        <p className="text-body text-secondary">Total balance</p>
        <ValueVisibilityToggle />
      </div>

      {wallet.isPending ? (
        <div role="status" className="mt-2 space-y-4">
          <span className="sr-only">Loading your virtual funds…</span>
          <Skeleton className="h-9 w-48" />
          <div className="grid gap-4 sm:grid-cols-3">
            {[0, 1, 2].map((index) => (
              <Skeleton key={index} className="h-10 w-full" />
            ))}
          </div>
        </div>
      ) : null}

      {!wallet.isPending && failed ? (
        <div role="alert" className="mt-3">
          <p className="text-body text-secondary">Your virtual funds could not be loaded.</p>
          <Button variant="outline" size="sm" className="mt-3" onClick={() => wallet.refetch()}>
            Retry
          </Button>
        </div>
      ) : null}

      {!wallet.isPending && !failed && data ? (
        <>
          <p className="mt-2 text-[28px] font-semibold leading-9 tabular-nums text-primary">
            <Amount value={data.totalBalance} />
          </p>

          <dl className="mt-6 grid gap-4 border-t border-divider pt-5 sm:grid-cols-3">
            <Metric label="Available" value={data.availableBalance} />
            <Metric
              label="Reserved"
              value={data.reservedBalance}
              info={
                <Popover
                  label="About reserved funds"
                  trigger={
                    <IconButton label="About reserved funds" size="sm" className="h-6 w-6">
                      <InfoIcon className="h-3.5 w-3.5" />
                    </IconButton>
                  }
                >
                  <p className="max-w-[220px] text-body-s text-secondary">
                    Funds held for your pending buy orders. They return to Available if an order is
                    cancelled.
                  </p>
                </Popover>
              }
            />
            <Metric label="Total" value={data.totalBalance} />
          </dl>

          <p className="mt-5 text-body-s text-muted">
            This is virtual money for practice. No real money is involved.
          </p>
        </>
      ) : null}
    </Card>
  );
}
