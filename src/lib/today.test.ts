import { describe, expect, it } from 'vitest';
import { todayIso } from './today';

describe('today, in the visitor own time zone', () => {
  it('writes the date the clock on the wall shows, as an ISO date', () => {
    expect(todayIso(new Date(2026, 11, 7, 9, 35))).toBe('2026-12-07');
    expect(todayIso(new Date(2027, 0, 3, 0, 0, 0))).toBe('2027-01-03');
  });

  it('pads the month and the day to two digits', () => {
    expect(todayIso(new Date(2027, 1, 1, 12))).toBe('2027-02-01');
    expect(todayIso(new Date(2027, 8, 9, 12))).toBe('2027-09-09');
  });

  it('changes at midnight on the wall clock, not at midnight in London', () => {
    // Built from local parts, so these hold in any time zone the tests run in.
    expect(todayIso(new Date(2026, 11, 7, 23, 59, 59))).toBe('2026-12-07');
    expect(todayIso(new Date(2026, 11, 8, 0, 0, 0))).toBe('2026-12-08');
    expect(todayIso(new Date(2026, 11, 31, 23, 59, 59))).toBe('2026-12-31');
    expect(todayIso(new Date(2027, 0, 1, 0, 0, 1))).toBe('2027-01-01');
  });

  it('refuses a clock that could not be read, so a broken date is never written', () => {
    expect(() => todayIso(new Date(Number.NaN))).toThrow('The clock could not be read');
  });
});
