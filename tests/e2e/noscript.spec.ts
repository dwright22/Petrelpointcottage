import { expect, test, type Browser, type Page } from '@playwright/test';
import { HONESTY_LINE } from '../../src/lib/site';
import { SITE_PAGES } from './helpers';

// With no script the site is still whole: every page reads the same, a place
// page shows its rates and a form that is switched off and says why, the home
// page lists the places as plain links, and the Stay page lists every place.

/** A page in a browser with JavaScript switched off. */
async function plainPage(browser: Browser, testInfo: { project: { use: object } }): Promise<Page> {
  const context = await browser.newContext({ ...testInfo.project.use, javaScriptEnabled: false });
  return context.newPage();
}

test.describe('no script', () => {
  test('a place page shows its rates and a form that is switched off, and says why', async ({ browser }, testInfo) => {
    const page = await plainPage(browser, testInfo);
    await page.goto('/stay/almond/');

    const plain = page.locator('#book');
    await expect(plain.getByRole('heading', { name: 'Rates for Almond Cottage' })).toBeVisible();
    await expect(plain.getByRole('heading', { name: 'Book Almond Cottage' })).toBeHidden();
    // The rates, the fees and the rules of a stay, in plain text.
    await expect(plain.locator('dl.pp-box-rows').first()).toBeVisible();
    for (const text of ['Low season', '$165 a night', 'High season', '$215 a night', 'Cleaning fee', '$60', 'Sample tax (10%)', 'Shortest stay', '2 nights']) {
      await expect(plain.locator('dl.pp-box-rows').first()).toContainText(text);
    }
    await expect(plain.getByText('Book direct: 10% off', { exact: true }).first()).toBeVisible();
    await expect(plain.getByText('Example prices', { exact: true }).first()).toBeVisible();
    // Nothing that needs the script is on show. Each part is in the page, so "hidden" here means put away, not missing.
    for (const part of ['[data-stay-plan]', '[data-cal]', '[data-guests-group]', '[data-price-empty]', '[data-share-note]', '[data-done]', '[data-form-on]']) {
      await expect(plain.locator(part), part).toHaveCount(1);
      await expect(plain.locator(part), part).toBeHidden();
    }
    await expect(plain.locator('h2 [data-enhanced-only]')).toHaveText('Book Almond Cottage');
    await expect(plain.locator('[data-share-note]')).toContainText("Your dates are kept in this page's address");
    await expect(plain.locator('[data-done]')).toContainText('nothing was sent, no room is held and no card was asked for');

    // The form is there, switched off, and says so.
    await expect(plain.getByRole('textbox', { name: 'Your name' })).toBeVisible();
    await expect(plain.getByRole('textbox', { name: 'Email' })).toBeVisible();
    await expect(plain.getByRole('button', { name: 'Send booking request' })).toBeDisabled();
    await expect(plain.getByText('This form needs JavaScript, so its button is switched off. It sends nothing.')).toBeVisible();
    await expect(plain.locator('[data-form-on]')).toHaveText('The form works, but it sends nothing and no room is held.');
    await expect(plain.getByText('The form works, but it sends nothing and no room is held.')).toBeHidden();
    await expect(plain.getByText(HONESTY_LINE)).toBeVisible();
    await expect(plain.getByRole('link', { name: '(876) 555-0167' })).toBeVisible();
    await expect(plain.getByRole('link', { name: 'Rates and policies' })).toHaveAttribute('href', '/rates/');
    await expect(page.locator('[data-stay-bar] [data-bar-go]')).toHaveText('See rates');
    await expect(page.locator('[data-stay-bar] [data-bar-go]')).toHaveAttribute('href', '#book');
    await page.context().close();
  });

  test('the home page keeps its list of places as plain links, and the Stay page lists every place itself', async ({ browser }, testInfo) => {
    const page = await plainPage(browser, testInfo);
    await page.goto('/');
    const quick = page.locator('[data-stay-finder]');
    await expect(quick.getByRole('heading', { name: 'Start with a place' })).toBeVisible();
    await expect(quick.getByRole('heading', { name: 'Check your dates' })).toBeHidden();
    // The date fields and the guests are in the page, put away.
    await expect(quick.locator('input[type="date"]')).toHaveCount(2);
    for (const field of await quick.locator('input[type="date"]').all()) await expect(field).toBeHidden();
    await expect(quick.locator('[data-guests-group]')).toHaveCount(1);
    await expect(quick.locator('[data-guests-group]')).toBeHidden();
    await expect(quick).not.toHaveAttribute('data-enhanced', '');
    // The line that is read out is in the page from the start, empty and taking no room, so words put in it later are spoken.
    const quiet = quick.locator('[data-finder-status]');
    await expect(quiet).toHaveAttribute('role', 'status');
    expect(
      await quiet.evaluate((element) => {
        const edge = element.getBoundingClientRect();
        return { display: getComputedStyle(element).display, text: element.textContent, width: Math.round(edge.width), height: Math.round(edge.height) };
      }),
    ).toEqual({ display: 'block', text: '', width: 1, height: 1 });
    await expect(quick.locator('a[data-unit]')).toHaveCount(6);
    await expect(quick.locator('a[data-unit="almond"]')).toHaveAttribute('href', '/stay/almond/');
    await expect(quick.locator('a[data-unit="almond"]')).toContainText('From $165');

    await page.goto('/stay/');
    // The dates check is in the page here too, put away whole, and takes no room.
    await expect(page.locator('[data-stay-finder]')).toHaveCount(1);
    await expect(page.locator('[data-stay-finder]')).toBeHidden();
    expect(await page.locator('.pp-finder-slot').evaluate((slot) => Math.round(slot.getBoundingClientRect().height))).toBe(0);
    await expect(page.locator('.pp-stays > li')).toHaveCount(6);
    await page.context().close();
  });

  test('a link in the menu and a link to a place both work as plain links', async ({ browser }, testInfo) => {
    const page = await plainPage(browser, testInfo);
    await page.goto('/');
    await page.locator('[data-stay-finder] a[data-unit="petrel-house"]').click();
    await expect(page).toHaveURL(/\/stay\/petrel-house\/$/);
    await expect(page.locator('h1')).toHaveText('Petrel House');
    await page.getByRole('navigation', { name: 'Footer' }).getByRole('link', { name: 'Rates and policies' }).click();
    await expect(page).toHaveURL(/\/rates\/$/);
    await expect(page.locator('h1')).toHaveText('Rates and policies');
    await page.context().close();
  });

  test('the message button opens and shuts with no script', async ({ browser }, testInfo) => {
    const page = await plainPage(browser, testInfo);
    await page.goto('/rates/');
    const note = page.locator('.pp-dock .pp-chat-note');
    await expect(note).toBeHidden();
    await page.locator('.pp-dock .pp-chat > summary').click();
    await expect(note).toBeVisible();
    await expect(note).toContainText('Here it sends nothing.');
    await page.locator('.pp-dock .pp-chat > summary').click();
    await expect(note).toBeHidden();
    await page.context().close();
  });

  test('a photo in a gallery opens its big file', async ({ browser }, testInfo) => {
    const page = await plainPage(browser, testInfo);
    await page.goto('/stay/garden-1/');
    const first = page.locator('.pp-gallery a.pp-shot').first();
    const href = await first.getAttribute('href');
    expect(href).toMatch(/^\/photos\/petrel-garden-bed-1200\.[0-9a-f]{8}\.webp$/);
    const response = await page.request.get(href!);
    expect(response.status()).toBe(200);
    expect(response.headers()['content-type']).toBe('image/webp');
    await page.context().close();
  });

  for (const { path, heading, title } of SITE_PAGES) {
    test(`${path} reads the same with no script: its h1, its title, its sample labels and no script error to hide`, async ({ browser }, testInfo) => {
      const page = await plainPage(browser, testInfo);
      const response = await page.goto(path);
      expect(response!.status()).toBe(200);
      await expect(page.locator('h1')).toHaveCount(1);
      await expect(page.locator('h1')).toHaveText(heading);
      await expect(page.locator('h1')).toBeVisible();
      await expect(page).toHaveTitle(title);
      await expect(page.getByRole('complementary', { name: 'About this sample site' })).toBeVisible();
      await expect(page.locator('.pp-footer')).toContainText('Petrel Point Cottages is a made-up business.');
      await expect(page.locator('noscript')).toHaveCount(0);
      // Nothing waits for a script to be shown: the main part has its words from the first byte.
      expect((await page.locator('main').innerText()).length).toBeGreaterThan(200);
      await page.context().close();
    });
  }
});

test.describe('if the script is blocked', () => {
  test('the plain box stays and its button stays off', async ({ page }) => {
    await page.route('**/*.js', (route) => route.abort());
    await page.goto('/stay/almond/');
    await expect(page.locator('[data-stay-box]')).not.toHaveAttribute('data-enhanced', '');
    await expect(page.locator('#book').getByRole('button', { name: 'Send booking request' })).toBeDisabled();
    await expect(page.locator('#book').getByText('This form needs JavaScript, so its button is switched off. It sends nothing.')).toBeVisible();
    await expect(page.locator('#book').getByText('$165 a night', { exact: true })).toBeVisible();
    await expect(page.locator('#book [data-cal]')).toHaveCount(1);
    await expect(page.locator('#book [data-cal]')).toBeHidden();
    await expect(page.locator('#book [data-form-on]')).toBeHidden();
  });
});
