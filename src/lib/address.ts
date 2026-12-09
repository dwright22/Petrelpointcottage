/**
 * Petrel Point Cottages: keeping the stay in the page address, so the link
 * can be shared.
 *
 * The page does the writing (history.replaceState). addressFor and
 * addressTried decide what to write and what a try that was refused means,
 * and writeAddress makes one try with the page's own address and history
 * handed in, so all of it can be tested with no browser.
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
 * The page's own path, in a form that can only be read as a path on this
 * site. An address that starts with two slashes (or with a backslash, which a
 * browser reads as a slash) names another site, so the slashes in front are
 * brought down to one. The rest of the path is left as it is.
 */
export function ownPath(pathname: string): string {
  return `/${pathname.replace(/^[/\\]+/, '')}`;
}

/**
 * The address to write for this stay, or null when the one in place already
 * says it. The stay's own part is rewritten, campaign tags and the anchor
 * stay, and any other name is dropped (see planSearch in ./planner). The path
 * is always one on this site (see ownPath).
 */
export function addressFor(stay: Stay, today: string, at: Address): string | null {
  const next = planSearch(stay, at.search, today);
  return next === at.search ? null : `${ownPath(at.pathname)}${next}${at.hash}`;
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

/** The parts of the page one try at writing the address needs: window.location, window.history and the console. */
export interface AddressPage {
  location: Address;
  history: { replaceState(data: unknown, unused: string, url: string): void };
  warn(message: string, error: unknown): void;
}

/**
 * One try at keeping the stay in the page address. Null when the address
 * already says the stay: nothing is written and there is nothing to report.
 *
 * The address is written over in place, so the Back button is not filled with
 * every press. No state of the page's own goes with it: the site's router
 * keeps its own beside the address and is told of the change by the same call.
 */
export function writeAddress(stay: Stay, today: string, page: AddressPage, refusedBefore: boolean): AddressTry | null {
  const next = addressFor(stay, today, page.location);
  if (next === null) return null;
  let threw = false;
  let reason: unknown;
  try {
    page.history.replaceState(null, '', next);
  } catch (error) {
    threw = true;
    reason = error;
  }
  const tried = addressTried(refusedBefore, threw);
  if (tried.warn) page.warn(ADDRESS_WARNING, reason);
  return tried;
}
