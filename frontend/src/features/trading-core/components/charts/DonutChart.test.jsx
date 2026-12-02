import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { DonutChart } from './DonutChart.jsx';

const SLICES = [
  { id: 'a', label: 'RELIANCE', value: '600.0000', weightPercent: '60.00' },
  { id: 'b', label: 'TCS', value: '300.0000', weightPercent: '30.00' },
  { id: 'c', label: 'INFY', value: '100.0000', weightPercent: '10.00' },
];

describe('DonutChart', () => {
  it('renders an empty ring and empty legend for zero slices', () => {
    const { container } = render(
      <DonutChart slices={[]} centerLabel="Net worth" centerValue="0.0000" />,
    );
    expect(container.querySelectorAll('circle')).toHaveLength(1);
    expect(screen.getByText('Nothing to chart yet.')).toBeInTheDocument();
    expect(screen.getByRole('img')).toHaveAccessibleName(/No allocations yet/);
  });

  it('draws a full ring for one slice and lists it in the legend', () => {
    const { container } = render(
      <DonutChart
        slices={[{ id: 'a', label: 'Only', value: '100.0000', weightPercent: '100.00' }]}
        centerValue="100.0000"
      />,
    );
    expect(container.querySelectorAll('circle')).toHaveLength(2);
    expect(screen.getAllByText('Only').length).toBeGreaterThan(0);
    expect(screen.getAllByText('100.00%').length).toBeGreaterThan(0);
  });

  it('renders every slice in the legend, a data table and an aria summary', () => {
    render(<DonutChart slices={SLICES} centerLabel="Net worth" centerValue="1000.0000" />);

    const legend = screen.getByRole('list', { name: 'Allocation legend' });
    expect(within(legend).getByText('RELIANCE')).toBeInTheDocument();
    expect(within(legend).getByText('60.00%')).toBeInTheDocument();

    expect(screen.getByRole('img')).toHaveAccessibleName(/RELIANCE 60.00%, TCS 30.00%/);
    const table = screen.getByRole('table', { name: 'Net worth allocation' });
    expect(within(table).getAllByRole('row')).toHaveLength(4);
    expect(within(table).getByText('INFY')).toBeInTheDocument();
  });

  it('shows a tooltip on hover and on keyboard focus', () => {
    render(<DonutChart slices={SLICES} centerValue="1000.0000" />);
    const legend = screen.getByRole('list', { name: 'Allocation legend' });
    const tcs = within(legend).getByText('TCS').closest('button');

    fireEvent.mouseEnter(tcs);
    expect(screen.getByRole('status')).toHaveTextContent('TCS · 30.00%');

    fireEvent.mouseLeave(tcs);
    fireEvent.focus(within(legend).getByText('INFY').closest('button'));
    expect(screen.getByRole('status')).toHaveTextContent('INFY · 10.00%');
  });

  it('groups more than seven slices and disables motion under reduced motion', () => {
    const many = Array.from({ length: 10 }, (_, index) => ({
      id: `s${index}`,
      label: `STOCK${index}`,
      value: `${100 - index}.0000`,
      weightPercent: '10.00',
    }));
    const { container } = render(<DonutChart slices={many} centerValue="1000.0000" />);

    expect(screen.getAllByText('Others').length).toBeGreaterThan(0);
    expect(screen.getAllByText('30.00%').length).toBeGreaterThan(0);
    const segments = [...container.querySelectorAll('circle')].slice(1);
    expect(segments).toHaveLength(8);
    expect(segments[0].getAttribute('class')).toContain('motion-reduce:transition-none');
  });
});
