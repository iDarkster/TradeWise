import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ChargeBreakdown } from './ChargeBreakdown.jsx';

const BUY_ESTIMATE = {
  side: 'BUY',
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
    {
      code: 'STT',
      label: 'Securities Transaction Tax (STT)',
      side: 'BOTH',
      calcType: 'PERCENT',
      rate: '0.10000000',
      amount: '100.0000',
    },
    {
      code: 'STAMP_DUTY',
      label: 'Stamp duty',
      side: 'BUY',
      calcType: 'PERCENT',
      rate: '0.01500000',
      amount: '15.0000',
    },
    {
      code: 'GST',
      label: 'GST',
      side: 'BOTH',
      calcType: 'GST',
      rate: '18.00000000',
      amount: '4.1500',
    },
  ],
  gstBase: '23.0700',
  totalCharges: '142.2200',
  netPayable: '100142.2200',
  schedule: { id: 's1', version: 1, name: 'Default equity delivery' },
  warnings: [],
  disclaimer: 'Charges are simulated for educational purposes and may differ from real brokers.',
};

const SELL_ESTIMATE = {
  ...BUY_ESTIMATE,
  side: 'SELL',
  charges: [
    ...BUY_ESTIMATE.charges.filter((charge) => charge.code !== 'STAMP_DUTY'),
    {
      code: 'DP_CHARGES',
      label: 'Depository (DP) charges',
      side: 'SELL',
      calcType: 'FLAT',
      rate: null,
      amount: '13.5000',
    },
  ],
  totalCharges: '143.1500',
  netPayable: undefined,
  netProceeds: '99856.8500',
};

describe('ChargeBreakdown', () => {
  it('renders the buy breakdown with order value, total and net payable', () => {
    render(<ChargeBreakdown estimate={BUY_ESTIMATE} />);

    expect(screen.getByText('Order value')).toBeInTheDocument();
    expect(screen.getByText('₹1,00,000.00')).toBeInTheDocument();
    expect(screen.getAllByText('Brokerage').length).toBeGreaterThan(0);
    expect(screen.getByText('₹20.00')).toBeInTheDocument();
    expect(screen.getByText('Total charges')).toBeInTheDocument();
    expect(screen.getByText('₹142.22')).toBeInTheDocument();
    expect(screen.getByText('Net payable')).toBeInTheDocument();
    expect(screen.getByText('₹1,00,142.22')).toBeInTheDocument();
    expect(screen.queryByText('Net proceeds')).not.toBeInTheDocument();
    expect(screen.getByText('Schedule v1 · Default equity delivery')).toBeInTheDocument();
    expect(screen.getByText(BUY_ESTIMATE.disclaimer)).toBeInTheDocument();
  });

  it('renders net proceeds for a sell, including a true minus for negative proceeds', () => {
    const { rerender } = render(<ChargeBreakdown estimate={SELL_ESTIMATE} />);
    expect(screen.getByText('Net proceeds')).toBeInTheDocument();
    expect(screen.queryByText('Net payable')).not.toBeInTheDocument();
    expect(screen.getByText('₹99,856.85')).toBeInTheDocument();
    expect(screen.getAllByText('Depository (DP) charges').length).toBeGreaterThan(0);

    rerender(
      <ChargeBreakdown
        estimate={{ ...SELL_ESTIMATE, netProceeds: '-3.5000', totalCharges: '13.5000' }}
      />,
    );
    expect(screen.getByText('−₹3.50')).toBeInTheDocument();
  });

  it('shows the PROCEEDS_BELOW_CHARGES warning', () => {
    render(
      <ChargeBreakdown
        estimate={{
          ...SELL_ESTIMATE,
          netProceeds: '-3.5000',
          warnings: [
            {
              code: 'PROCEEDS_BELOW_CHARGES',
              message:
                'The charges are higher than the order value, so this sale would return nothing.',
            },
          ],
        }}
      />,
    );

    expect(
      screen.getByText(
        'The charges are higher than the order value, so this sale would return nothing.',
      ),
    ).toBeInTheDocument();
  });

  it('reveals the plain-English explanations through a collapsible button', () => {
    render(<ChargeBreakdown estimate={BUY_ESTIMATE} />);

    const toggle = screen.getByRole('button', { name: /How are these calculated\?/ });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByText(/Securities Transaction Tax: a government tax/)).not.toBeVisible();

    fireEvent.click(toggle);

    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText(/Securities Transaction Tax: a government tax/)).toBeVisible();
    expect(screen.getByText(/a state-level tax charged only when you buy/)).toBeVisible();
    expect(screen.getByText(/18% on the charges that are taxable/)).toBeVisible();
  });

  it('renders loading and error variants', () => {
    const onRetry = vi.fn();
    const { rerender } = render(<ChargeBreakdown status="loading" />);
    expect(screen.getByText('Calculating charges…')).toBeInTheDocument();

    rerender(<ChargeBreakdown status="error" onRetry={onRetry} />);
    expect(screen.getByRole('alert')).toHaveTextContent('The charges could not be calculated.');
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('renders nothing without an estimate', () => {
    const { container } = render(<ChargeBreakdown estimate={null} />);
    expect(container).toBeEmptyDOMElement();
  });
});
