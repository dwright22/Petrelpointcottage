import { expect, type Page } from '@playwright/test';
import { UNITS } from '../../src/lib/booking';

/** What a page must show, whichever browser size it is opened in. */
export interface SitePage {
  path: string;
  bodyClass: string;
  heading: string;
  title: string;
}

const UNIT_PAGES: SitePage[] = UNITS.map((home) => ({
  path: `/stay/${home.id}/`,
  bodyClass: 'pp pp-has-bar',
  heading: home.name,
  title: `${home.name} | Petrel Point Cottages`,
}));

/** The ten pages of the site: home, Stay, the six places, Rates and Location. */
export const SITE_PAGES: SitePage[] = [
  { path: '/', bodyClass: 'pp pp-overlay', heading: 'Petrel Point Cottages', title: 'Petrel Point Cottages | Six places to stay in Port Maren' },
  { path: '/stay/', bodyClass: 'pp', heading: 'Places to stay', title: 'Places to stay | Petrel Point Cottages' },
  ...UNIT_PAGES,
  { path: '/rates/', bodyClass: 'pp', heading: 'Rates and policies', title: 'Rates and policies | Petrel Point Cottages' },
  { path: '/location/', bodyClass: 'pp', heading: 'On the point, above the harbour', title: 'Location | Petrel Point Cottages' },
];

/** Two addresses with no page: one at the top of the site and one where a place would be. */
export const MISSING_PAGES: SitePage[] = ['/no-such-page/', '/stay/no-such-cottage/'].map((path) => ({
  path,
  bodyClass: 'pp',
  heading: 'Page not found',
  title: 'Page not found | Petrel Point Cottages',
}));

export type Violation = { directive: string; blocked: string; sample: string };

// Chrome logs this once when the page itself is answered with 404. That is the
// 404 page doing its job, so it is the one console error a 404 address may have.
export const DOCUMENT_404 = 'Failed to load resource: the server responded with a status of 404 (Not Found)';

/** Records policy violations, console errors, page errors and failed files from before the first byte loads. */
export async function watch(page: Page) {
  const errors: string[] = [];
  const failedFiles: string[] = [];
  page.on('response', (response) => {
    const isThePage = response.request().isNavigationRequest();
    if (!isThePage && response.status() >= 400) failedFiles.push(`${response.status()} ${response.url()}`);
  });
  page.on('requestfailed', (request) => failedFiles.push(`failed ${request.url()}`));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('pageerror', (error) => errors.push(String(error)));
  await page.addInitScript(() => {
    const seen: Violation[] = [];
    Object.defineProperty(window, '__violations', { value: seen });
    document.addEventListener('securitypolicyviolation', (event) => {
      seen.push({ directive: event.effectiveDirective, blocked: event.blockedURI, sample: event.sample });
    });
  });
  return {
    errors,
    failedFiles,
    violations: () => page.evaluate(() => (window as unknown as { __violations: Violation[] }).__violations),
  };
}

/**
 * Waits until React is running in the page. Next.js adds its route announcer,
 * the element that tells screen readers about page changes, only once the
 * page has hydrated.
 */
export async function hydrated(page: Page) {
  await expect(page.locator('next-route-announcer')).toBeAttached();
}

/** Scrolls down the whole page a window at a time, so every photo that waits to be near is asked for, then back to the top. */
export async function walkThePage(page: Page) {
  await page.evaluate(async () => {
    const step = Math.max(200, Math.floor(window.innerHeight * 0.8));
    for (let y = 0; y < document.documentElement.scrollHeight; y += step) {
      // Straight there: the stylesheet scrolls smoothly, which would lag behind the loop.
      window.scrollTo({ top: y, behavior: 'instant' });
      await new Promise((done) => setTimeout(done, 60));
    }
    window.scrollTo({ top: 0, behavior: 'instant' });
  });
  // A photo the stylesheet hides at this width has no box and is never asked for, so it is not waited for.
  await page.waitForFunction(() => [...document.images].every((img) => img.getClientRects().length === 0 || (img.complete && img.naturalWidth > 0)));
}
