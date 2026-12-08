/**
 * Petrel Point Cottages: today's date.
 *
 * The planner never reads the clock itself. The page reads it (when it
 * starts, and again each time it comes back into view) and hands the moment
 * to this function, so everything that depends on the date can be tested.
 */

const two = (value: number): string => String(value).padStart(2, '0');

/**
 * The date in the visitor's own time zone, as an ISO date (2026-12-07). It
 * throws for a moment that is not one, so "NaN-NaN-NaN" is never handed on.
 */
export function todayIso(now: Date): string {
  if (Number.isNaN(now.getTime())) throw new Error('The clock could not be read');
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
}
