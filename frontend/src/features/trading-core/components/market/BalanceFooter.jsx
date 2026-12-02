import { Link } from 'react-router-dom';
import { useWallet } from '../../hooks/wallet/index.js';
import { Amount } from '../ui/Amount.jsx';
import { Card } from '../ui/Card.jsx';

/** Virtual balance summary + link to the wallet, shown under the trade panel. */
export function BalanceFooter() {
  const wallet = useWallet();
  const failed = wallet.isError || wallet.isRefetchError;

  return (
    <Card variant="tinted" className="text-body-s text-secondary">
      <p>
        Virtual balance: {failed ? '—' : <Amount value={wallet.data?.availableBalance} />} available
      </p>
      <Link to="/wallet" className="mt-1 inline-block font-medium text-link-alt hover:underline">
        View virtual funds
      </Link>
    </Card>
  );
}
