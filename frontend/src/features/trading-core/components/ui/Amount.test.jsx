import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { renderWithProviders, stubUser } from '../../test/utils.jsx';
import { Amount } from './Amount.jsx';
import { ValueVisibilityToggle } from './ValueVisibilityToggle.jsx';

beforeEach(() => {
  window.localStorage.clear();
});

describe('Amount', () => {
  it('formats 4-decimal decimal strings with Indian grouping', () => {
    renderWithProviders(
      <>
        <Amount value="1000000.0000" />
        <Amount value="1234.5678" />
      </>,
    );

    expect(screen.getByText('₹10,00,000.00')).toBeInTheDocument();
    expect(screen.getByText('₹1,234.57')).toBeInTheDocument();
  });

  it('uses a true minus and colour for negative deltas', () => {
    renderWithProviders(
      <>
        <Amount value="-1000.0000" signed />
        <Amount value="250.0000" signed />
      </>,
    );

    const negative = screen.getByText('−₹1,000.00');
    expect(negative).toHaveClass('text-danger-text');
    const positive = screen.getByText('+₹250.00');
    expect(positive).toHaveClass('text-success-text');
  });

  it('masks every amount behind the eye toggle and announces it accessibly', async () => {
    renderWithProviders(
      <div>
        <Amount value="1000000.0000" />
        <Amount value="-500.0000" signed />
        <ValueVisibilityToggle />
      </div>,
    );

    await userEvent.click(screen.getByRole('button', { name: 'Hide amounts' }));

    expect(screen.queryByText('₹10,00,000.00')).not.toBeInTheDocument();
    expect(screen.queryByText('−₹500.00')).not.toBeInTheDocument();
    expect(screen.getAllByText('Amount hidden')).toHaveLength(2);
    expect(screen.getAllByText('••••')).toHaveLength(2);

    await userEvent.click(screen.getByRole('button', { name: 'Show amounts' }));
    expect(screen.getByText('₹10,00,000.00')).toBeInTheDocument();
  });

  it('persists the preference per user', async () => {
    const first = renderWithProviders(
      <div>
        <Amount value="1234.0000" />
        <ValueVisibilityToggle />
      </div>,
    );

    await userEvent.click(screen.getByRole('button', { name: 'Hide amounts' }));
    expect(window.localStorage.getItem(`tradewise-hide-values:${stubUser.id}`)).toBe('true');
    first.unmount();

    // Same user again: still masked.
    const again = renderWithProviders(<Amount value="1234.0000" />);
    expect(screen.getByText('Amount hidden')).toBeInTheDocument();
    again.unmount();

    // A different account on the same browser sees values.
    renderWithProviders(<Amount value="1234.0000" />, {
      auth: { user: { ...stubUser, id: '22222222-2222-4222-8222-222222222222' } },
    });
    expect(screen.getByText('₹1,234.00')).toBeInTheDocument();
  });

  it('renders an em dash for missing values', () => {
    renderWithProviders(<Amount value={undefined} />);
    expect(screen.getByText('—')).toBeInTheDocument();
  });
});
