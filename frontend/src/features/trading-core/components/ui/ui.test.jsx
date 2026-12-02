import { describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { PriceDelta } from './PriceDelta.jsx';
import { InstrumentLogo } from './InstrumentLogo.jsx';
import { DataTable } from './DataTable.jsx';
import { Pagination } from './Pagination.jsx';

describe('PriceDelta', () => {
  it('renders gains with an up arrow and no leading plus', () => {
    render(<PriceDelta value="8.90" changePercent="2.17" />);
    expect(screen.getByRole('img')).toHaveAccessibleName('up 8.90, 2.17 percent');
    expect(screen.getByText('8.90 (2.17%)')).toBeInTheDocument();
  });

  it('renders losses with the true minus sign', () => {
    render(<PriceDelta value="-14.30" changePercent="-1.03" />);
    expect(screen.getByText('−14.30 (1.03%)')).toBeInTheDocument();
  });
});

describe('InstrumentLogo', () => {
  it('derives initials and never invents an image', () => {
    const { container } = render(<InstrumentLogo symbol="M&M" />);
    expect(container.textContent).toBe('MM');
    expect(container.querySelector('img')).toBeNull();
  });
});

describe('DataTable', () => {
  const columns = [
    { key: 'name', header: 'Company', sortable: true },
    { key: 'price', header: 'Price', sortable: true, align: 'right' },
  ];
  const rows = [
    { id: 'a', name: 'Beta', price: 20 },
    { id: 'b', name: 'Alpha', price: 30 },
  ];

  it('cycles three-state sorting: none -> asc -> desc -> none', () => {
    render(<DataTable columns={columns} rows={rows} rowKey={(r) => r.id} />);
    const header = screen.getByRole('button', { name: /company/i });
    expect(screen.getAllByRole('row')[1]).toHaveTextContent('Beta');

    fireEvent.click(header);
    expect(screen.getAllByRole('row')[1]).toHaveTextContent('Alpha');
    expect(screen.getByRole('columnheader', { name: /company/i })).toHaveAttribute('aria-sort', 'ascending');

    fireEvent.click(header);
    expect(screen.getAllByRole('row')[1]).toHaveTextContent('Beta');
    expect(screen.getByRole('columnheader', { name: /company/i })).toHaveAttribute('aria-sort', 'descending');

    fireEvent.click(header);
    expect(screen.getByRole('columnheader', { name: /company/i })).toHaveAttribute('aria-sort', 'none');
  });

  it('shows the empty message', () => {
    render(<DataTable columns={columns} rows={[]} emptyMessage="Nothing here" />);
    expect(screen.getByText('Nothing here')).toBeInTheDocument();
  });
});

describe('Pagination', () => {
  it('disables prev on page 1 and emits the next page', () => {
    const onPageChange = vi.fn();
    render(<Pagination page={1} pageCount={3} onPageChange={onPageChange} />);
    expect(screen.getByRole('button', { name: /previous page/i })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: /next page/i }));
    expect(onPageChange).toHaveBeenCalledWith(2);
    expect(screen.getByText('Page 1 of 3')).toBeInTheDocument();
  });
});
