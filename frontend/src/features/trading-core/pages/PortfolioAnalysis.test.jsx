import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { fail, installApi, installMatchMedia, ok } from '../test/apiMock.js';
import { renderWithProviders } from '../test/utils.jsx';
import PortfolioAnalysis from './PortfolioAnalysis.jsx';
import { PortfolioSummaryCard } from '../features/holdings/PortfolioSummaryCard.jsx';

const ANALYSIS = {
  asOf: '2026-11-23T05:00:00.000Z',
  isStale: false,
  incompleteValuation: false,
  startingCapital: '1000000.0000',
  investedAmount: '1000.0000',
  currentValue: '1240.7404',
  unrealizedPnl: '240.7404',
  realizedPnl: '189.0000',
  buyChargesOnHeldShares: '5.0000',
  totalPnlAfterCharges: '424.7404',
  netWorth: '1000424.7404',
  contributors: {
    top: [
      {
        instrument: { id: 'inst-1', symbol: 'ANABEST', exchange: 'NSE', name: 'Ana Best Ltd' },
        unrealizedPnl: '300.7404',
        unrealizedPnlPercent: '50.12',
      },
      {
        instrument: { id: 'inst-2', symbol: 'ANASMALL', exchange: 'NSE', name: 'Ana Small Ltd' },
        unrealizedPnl: '10.0000',
        unrealizedPnlPercent: '2.50',
      },
    ],
    bottom: [
      {
        instrument: { id: 'inst-3', symbol: 'ANAWEAK', exchange: 'NSE', name: 'Ana Weak Ltd' },
        unrealizedPnl: '-60.0000',
        unrealizedPnlPercent: '-15.00',
      },
    ],
  },
  charges: {
    totalCharges: '27.3520',
    byComponent: [
      { code: 'BROKERAGE', label: 'Brokerage', amount: '10.0000' },
      { code: 'STT', label: 'STT', amount: '17.3520' },
    ],
    tradedValue: '12200.0000',
    chargesPercentOfTradedValue: '0.22',
    tradesCount: 3,
  },
};

const ALLOCATION = {
  byHolding: [
    { instrumentId: 'inst-1', symbol: 'RELIANCE', value: '1240.7404', weightPercent: '0.12' },
  ],
  bySector: [{ sector: 'Technology', value: '1240.7404', weightPercent: '0.12' }],
  cash: { value: '999000.0000', weightPercent: '99.88' },
  totalValue: '1000240.7404',
  asOf: '2026-11-23T05:00:00.000Z',
  isStale: false,
  incompleteValuation: false,
};

function routes({ analysis = ANALYSIS, allocation = ALLOCATION } = {}) {
  return [
    { match: '/api/portfolio/allocation', respond: ok(allocation) },
    { match: '/api/portfolio/analysis', respond: ok(analysis) },
    { match: '/api/portfolio/summary', respond: ok({ holdingsCount: 1 }) },
    { match: '/api/market/status', respond: ok({ state: 'closed' }) },
  ];
}

function renderAnalysis(props) {
  installMatchMedia();
  const api = installApi(routes(props));
  renderWithProviders(<PortfolioAnalysis />, { route: '/portfolio/analysis' });
  return api;
}

describe('Portfolio analysis', () => {
  it('renders allocation including cash, weights and the analysis centre value', async () => {
    renderAnalysis();

    expect((await screen.findAllByText('Allocation')).length).toBeGreaterThan(0);
    const legend = await screen.findByRole('list', { name: 'Allocation legend' });
    expect(within(legend).getByText('RELIANCE')).toBeInTheDocument();
    expect(within(legend).getByText('Cash (virtual funds)')).toBeInTheDocument();
    expect(within(legend).getByText('0.12%')).toBeInTheDocument();
    expect(within(legend).getByText('99.88%')).toBeInTheDocument();
  });

  it('switches to sector allocation', async () => {
    renderAnalysis();
    await screen.findAllByText('RELIANCE');

    await userEvent.click(screen.getByRole('tab', { name: 'By sector' }));
    expect(screen.getAllByText('Technology').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Cash (virtual funds)').length).toBeGreaterThan(0);
  });

  it('shows the performance identity with a verified check mark', async () => {
    renderAnalysis();

    expect(await screen.findByText('Starting capital')).toBeInTheDocument();
    expect(screen.getByText('₹10,00,000.00')).toBeInTheDocument();
    expect(screen.getAllByText('₹1,240.74').length).toBeGreaterThan(0);
    expect(screen.getByText('Total P&L after charges')).toBeInTheDocument();
    expect(screen.getAllByText(/₹424\.74/).length).toBeGreaterThan(0);
    expect(screen.getByText('Identity verified.')).toBeInTheDocument();
  });

  it('lists best and weakest contributors with links', async () => {
    renderAnalysis();
    expect(await screen.findByText('Best performers')).toBeInTheDocument();
    expect(screen.getByText('Weakest performers')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /ANABEST/ })).toHaveAttribute(
      'href',
      '/stocks/NSE/ANABEST',
    );
    expect(screen.getByText('−15.00%')).toBeInTheDocument();
  });

  it('shows the charges breakdown and the educational note', async () => {
    renderAnalysis();
    expect(await screen.findByText("Charges you've paid")).toBeInTheDocument();
    expect(await screen.findByText('Brokerage')).toBeInTheDocument();
    expect(screen.getByText('STT')).toBeInTheDocument();
    expect(screen.getByText('0.22%')).toBeInTheDocument();
    expect(screen.getByText(/Small orders pay a larger share in charges/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Learn more' })).toHaveAttribute('href', '/charges');
  });

  it('isolates a failing allocation card from the rest of the page', async () => {
    installMatchMedia();
    installApi([
      { match: '/api/portfolio/allocation', respond: fail('Nope', 'FAILED', 500) },
      ...routes().slice(1),
    ]);
    renderWithProviders(<PortfolioAnalysis />, { route: '/portfolio/analysis' });

    expect(
      await screen.findByText('Your allocation could not be loaded.', {}, { timeout: 4000 }),
    ).toBeInTheDocument();
    expect(screen.getByText('Performance')).toBeInTheDocument();
    expect(screen.getByText('Total P&L after charges')).toBeInTheDocument();
  });

  it('shows the stale banner and masks amounts', async () => {
    renderAnalysis({ analysis: { ...ANALYSIS, isStale: true } });

    expect(await screen.findByText(/Some prices are delayed or unavailable/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Hide amounts' }));
    expect(screen.getAllByText('Amount hidden').length).toBeGreaterThan(0);
  });

  it('shows an empty allocation state for a portfolio with no holdings', async () => {
    renderAnalysis({
      allocation: {
        ...ALLOCATION,
        byHolding: [],
        bySector: [],
        cash: { value: '1000000.0000', weightPercent: '100.00' },
      },
    });

    expect(await screen.findByText('Nothing to analyse yet')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Explore stocks' })).toHaveAttribute(
      'href',
      '/explore',
    );
  });

  it('offers the Analyse action from Holdings', async () => {
    installMatchMedia();
    installApi(routes());
    renderWithProviders(<PortfolioSummaryCard />, { route: '/holdings' });

    const link = await screen.findByRole('link', { name: 'Analyse' });
    await waitFor(() => expect(link).toHaveAttribute('href', '/portfolio/analysis'));
  });
});
