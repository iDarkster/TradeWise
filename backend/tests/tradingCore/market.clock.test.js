import { describe, expect, it } from 'vitest';
import { getMarketStatus, scheduleState } from '../../src/modules/trading-core/services/marketData/marketClock.service.js';

// IST = UTC+5:30.
const ist = (hours, minutes, day = '2026-11-24') =>
  new Date(`${day}T${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:00+05:30`);

describe('scheduleState', () => {
  it('handles the pre-open and regular session boundaries', () => {
    expect(scheduleState(ist(8, 59))).toBe('closed');
    expect(scheduleState(ist(9, 0))).toBe('pre');
    expect(scheduleState(ist(9, 14))).toBe('pre');
    expect(scheduleState(ist(9, 15))).toBe('open');
    expect(scheduleState(ist(15, 29))).toBe('open');
    expect(scheduleState(ist(15, 30))).toBe('closed');
    expect(scheduleState(ist(18, 0))).toBe('closed');
  });

  it('is closed on weekends', () => {
    expect(scheduleState(ist(10, 0, '2026-11-21'))).toBe('closed');
    expect(scheduleState(ist(10, 0, '2026-11-22'))).toBe('closed');
  });
});

describe('getMarketStatus', () => {
  it('uses the schedule when there is no provider quote', () => {
    const status = getMarketStatus({ now: ist(10, 0) });
    expect(status).toMatchObject({
      exchange: 'NSE',
      state: 'open',
      isOpen: true,
      timezone: 'Asia/Kolkata',
      source: 'schedule',
    });
  });

  it('lets a fresh provider state override the schedule (holidays)', () => {
    const status = getMarketStatus({
      now: ist(10, 0),
      providerQuote: { marketState: 'closed', providerTime: ist(9, 59) },
    });
    expect(status.state).toBe('closed');
    expect(status.source).toBe('provider');
  });

  it('ignores a stale provider state', () => {
    const status = getMarketStatus({
      now: ist(10, 0),
      providerQuote: { marketState: 'closed', providerTime: ist(9, 0) },
    });
    expect(status.state).toBe('open');
    expect(status.source).toBe('schedule');
  });
});
