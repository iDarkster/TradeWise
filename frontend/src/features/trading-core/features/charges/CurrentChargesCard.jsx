import { Badge } from '../../components/ui/Badge.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { Card } from '../../components/ui/Card.jsx';
import { Skeleton } from '../../components/ui/Skeleton.jsx';
import { useChargeSchedule } from '../../hooks/charges/index.js';
import { APPLIES_ON } from './constants.js';
import { describeRule } from './describeRule.js';

function ScheduleSkeleton() {
  return (
    <div role="status" className="space-y-3">
      <span className="sr-only">Loading charges…</span>
      {[0, 1, 2, 3, 4, 5, 6].map((row) => (
        <div key={row} className="flex items-center gap-4">
          <Skeleton className="h-4 flex-1" />
          <Skeleton className="h-4 w-12" />
          <Skeleton className="h-4 flex-1" />
        </div>
      ))}
    </div>
  );
}

/** The active schedule as a table (md+) and two-line rows (mobile). */
export function CurrentChargesCard() {
  const query = useChargeSchedule();
  const rules = query.data?.rules ?? [];
  const failed = query.isError || query.isRefetchError;

  return (
    <Card className="p-5 sm:p-6">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-h3 text-primary">Current charges</h2>
          <p className="mt-1 text-body-s text-secondary">
            The schedule applied to every simulated equity delivery trade.
          </p>
        </div>
        {query.data ? (
          <Badge tone="neutral" aria-label={`Schedule version ${query.data.version}`}>
            v{query.data.version}
          </Badge>
        ) : null}
      </div>

      <div className="mt-5">
        {query.isPending ? <ScheduleSkeleton /> : null}

        {!query.isPending && failed ? (
          <div role="alert">
            <p className="text-body text-secondary">Charges could not be loaded.</p>
            <Button variant="outline" size="sm" className="mt-3" onClick={() => query.refetch()}>
              Retry
            </Button>
          </div>
        ) : null}

        {!query.isPending && !failed && rules.length === 0 ? (
          <p className="text-body text-secondary">No charge schedule is available right now.</p>
        ) : null}

        {!query.isPending && !failed && rules.length > 0 ? (
          <>
            <table className="hidden w-full border-collapse text-left md:table">
              <caption className="sr-only">Current charge schedule</caption>
              <thead>
                <tr className="border-b border-divider-dashed">
                  <th scope="col" className="pb-2 pr-4 text-overline uppercase text-muted">
                    Charge
                  </th>
                  <th scope="col" className="pb-2 pr-4 text-overline uppercase text-muted">
                    Applies on
                  </th>
                  <th scope="col" className="pb-2 text-overline uppercase text-muted">
                    How it&apos;s calculated
                  </th>
                </tr>
              </thead>
              <tbody>
                {rules.map((rule) => (
                  <tr
                    key={`${rule.code}:${rule.side}`}
                    className="border-b border-divider align-top last:border-0"
                  >
                    <th scope="row" className="py-3 pr-4 text-body font-medium text-primary">
                      {rule.label}
                    </th>
                    <td className="py-3 pr-4 text-body text-secondary">
                      {APPLIES_ON[rule.side] ?? rule.side}
                    </td>
                    <td className="py-3 text-body text-secondary">{describeRule(rule, rules)}</td>
                  </tr>
                ))}
              </tbody>
            </table>

            <ul className="divide-y divide-divider md:hidden">
              {rules.map((rule) => (
                <li key={`${rule.code}:${rule.side}`} className="py-3">
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-body font-medium text-primary">{rule.label}</span>
                    <Badge tone="neutral">{APPLIES_ON[rule.side] ?? rule.side}</Badge>
                  </div>
                  <p className="mt-1 text-body-s text-secondary">{describeRule(rule, rules)}</p>
                </li>
              ))}
            </ul>
          </>
        ) : null}
      </div>
    </Card>
  );
}
