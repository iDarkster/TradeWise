import { describe, expect, it } from 'vitest';
import {
  formatChartTick,
  formatChartTime,
  formatIstClock,
  IST_OFFSET_SECONDS,
  normalizeChartTime,
  toChartTime,
} from './chartTime.js';

describe('toChartTime', () => {
  it('shifts intraday instants by the IST offset in epoch seconds', () => {
    const iso = '2026-11-20T03:45:00.000Z';
    expect(toChartTime(iso, '1D')).toBe(
      Math.floor(new Date(iso).getTime() / 1000) + IST_OFFSET_SECONDS,
    );
    expect(toChartTime(iso, '1W')).toBe(toChartTime(iso, '1D'));
  });

  it('derives the IST calendar day for daily and coarser ranges', () => {
    // 19:00Z is 00:30 IST on the next day.
    expect(toChartTime('2026-11-20T19:00:00.000Z', '1M')).toBe('2026-11-21');
    // 18:29Z is 23:59 IST on the same day.
    expect(toChartTime('2026-11-20T18:29:00.000Z', '1M')).toBe('2026-11-20');
    expect(toChartTime('2026-11-20T03:45:00.000Z', '1Y')).toBe('2026-11-20');
  });

  it('returns null for an invalid timestamp', () => {
    expect(toChartTime('not-a-date', '1D')).toBeNull();
  });
});

describe('chart formatting', () => {
  it('renders IST clock labels for intraday times', () => {
    const time = toChartTime('2026-11-20T03:45:00.000Z', '1D');
    expect(formatChartTime(time, '1D')).toBe('09:15');
    expect(formatChartTick(time, '1W')).toBe('09:15');
  });

  it('renders day/month labels and month/year labels for daily ranges', () => {
    expect(formatChartTime('2026-11-20', '1M')).toBe('20 Nov 2026');
    expect(formatChartTick('2026-11-20', '1Y')).toBe('20 Nov');
    expect(formatChartTick('2026-11-20', '5Y')).toBe('Nov 26');
  });

  it('normalises business-day objects returned by the chart library', () => {
    const businessDay = { year: 2026, month: 11, day: 20 };
    expect(normalizeChartTime(businessDay)).toBe('2026-11-20');
    expect(formatChartTime(businessDay, '6M')).toBe('20 Nov 2026');
  });

  it('formats an ISO instant as an IST clock', () => {
    expect(formatIstClock('2026-11-20T03:45:00.000Z')).toBe('09:15');
  });
});
