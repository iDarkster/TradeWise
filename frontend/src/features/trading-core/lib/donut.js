import { addDecimal, fromScaled, subtractDecimal, toScaled } from './decimal.js';

/** Rounds a decimal string to 2dp (half-up) without using floats. */
export function roundPercent2(value) {
  const scaled = toScaled(value);
  return scaled === null ? '0.00' : fromScaled(scaled, 2);
}

/**
 * Keeps the largest `max` slices and aggregates the rest into one "Others"
 * slice. Values are summed with the decimal-safe helpers; the Others weight is
 * 100.00 minus the retained weights, so the published percentages still add up
 * exactly when the input did.
 */
export function groupDonutSlices(slices = [], max = 7) {
  const valid = slices
    .filter((slice) => slice && (toScaled(slice.value) ?? 0n) > 0n)
    .sort((a, b) => {
      const left = toScaled(b.value) ?? 0n;
      const right = toScaled(a.value) ?? 0n;
      return left === right ? 0 : left < right ? -1 : 1;
    });

  if (valid.length <= max) {
    return valid.map((slice) => ({ ...slice, weightPercent: roundPercent2(slice.weightPercent) }));
  }

  const kept = valid.slice(0, max);
  const rest = valid.slice(max);

  const othersValue = rest.reduce((sum, slice) => addDecimal(sum, slice.value), '0.0000');
  const keptWeight = kept.reduce((sum, slice) => addDecimal(sum, slice.weightPercent), '0.0000');
  const othersWeight = subtractDecimal('100.00', keptWeight);

  return [
    ...kept.map((slice) => ({ ...slice, weightPercent: roundPercent2(slice.weightPercent) })),
    {
      id: 'others',
      label: 'Others',
      value: othersValue,
      weightPercent: roundPercent2(othersWeight),
    },
  ];
}
