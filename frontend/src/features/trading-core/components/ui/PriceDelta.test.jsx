import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { PriceDelta } from './PriceDelta.jsx';

describe('PriceDelta', () => {
  it('shows absolute and percent for decimal strings without a plus sign on gains', () => {
    render(<PriceDelta value="30.8000" changePercent="8.7000" />);
    expect(screen.getByText('30.80 (8.70%)')).toBeInTheDocument();
    expect(screen.getByRole('img')).toHaveAccessibleName('up 30.80, 8.70 percent');
    expect(screen.getByRole('img').className).toContain('text-success-text');
  });

  it('uses the true minus sign for losses and describes them', () => {
    render(<PriceDelta value="-12.4000" changePercent="-0.5200" />);
    expect(screen.getByText('−12.40 (0.52%)')).toBeInTheDocument();
    expect(screen.getByRole('img')).toHaveAccessibleName('down 12.40, 0.52 percent');
    expect(screen.getByRole('img').className).toContain('text-danger-text');
  });

  it('keeps the percent-only form when no change is supplied', () => {
    render(<PriceDelta value="5" />);
    expect(screen.getByText('5.00%')).toBeInTheDocument();
  });

  it('handles flat and missing values', () => {
    render(<PriceDelta value="0.0000" changePercent="0.0000" />);
    expect(screen.getByText('0.00 (0.00%)')).toBeInTheDocument();
    expect(screen.getByRole('img').className).toContain('text-muted');
  });
});
