import { Link } from 'react-router-dom';
import { useModules } from '../../hooks/useModules.js';
import { useWallet } from '../../hooks/wallet/index.js';
import { usePendingOrdersCount } from '../../hooks/trading/index.js';
import { Amount } from '../ui/Amount.jsx';
import {
  ChevronRightIcon,
  PercentIcon,
  ReceiptIcon,
  StarIcon,
  WalletIcon,
} from '../ui/icons.jsx';

const ITEMS = [
  { to: '/wallet', label: 'Virtual funds', Icon: WalletIcon, module: 'wallet', showBalance: true },
  { to: '/watchlist', label: 'Watchlist', Icon: StarIcon, module: 'watchlist' },
  { to: '/orders', label: 'Orders', Icon: ReceiptIcon, module: 'trading', showPending: true },
  { to: '/charges', label: 'Brokerage & charges', Icon: PercentIcon, module: 'charges' },
];

/** Right-rail shortcut rows for enabled in-scope trading-core modules. */
export function ProductsToolsList() {
  const { hasModule } = useModules();
  const walletEnabled = hasModule('wallet');
  const tradingEnabled = hasModule('trading');

  const wallet = useWallet({ enabled: walletEnabled });
  const failed = wallet.isError || wallet.isRefetchError;
  const pending = usePendingOrdersCount({ enabled: tradingEnabled });
  const pendingFailed = pending.isError || pending.isRefetchError;

  const visibleItems = ITEMS.filter((item) => hasModule(item.module));
  if (visibleItems.length === 0) return null;

  return (
    <nav aria-label="Products and tools" className="rounded-lg border border-default bg-surface">
      <ul className="divide-y divide-divider">
        {visibleItems.map(({ to, label, Icon, showBalance, showPending }) => (
          <li key={to}>
            <Link
              to={to}
              className="flex min-h-[56px] items-center gap-3 px-5 py-3 transition-colors hover:bg-hover"
            >
              <span className="flex h-7 w-7 items-center justify-center rounded-xs bg-surface-2 text-secondary">
                <Icon className="h-4 w-4" />
              </span>
              <span className="flex-1 text-body-l font-semibold text-primary">{label}</span>
              {showBalance && !failed && wallet.data ? (
                <span className="rounded-pill bg-surface-2 px-2 py-0.5 text-caption font-medium tabular-nums text-secondary">
                  <Amount value={wallet.data.availableBalance} />
                </span>
              ) : null}
              {showPending && !pendingFailed && typeof pending.data === 'number' ? (
                <span className="rounded-pill bg-success-bg px-2 py-0.5 text-caption font-medium tabular-nums text-success-text">
                  {pending.data} open
                </span>
              ) : null}
              <ChevronRightIcon className="h-4 w-4 text-muted" />
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
