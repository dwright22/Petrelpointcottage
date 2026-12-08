/**
 * Petrel Point Cottages: keeping the stay in the page address, so the link
 * can be shared.
 *
 * The page does the writing (history.replaceState). These two functions
 * decide what to write and what a try that was refused means, so both can be
 * tested with no browser.
 */
import { type Stay } from './booking';
import { planSearch } from './planner';

/** The three parts of window.location the planner reads. */
export interface Address {
  pathname: string;
  search: string;
  hash: string;
}

/**
 * The address to write for this stay, or null when the one in place already
 * says it. The stay's own part is rewritten, campaign tags and the anchor
 * stay, and any other name is dropped (see planSearch in ./planner).
 */
export function addressFor(stay: Stay, today: string, at: Address): string | null {
  const next = planSearch(stay, at.search, today);
  return next === at.search ? null : `${at.pathname}${next}${at.hash}`;
}

/** What goes in the console the first time the browser refuses. */
export const ADDRESS_WARNING = '[petrel] The page address could not be updated, so the link to share may be out of date.';

export interface AddressTry {
  /** The last try was refused. Hand it back in on the next try. */
  refused: boolean;
  /** Put ADDRESS_WARNING in the console: this is the first refusal in a row. */
  warn: boolean;
  /** The address says the stay on show, so the page may say the link can be shared. */
  upToDate: boolean;
}

/**
 * What one try at writing the address means. A browser may refuse (Safari
 * throws once the address has been rewritten too often in a short time). The
 * planner carries on, the link is behind until the next write that goes
 * through, and the console is told once per run of refusals, not every time.
 */
export function addressTried(refusedBefore: boolean, threw: boolean): AddressTry {
  return { refused: threw, warn: threw && !refusedBefore, upToDate: !threw };
}
