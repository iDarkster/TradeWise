import { useParams } from 'react-router-dom';
import { InstrumentDetail } from '../features/instrument/InstrumentDetail.jsx';
import { useInstrumentBySymbol } from '../hooks/market/index.js';
import { useDocumentTitle } from '../hooks/useDocumentTitle.js';

/** Full stock detail page: header, chart, key stats, profile, trade slot. */
export default function Instrument() {
  const { exchange, symbol } = useParams();
  const query = useInstrumentBySymbol(exchange, symbol);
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
    />
  );
}
