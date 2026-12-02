import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useLocation } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { envelope, errorEnvelope, renderWithProviders } from '../test/utils.jsx';
import Charges from './Charges.jsx';

const SCHEDULE = {
  id: 'schedule-1',
  segment: 'EQUITY_DELIVERY',
  version: 1,
  name: 'Default equity delivery',
  notes: null,
  status: 'active',
  effectiveFrom: '2026-11-20T00:00:00.000Z',
  effectiveTo: null,
  rules: [
    {
      id: 'r1',
      code: 'BROKERAGE',
      label: 'Brokerage',
      side: 'BOTH',
      calcType: 'PERCENT',
      rate: '0.10000000',
      flatAmount: null,
      minAmount: '5.0000',
      maxAmount: '20.0000',
      rounding: 'PAISE',
      isGstBase: true,
      displayOrder: 1,
    },
    {
      id: 'r2',
      code: 'STT',
      label: 'Securities Transaction Tax (STT)',
      side: 'BOTH',
      calcType: 'PERCENT',
      rate: '0.10000000',
      flatAmount: null,
      minAmount: null,
      maxAmount: null,
      rounding: 'RUPEE',
      isGstBase: false,
      displayOrder: 2,
    },
    {
      id: 'r3',
      code: 'STAMP_DUTY',
      label: 'Stamp duty',
      side: 'BUY',
      calcType: 'PERCENT',
      rate: '0.01500000',
      flatAmount: null,
      minAmount: null,
      maxAmount: null,
      rounding: 'PAISE',
      isGstBase: false,
      displayOrder: 3,
    },
    {
      id: 'r4',
      code: 'DP_CHARGES',
      label: 'Depository (DP) charges',
      side: 'SELL',
      calcType: 'FLAT',
      rate: null,
      flatAmount: '13.5000',
      minAmount: null,
      maxAmount: null,
      rounding: 'PAISE',
      isGstBase: true,
      displayOrder: 4,
    },
    {
      id: 'r5',
      code: 'GST',
      label: 'GST',
      side: 'BOTH',
      calcType: 'GST',
      rate: '18.00000000',
      flatAmount: null,
      minAmount: null,
      maxAmount: null,
      rounding: 'PAISE',
      isGstBase: false,
      displayOrder: 5,
    },
  ],
};

const NAMES = {
  RELIANCE: 'Reliance Industries Limited',
  RELINFRA: 'Reliance Infrastructure Limited',
};

function instrumentFor(symbol, exchange = 'NSE') {
  return {
    instrumentId: `inst-${symbol}`,
    symbol,
    exchange,
    name: NAMES[symbol] ?? symbol,
    instrumentType: 'equity',
    currency: 'INR',
  };
}

function estimateFor(body) {
  const buy = body.side === 'BUY';
  const price = body.price ?? '2500.0000';
  return {
    instrument: {
      id: body.instrumentId,
      symbol: 'RELIANCE',
      exchange: 'NSE',
      name: NAMES.RELIANCE,
    },
    side: body.side,
    quantity: Number(body.quantity),
    price,
    priceSource: body.price ? 'provided' : 'market',
    ...(body.price ? {} : { priceAsOf: '2026-11-21T09:30:00.000Z', isStale: true }),
    turnover: '100000.0000',
    charges: [
      {
        code: 'BROKERAGE',
        label: 'Brokerage',
        side: 'BOTH',
        calcType: 'PERCENT',
        rate: '0.10000000',
        amount: '20.0000',
      },
      ...(buy
        ? [
            {
              code: 'STAMP_DUTY',
              label: 'Stamp duty',
              side: 'BUY',
              calcType: 'PERCENT',
              rate: '0.01500000',
              amount: '15.0000',
            },
          ]
        : [
            {
              code: 'DP_CHARGES',
              label: 'Depository (DP) charges',
              side: 'SELL',
              calcType: 'FLAT',
              rate: null,
              amount: '13.5000',
            },
          ]),
      {
        code: 'GST',
        label: 'GST',
        side: 'BOTH',
        calcType: 'GST',
        rate: '18.00000000',
        amount: buy ? '4.1500' : '6.5800',
      },
    ],
    gstBase: '23.0700',
    totalCharges: buy ? '142.2200' : '143.1500',
    ...(buy ? { netPayable: '100142.2200' } : { netProceeds: '99856.8500' }),
    schedule: { id: 'schedule-1', version: 1, name: 'Default equity delivery' },
    warnings: [],
    disclaimer: 'Charges are simulated for educational purposes and may differ from real brokers.',
  };
}

