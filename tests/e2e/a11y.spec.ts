import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { MISSING_PAGES, SITE_PAGES, hydrated, walkThePage } from './helpers';

// Accessibility: axe finds nothing on any page, at both window sizes the
// tests run in (1440 wide and 390 wide, see playwright.config.ts). The bar is
// WCAG 2.2 AA, the same set of rules the Astro site was tested with.

const AXE_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

/** What axe finds against WCAG 2.2 AA. */
async function axeViolations(page: Page): Promise<string[]> {
  // Axe reads colours at the moment it runs, so let any smooth scroll finish first.
  await page.waitForTimeout(150);
  const results = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
  return results.violations.map((violation) => `${violation.id}: ${violation.nodes.map((node) => node.target.join(' ')).join(', ')}`);
}

test('the two window sizes are 1440 and 390 wide', async ({ page }, testInfo) => {
  expect(page.viewportSize()?.width).toBe(testInfo.project.name === 'mobile' ? 390 : 1440);
});

for (const { path } of [...SITE_PAGES, ...MISSING_PAGES]) {
  test.describe(`${path}`, () => {
    test('axe finds nothing on the page as it loads', async ({ page }) => {
      await page.goto(path, { waitUntil: 'networkidle' });
      await hydrated(page);
      await page.evaluate(() => document.fonts.ready);
      expect(await axeViolations(page)).toEqual([]);
    });

    test('axe finds nothing once every photo is in and the message note is open', async ({ page }) => {
      await page.goto(path, { waitUntil: 'networkidle' });
      await hydrated(page);
      await walkThePage(page);
      await page.locator('.pp-chat > summary:visible').first().click();
      await expect(page.locator('.pp-chat[open] .pp-chat-note:visible')).toHaveCount(1);
      expect(await axeViolations(page)).toEqual([]);
    });
  });
}

test.describe('beyond WCAG: axe with every rule on', () => {
  // Axe's "region" rule wants everything inside a landmark. The booking bar
  // and the open message note sit in the dock, which is outside the main part
  // by design, as on the Astro site. That is the only thing the wider rule set
  // finds, and it is written down here so anything new shows up as a failure.
  for (const { path } of SITE_PAGES) {
    test(`${path}: nothing but the dock outside a landmark`, async ({ page }) => {
      await page.goto(path, { waitUntil: 'networkidle' });
      await hydrated(page);
      await walkThePage(page);
      await page.locator('.pp-chat > summary:visible').first().click();
      const results = await new AxeBuilder({ page }).analyze();
      const found = results.violations.flatMap((violation) => violation.nodes.map((node) => `${violation.id}: ${node.target.join(' ')}`));
      for (const each of found) expect(each).toMatch(/^region: .*(\.pp-chat-note|\.pp-bar)$/);
      // The open message note is outside a landmark on every page, so the rule always has something to find.
      expect(results.violations.map((violation) => violation.id)).toEqual(['region']);
    });
  }
});

test.describe('with no script', () => {
  for (const path of ['/', '/stay/almond/']) {
    test(`${path}: axe finds nothing on the plain page`, async ({ page }) => {
      // Axe is itself a script, so the page's own scripts are blocked instead of all scripts.
      await page.route('**/*.js', (route) => route.abort());
      await page.goto(path);
      await expect(page.locator('next-route-announcer')).toHaveCount(0);
      expect(await axeViolations(page)).toEqual([]);
    });
  }
});
