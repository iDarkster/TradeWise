import { describe, expect, it } from 'vitest';
import { groupDonutSlices, roundPercent2 } from './donut.js';
import { addDecimal } from './decimal.js';

describe('donut slice helpers', () => {
  it('rounds percentage strings without floats', () => {
    expect(roundPercent2('12.3456')).toBe('12.35');
    expect(roundPercent2('0.004')).toBe('0.00');
    expect(roundPercent2(null)).toBe('0.00');
  });

  it('keeps up to seven slices unchanged', () => {
    const slices = [
      { id: 'a', label: 'A', value: '60.0000', weightPercent: '60.00' },
      { id: 'b', label: 'B', value: '40.0000', weightPercent: '40.00' },
    ];
    expect(groupDonutSlices(slices).map((slice) => slice.id)).toEqual(['a', 'b']);
  });

  it('aggregates the tail into Others and re-sums decimal weights', () => {
    const slices = Array.from({ length: 9 }, (_, index) => ({
      id: `s${index}`,
      label: `S${index}`,
      value: `${10 + index}.0000`,
      weightPercent: index === 8 ? '8.00' : '11.50',
    }));
    // Seven retained slices sum to 80.50, so Others must hold the remaining 19.50.
    const grouped = groupDonutSlices(slices);

    expect(grouped).toHaveLength(8);
    expect(grouped[7]).toMatchObject({ id: 'others', label: 'Others' });
    const sum = grouped.reduce((total, slice) => addDecimal(total, slice.weightPercent), '0.0000');
    expect(sum).toBe('100.0000');

    // The two smallest values (11 and 10) become Others.
    const othersValue = grouped[7].value;
    expect(Number(othersValue)).toBeCloseTo(11 + 10, 4);
  });

  it('sorts slices largest first and drops non-positive values', () => {
    const grouped = groupDonutSlices([
      { id: 'small', label: 'Small', value: '10.0000', weightPercent: '10.00' },
      { id: 'zero', label: 'Zero', value: '0.0000', weightPercent: '0.00' },
      { id: 'big', label: 'Big', value: '90.0000', weightPercent: '90.00' },
    ]);
    expect(grouped.map((slice) => slice.id)).toEqual(['big', 'small']);
  });
});