function installFetch({ failSchedule = false, failEstimate = false } = {}) {
  const state = { failSchedule, failEstimate };
  const calls = [];

  const mock = vi.fn((url, options = {}) => {
    const target = String(url);
    const body = options.body ? JSON.parse(options.body) : undefined;
    calls.push({ url: target, body });

    if (target.includes('/api/charges/estimate')) {
      if (state.failEstimate) return Promise.resolve(errorEnvelope('Estimate down'));
      return Promise.resolve(envelope(estimateFor(body)));
    }
    if (target.includes('/api/charges/schedule')) {
      if (state.failSchedule) return Promise.resolve(errorEnvelope('Schedule down'));
      return Promise.resolve(envelope(SCHEDULE));
    }
    if (target.includes('/api/market/search')) {
      return Promise.resolve(envelope([instrumentFor('RELIANCE'), instrumentFor('RELINFRA')]));
    }
    if (target.includes('/api/market/instruments/by-symbol/')) {
      const [exchange, symbol] = target.split('/by-symbol/')[1].split('/');
      return Promise.resolve(envelope(instrumentFor(decodeURIComponent(symbol), exchange)));
    }
    return Promise.resolve(envelope(null));
  });

  vi.stubGlobal('fetch', mock);

  return {
    calls,
    state,
    estimates: () => calls.filter((call) => call.url.includes('/api/charges/estimate')),
  };
}

function LocationProbe() {
  const location = useLocation();
  return <p data-testid="location">{location.search}</p>;
}

function renderPage(route = '/charges') {
  return renderWithProviders(
    <>
      <Charges />
      <LocationProbe />
    </>,
    { route },
  );
}

afterEach(() => {
  vi.useRealTimers();
  window.localStorage.clear();
});

describe('Charges page — current charges', () => {
  it('renders the schedule with descriptions derived from the rules', async () => {
    installFetch();
    renderPage();

    expect(screen.getByRole('heading', { name: 'Brokerage & charges' })).toBeInTheDocument();
    expect((await screen.findAllByText('Brokerage')).length).toBeGreaterThan(0);

    expect(screen.getAllByText('0.1% of order value, min ₹5, max ₹20').length).toBeGreaterThan(0);
    expect(screen.getAllByText('₹13.50 flat per order').length).toBeGreaterThan(0);
    expect(screen.getAllByText('18% of brokerage + DP charges').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Buy').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Sell').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Both').length).toBeGreaterThan(0);
    expect(screen.getByText('v1')).toBeInTheDocument();
  });

  it('shows an error with retry when the schedule cannot load', async () => {
    const { state } = installFetch({ failSchedule: true });
    renderPage();

    expect(
      await screen.findByText('Charges could not be loaded.', {}, { timeout: 3000 }),
    ).toBeInTheDocument();

    state.failSchedule = false;
    await userEvent.click(screen.getByRole('button', { name: 'Retry' }));

    expect((await screen.findAllByText('Brokerage')).length).toBeGreaterThan(0);
  });
});

