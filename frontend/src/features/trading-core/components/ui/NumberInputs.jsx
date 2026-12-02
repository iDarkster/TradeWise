import { forwardRef } from 'react';
import { sanitisePrice, sanitiseQuantity } from '../../lib/numberInput.js';
import { Input } from './Input.jsx';

export const QuantityInput = forwardRef(function QuantityInput({ value, onChange, ...props }, ref) {
  return (
    <Input
      ref={ref}
      inputMode="numeric"
      autoComplete="off"
      pattern="[0-9]*"
      value={value}
      onChange={(event) => onChange?.(sanitiseQuantity(event.target.value))}
      {...props}
    />
  );
});

export const PriceInput = forwardRef(function PriceInput({ value, onChange, ...props }, ref) {
  return (
    <Input
      ref={ref}
      inputMode="decimal"
      autoComplete="off"
      value={value}
      onChange={(event) => onChange?.(sanitisePrice(event.target.value))}
      {...props}
    />
  );
});
