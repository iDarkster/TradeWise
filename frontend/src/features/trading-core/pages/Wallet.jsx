import { TransactionsSection } from '../features/wallet/TransactionsSection.jsx';
import { WalletSummaryCard } from '../features/wallet/WalletSummaryCard.jsx';
import { useDocumentTitle } from '../hooks/useDocumentTitle.js';

/** Virtual funds: total balance, the available/reserved split and the ledger. */
export default function Wallet() {
  useDocumentTitle('Virtual funds');

  return (
    <div className="space-y-8">
      <header className="space-y-1">
        <h1 className="text-h1 text-primary">Virtual funds</h1>
        <p className="text-body text-secondary">
          Practice money for placing virtual trades. It never touches real money.
        </p>
      </header>

      <WalletSummaryCard />
      <TransactionsSection />
    </div>
  );
}
