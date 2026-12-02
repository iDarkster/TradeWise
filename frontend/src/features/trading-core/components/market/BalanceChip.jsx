import { Link } from 'react-router-dom';
import { useModules } from '../../hooks/useModules.js';
import { useWallet } from '../../hooks/wallet/index.js';
import { Amount } from '../ui/Amount.jsx';
import { Skeleton } from '../ui/Skeleton.jsx';
import { WalletIcon } from '../ui/icons.jsx';

/**
 * Compact virtual balance pill shown in the MarketLayout sub-nav bar.
 * Hidden when the `wallet` module is disabled; masked automatically when
 * ValueVisibilityContext is hidden; links directly to `/wallet`.
 */
export function BalanceChip() {
  const { hasModule } = useModules();
  const enabled = hasModule('wallet');
  const wallet = useWallet({ enabled });

  if (!enabled) return null;

  const failed = wallet.isError || wallet.isRefetchError;

  return (
    <Link
      to="/wallet"
      aria-label="Virtual funds"
      className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border border-default bg-surface-2 px-3 text-body-s font-medium text-primary transition-colors hover:border-secondary hover:bg-hover focus-visible:outline-offset-4"
    >
      <WalletIcon className="h-3.5 w-3.5 shrink-0 text-muted" />
      <span className="hidden text-secondary sm:inline">Virtual</span>
      {wallet.isPending ? (
        <Skeleton className="h-3.5 w-16" />
      ) : failed ? (
        <span className="tabular-nums text-primary">—</span>
      ) : (
        <Amount
          value={wallet.data?.availableBalance}
          tone="neutral"
          className="font-semibold tabular-nums text-primary"
        />
      )}
    </Link>
  );
}
