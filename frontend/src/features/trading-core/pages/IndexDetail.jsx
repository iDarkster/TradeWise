import { useParams } from 'react-router-dom';
import { InstrumentDetail } from '../features/instrument/InstrumentDetail.jsx';
import { useIndexBySymbol } from '../hooks/market/useIndexBySymbol.js';
import { useDocumentTitle } from '../hooks/useDocumentTitle.js';

/**
 * Index detail page. One API call resolves the index (symbol -> instrument +
 * quote + stats); there is no search step any more.
 */
export default function IndexDetail() {
  const { symbol } = useParams();
  const query = useIndexBySymbol(symbol);
  const instrument = query.data;

  const status = query.isPending
    ? 'loading'
    : query.isError
      ? query.error?.status === 404
        ? 'notfound'
        : 'error'
      : 'ready';

  useDocumentTitle(instrument?.name ?? instrument?.symbol ?? symbol);

  return (
    <InstrumentDetail
      instrument={instrument}
      status={status}
      error={query.error}
      onRetry={() => query.refetch()}
      isIndex
    />
  );
}
