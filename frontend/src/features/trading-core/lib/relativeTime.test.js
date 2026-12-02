import { describe, expect, it } from 'vitest';
import { formatIstDateTime, formatRelativeTime } from './relativeTime.js';

const now = new Date('2026-11-25T12:00:00.000Z');

describe('formatRelativeTime', () => {
  it('handles just now, minutes, hours and days', () => {
    expect(formatRelativeTime('2026-11-25T11:59:40.000Z', now)).toBe('just now');
    expect(formatRelativeTime('2026-11-25T11:55:00.000Z', now)).toBe('5 minutes ago');
    expect(formatRelativeTime('2026-11-25T09:00:00.000Z', now)).toBe('3 hours ago');
    expect(formatRelativeTime('2026-11-23T12:00:00.000Z', now)).toBe('2 days ago');
  });

  it('falls back to an absolute IST date after 30 days', () => {
    expect(formatRelativeTime('2026-09-01T12:00:00.000Z', now)).toMatch(/2026/);
  });

  it('returns an em dash for invalid input', () => {
    expect(formatRelativeTime('not-a-date', now)).toBe('—');
  });

  it('formats an absolute IST stamp', () => {
    expect(formatIstDateTime('2026-11-25T12:00:00.000Z')).toContain('IST');
  });
});
