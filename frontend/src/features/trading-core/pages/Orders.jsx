import { useSearchParams } from 'react-router-dom';
import { UnderlineTabs } from '../components/ui/UnderlineTabs.jsx';
import { OpenOrdersSection } from '../features/orders/OpenOrdersSection.jsx';
import { OrderHistorySection } from '../features/orders/OrderHistorySection.jsx';
import { OrderDetailSheet } from '../features/orders/OrderDetailSheet.jsx';
import { useDocumentTitle } from '../hooks/useDocumentTitle.js';

const TABS = [
  { value: 'open', label: 'Open orders' },
  { value: 'history', label: 'Order history' },
];

/** Orders: open (polled) and history (URL-filtered), plus a detail sheet. */
export default function Orders() {
  useDocumentTitle('Orders');
  const [searchParams, setSearchParams] = useSearchParams();

  const tab = searchParams.get('tab') === 'history' ? 'history' : 'open';
  const detailId = searchParams.get('order');

  const filters = {
    status: searchParams.get('status') ?? undefined,
    side: searchParams.get('side') ?? 'all',
    from: searchParams.get('from') ?? undefined,
    to: searchParams.get('to') ?? undefined,
    page: Number(searchParams.get('page')) || 1,
  };

  function update(patch) {
    setSearchParams(
      (previous) => {
        const next = new URLSearchParams(previous);
        for (const [key, value] of Object.entries(patch)) {
          if (value === undefined || value === null || value === '' || value === 'all') {
            next.delete(key);
          } else if (key === 'page' && Number(value) === 1) {
            next.delete(key);
          } else {
            next.set(key, String(value));
          }
        }
        return next;
      },
      { replace: true },
    );
  }

  function selectTab(value) {
    update({
      tab: value === 'history' ? 'history' : undefined,
      status: undefined,
      side: undefined,
      from: undefined,
      to: undefined,
      page: undefined,
      order: undefined,
    });
  }

  return (
    <div className="space-y-6">
      <header className="space-y-1">
        <h1 className="text-h1 text-primary">Orders</h1>
        <p className="text-body text-secondary">
          Every virtual order, from the ones waiting to execute to your completed history.
        </p>
      </header>

      <UnderlineTabs
        items={TABS}
        value={tab}
        onChange={selectTab}
        ariaLabel="Order views"
        className="max-w-md"
      />

      {tab === 'open' ? (
        <OpenOrdersSection onOpenOrder={(order) => update({ order: order.id })} />
      ) : (
        <OrderHistorySection
          filters={filters}
          onChange={update}
          onOpenOrder={(order) => update({ order: order.id })}
        />
      )}

      <OrderDetailSheet
        orderId={detailId}
        open={Boolean(detailId)}
        onClose={() => update({ order: undefined })}
      />
    </div>
  );
}