describe('Charges page — calculator', () => {
  it('prompts for a stock and prefills from the URL', async () => {
    const { estimates } = installFetch();
    renderPage('/charges?symbol=RELIANCE&exchange=NSE&side=BUY&qty=100&price=1000.0000');

    expect(await screen.findByText('Net payable')).toBeInTheDocument();
    expect(screen.getByText('₹1,00,142.22')).toBeInTheDocument();
    expect(screen.getByLabelText('Quantity')).toHaveValue('100');
    expect(screen.getByLabelText('Price (₹)')).toHaveValue('1000.0000');
    expect(screen.getByTestId('location').textContent).toContain('symbol=RELIANCE');

    expect(estimates()[0].body).toEqual({
      instrumentId: 'inst-RELIANCE',
      side: 'BUY',
      quantity: 100,
      price: '1000.0000',
    });

    await userEvent.click(screen.getByRole('tab', { name: 'Sell' }));

    await waitFor(() => expect(estimates().some((call) => call.body.side === 'SELL')).toBe(true));
    expect(await screen.findByText('Net proceeds')).toBeInTheDocument();
    expect(screen.getByTestId('location').textContent).toContain('side=SELL');
  });

  it('shows the empty state until a stock is chosen', async () => {
    installFetch();
    renderPage();

    expect(await screen.findByText('Choose a stock to see the charges')).toBeInTheDocument();
    expect(screen.queryByText('Net payable')).not.toBeInTheDocument();
  });

  it('rejects a decimal quantity and sends no estimate for it', async () => {
    const { estimates } = installFetch();
    renderPage('/charges?symbol=RELIANCE&exchange=NSE&side=BUY&qty=10&price=1000');

    expect(await screen.findByText('Net payable')).toBeInTheDocument();
    const before = estimates().length;

    fireEvent.change(screen.getByLabelText('Quantity'), { target: { value: '1.5' } });

    expect(screen.getByText('Quantity must be a whole number')).toBeInTheDocument();
    expect(screen.getByLabelText('Quantity')).toHaveAttribute(
      'aria-describedby',
      expect.stringContaining('-error'),
    );

    await new Promise((resolve) => setTimeout(resolve, 500));
    expect(estimates().length).toBe(before);
    expect(screen.queryByText('Net payable')).not.toBeInTheDocument();
  });

  it('rejects a price with more than 4 decimals', async () => {
    installFetch();
    renderPage('/charges?symbol=RELIANCE&exchange=NSE&side=BUY&qty=10&price=1000');

    await screen.findByText('Net payable');

    fireEvent.change(screen.getByLabelText('Price (₹)'), {
      target: { value: '100.12345' },
    });

    expect(
      screen.getByText('Price must be a decimal with at most 4 decimal places'),
    ).toBeInTheDocument();
  });

  it('debounces the estimate request by 400ms', async () => {
    const { estimates } = installFetch();
    renderPage('/charges?symbol=RELIANCE&exchange=NSE&side=BUY&qty=10&price=1000');

    await screen.findByText('Net payable');
    const before = estimates().length;

    vi.useFakeTimers();
    fireEvent.change(screen.getByLabelText('Quantity'), { target: { value: '20' } });

    expect(estimates().length).toBe(before);

    await act(async () => {
      vi.advanceTimersByTime(399);
    });
    expect(estimates().length).toBe(before);

    await act(async () => {
      vi.advanceTimersByTime(1);
    });
    await act(async () => {
      await Promise.resolve();
    });

    expect(estimates().length).toBe(before + 1);
    expect(estimates().at(-1).body.quantity).toBe(20);
  });

  it('uses the market price and shows the as-of and delayed tag', async () => {
    const { estimates } = installFetch();
    renderPage('/charges?symbol=RELIANCE&exchange=NSE&side=BUY&qty=10');

    expect(await screen.findByText('Net payable')).toBeInTheDocument();
    expect(estimates()[0].body).toEqual({
      instrumentId: 'inst-RELIANCE',
      side: 'BUY',
      quantity: 10,
    });
    expect(screen.getByText('Market price')).toBeInTheDocument();
    expect(screen.getByText('Delayed data')).toBeInTheDocument();
    expect(screen.getByText(/As of .* IST/)).toBeInTheDocument();

    const toggle = screen.getByRole('checkbox', { name: 'Use market price' });
    expect(toggle).toBeChecked();

    await userEvent.click(toggle);
    expect(toggle).not.toBeChecked();
    expect(screen.getByLabelText('Price (₹)')).toBeEnabled();
    expect(screen.getByTestId('location').textContent).toContain('price=');

    fireEvent.change(screen.getByLabelText('Price (₹)'), { target: { value: '1500' } });

    await waitFor(() => expect(estimates().some((call) => call.body.price === '1500')).toBe(true), {
      timeout: 3000,
    });
  });

  it('shows an estimate error and retries', async () => {
    const { state } = installFetch({ failEstimate: true });
    renderPage('/charges?symbol=RELIANCE&exchange=NSE&side=BUY&qty=10&price=1000');

    expect(
      await screen.findByText('The charges could not be calculated.', {}, { timeout: 4000 }),
    ).toBeInTheDocument();

    state.failEstimate = false;
    await userEvent.click(screen.getByRole('button', { name: 'Retry' }));

    expect(await screen.findByText('Net payable')).toBeInTheDocument();
  });

  it('supports keyboard selection in the stock picker', async () => {
    installFetch();
    renderPage();

    await userEvent.click(screen.getByRole('button', { name: /Choose a stock/ }));

    const input = screen.getByRole('combobox');
    fireEvent.change(input, { target: { value: 'rel' } });

    expect(await screen.findByRole('listbox', { name: 'Stocks' })).toBeInTheDocument();
    const options = await screen.findAllByRole('option', undefined, { timeout: 2000 });
    expect(options).toHaveLength(2);

    fireEvent.keyDown(input, { key: 'ArrowDown' });
    fireEvent.keyDown(input, { key: 'Enter' });

    await waitFor(() =>
      expect(screen.getByTestId('location').textContent).toContain('symbol=RELINFRA'),
    );
    expect(await screen.findByText('Reliance Infrastructure Limited')).toBeInTheDocument();
  });
});
