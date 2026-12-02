import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { envelope, renderWithProviders } from '../../test/utils.jsx';
import { InvestmentsSummaryCard } from './InvestmentsSummaryCard.jsx';

const portfolio = vi.hoisted(() => ({ value: { status: 'empty' } }));

vi.mock('../../hooks/usePortfolioSummary.js', () => ({
  usePortfolioSummary: () => portfolio.value,
}));

describe('InvestmentsSummaryCard', () => {
  it('renders the honest empty state with an explore action', async () => {
    portfolio.value = { status: 'empty' };
    const onExplore = vi.fn();
    renderWithProviders(<InvestmentsSummaryCard onExplore={onExplore} />);

    expect(screen.getByRole('heading', { name: 'Your investments' })).toBeInTheDocument();
    expect(
      screen.getByText(
        "You haven't invested yet. Practise with virtual money and build your portfolio.",
      ),
    ).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Explore stocks' }));
    expect(onExplore).toHaveBeenCalledTimes(1);
  });

  it('renders the populated layout from the adapter contract', () => {
    portfolio.value = {
      status: 'success',
      data: {
        currentValue: '125000.0000',
        investedValue: '100000.0000',
        oneDayReturn: '1500.0000',
        oneDayReturnPercent: '1.2146',
        totalReturn: '25000.0000',
        totalReturnPercent: '25.0000',
      },
    };

    renderWithProviders(<InvestmentsSummaryCard />);

    expect(screen.getByText('₹1,25,000.00')).toBeInTheDocument();
    expect(screen.getByText('1D returns')).toBeInTheDocument();
    expect(screen.getByText('Total returns')).toBeInTheDocument();
    expect(screen.getByText('₹1,00,000.00')).toBeInTheDocument();
    expect(
      screen.queryByText(
        "You haven't invested yet. Practise with virtual money and build your portfolio.",
      ),
    ).not.toBeInTheDocument();
  });

  it('adds the virtual balance line to the empty state', async () => {
    portfolio.value = { status: 'empty' };
    vi.stubGlobal(
      'fetch',
      vi.fn(() =>
        Promise.resolve(
          envelope({
            walletId: 'w1',
            currency: 'INR',
            availableBalance: '1000000.0000',
            reservedBalance: '0.0000',
            totalBalance: '1000000.0000',
            updatedAt: '2026-11-21T09:30:00.000Z',
          }),
        ),
      ),
    );

    renderWithProviders(<InvestmentsSummaryCard />);

    const line = await screen.findByText(/Virtual balance:/);
    expect(line).toHaveTextContent('Virtual balance: ₹10,00,000.00 available');
  });
});

afterEach(() => {
  window.localStorage.clear();
});
