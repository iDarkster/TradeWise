import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { PriceInput, QuantityInput } from './NumberInputs.jsx';
import { sanitisePrice, sanitiseQuantity } from '../../lib/numberInput.js';

function QuantityHarness() {
  const [value, setValue] = useState('');
  return <QuantityInput label="Qty" value={value} onChange={setValue} />;
}

function PriceHarness() {
  const [value, setValue] = useState('');
  return <PriceInput label="Limit price" value={value} onChange={setValue} />;
}

describe('QuantityInput', () => {
  it('strips non-digits from typing and pasting', async () => {
    const user = userEvent.setup();
    render(<QuantityHarness />);
    const input = screen.getByLabelText('Qty');

    await user.type(input, '1a2 3');
    expect(input).toHaveValue('123');

    await user.clear(input);
    await user.click(input);
    await user.paste('45x6');
    expect(input).toHaveValue('456');
    expect(input).toHaveAttribute('inputmode', 'numeric');
  });

  it('caps the quantity at 1,000,000', async () => {
    const user = userEvent.setup();
    render(<QuantityHarness />);
    const input = screen.getByLabelText('Qty');
    await user.type(input, '2500000');
    expect(input).toHaveValue('1000000');
  });

  it('sanitises directly', () => {
    expect(sanitiseQuantity('12.5')).toBe('125');
    expect(sanitiseQuantity('abc')).toBe('');
    expect(sanitiseQuantity('0012')).toBe('0012');
  });
});

describe('PriceInput', () => {
  it('allows at most four decimals and rejects extra digits', async () => {
    const user = userEvent.setup();
    render(<PriceHarness />);
    const input = screen.getByLabelText('Limit price');

    await user.type(input, '1000.12345');
    expect(input).toHaveValue('1000.1234');
    expect(input).toHaveAttribute('inputmode', 'decimal');
  });

  it('keeps a single decimal point', async () => {
    const user = userEvent.setup();
    render(<PriceHarness />);
    const input = screen.getByLabelText('Limit price');

    await user.type(input, '12.3.4');
    expect(input).toHaveValue('12.34');
  });

  it('sanitises pasted text', () => {
    expect(sanitisePrice('₹1,234.5678')).toBe('1234.5678');
    expect(sanitisePrice('9.99999')).toBe('9.9999');
    expect(sanitisePrice('..5')).toBe('.5');
  });
});
