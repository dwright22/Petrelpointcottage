import { expect, test } from '@playwright/test';
import { UNITS, addDays, checkOuts, dayFor } from '../../src/lib/booking';
import { HONESTY_LINE } from '../../src/lib/site';
import { MISSING_PAGES, SITE_PAGES, hydrated, walkThePage, watch } from './helpers';

// The shell and the ten static pages: each is there, has one h1, says it is a
// sample, stays out of search engines, and loads its fonts and photos from
// this site.

const SAMPLE_LINE = 'A sample guesthouse site by Paceline Studio.';
const FOOTER_LINE =
  'Petrel Point Cottages is a made-up business. The places to stay, prices, policies, reviews, address and phone number are samples, and no booking is taken here.';
const FONTS = ['/fonts/hanken-grotesk/HankenGrotesk-Variable.woff2', '/fonts/cormorant-garamond/CormorantGaramond-Variable.woff2'];
const KEPT_A_YEAR = 'public, max-age=31536000, immutable';

test('the site has ten pages', () => {
  expect(SITE_PAGES).toHaveLength(10);
  expect(new Set(SITE_PAGES.map((page) => page.path)).size).toBe(10);
});

for (const { path, bodyClass, heading, title } of SITE_PAGES) {
  test.describe(`${path}`, () => {
    test('answers 200 with one h1, its own title and the body classes of its layout', async ({ page }) => {
      const response = await page.goto(path);
      expect(response!.status()).toBe(200);
      await expect(page.locator('h1')).toHaveCount(1);
      await expect(page.locator('h1')).toHaveText(heading);
      await expect(page.locator('h1')).toBeVisible();
      await expect(page).toHaveTitle(title);
      await expect(page.locator('body')).toHaveClass(bodyClass);
      await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    });

    test('stays out of search engines, and its description says it is a sample', async ({ page }) => {
      await page.goto(path);
      await expect(page.locator('meta[name="robots"]')).toHaveCount(1);
      await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex');
      const description = await page.locator('meta[name="description"]').getAttribute('content');
      expect(description?.endsWith(SAMPLE_LINE)).toBe(true);
      await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#faf5ec');
      await expect(page.locator('meta[name="viewport"]')).toHaveAttribute('content', 'width=device-width, initial-scale=1');
      await expect(page.locator('link[rel="icon"]')).toHaveAttribute('href', '/favicon.svg');
      await expect(page.locator('link[rel="canonical"], meta[property^="og:"]')).toHaveCount(0);
    });

    test('says it is a sample: the strip, the message note and the footer', async ({ page }) => {
      await page.goto(path);
      const strip = page.getByRole('complementary', { name: 'About this sample site' });
      await expect(strip).toBeVisible();
      await expect(strip).toContainText('Sample site by Paceline Studio.');
      await expect(strip.getByRole('link', { name: 'Paceline Studio' })).toHaveAttribute('href', 'https://pacelinestudio.com/#work');
      // The made-up-business line is in the strip on every page, and on show from 48rem.
      await expect(strip.locator('.sample-strip-more')).toHaveText('Petrel Point Cottages is a made-up business.');
      await expect(page.locator('.pp-footer')).toContainText(FOOTER_LINE);
      await expect(page.locator('.pp-chat-note').first()).toContainText('Sample button.');
      await expect(page.locator('.pp-chat-note').first()).toContainText('Here it sends nothing. The sample phone number is (876) 555-0167.');
    });

    test('"Book a free call" is a plain link to the booking page, and nothing of that page is loaded here', async ({ page }) => {
      const asked: string[] = [];
      page.on('request', (request) => asked.push(request.url()));
      await page.goto(path, { waitUntil: 'networkidle' });
      const call = page.getByRole('link', { name: 'Book a free call' });
      await expect(call).toBeVisible();
      await expect(call).toHaveAttribute('href', 'https://cal.com/damion-wright-kwvict/30min');
      await expect(call).not.toHaveAttribute('target');
      await expect(page.locator('iframe, [data-cal-embed], [data-book-call]')).toHaveCount(0);
      const origin = new URL(page.url()).origin;
      expect(asked.filter((url) => !url.startsWith(`${origin}/`))).toEqual([]);
    });

    test('the skip link is the first stop and goes to the main part of the page', async ({ page }, testInfo) => {
      test.skip(testInfo.project.name === 'mobile', 'The Tab key belongs to a keyboard.');
      await page.goto(path);
      await page.keyboard.press('Tab');
      const skip = page.getByRole('link', { name: 'Skip to content' });
      await expect(skip).toBeFocused();
      await expect(skip).toBeVisible();
      await expect(skip).toHaveAttribute('href', '#main');
      await page.keyboard.press('Enter');
      await expect(page.locator('main#main')).toBeFocused();
      await expect(page.locator('main#main')).toHaveAttribute('tabindex', '-1');
      await expect(page.locator('main')).toHaveCount(1);
    });

    test('asks for each font once, early, and shows its words in them', async ({ page }) => {
      const seen = await watch(page);
      const fonts: string[] = [];
      page.on('request', (request) => {
        if (request.resourceType() === 'font') fonts.push(new URL(request.url()).pathname);
      });
      await page.goto(path, { waitUntil: 'networkidle' });
      for (const href of FONTS) {
        await expect(page.locator(`link[rel="preload"][as="font"][href="${href}"]`)).toHaveCount(1);
        await expect(page.locator(`link[rel="preload"][as="font"][href="${href}"]`)).toHaveAttribute('type', 'font/woff2');
        await expect(page.locator(`link[rel="preload"][as="font"][href="${href}"]`)).toHaveAttribute('crossorigin', '');
      }
      await expect(page.locator('link[rel="preload"][as="font"]')).toHaveCount(2);
      await page.evaluate(() => document.fonts.ready);
      expect([...fonts].sort()).toEqual([...FONTS].sort());
      expect(await page.evaluate(() => [document.fonts.check('500 2rem "Cormorant Garamond"'), document.fonts.check('400 1rem "Hanken Grotesk"')])).toEqual([true, true]);
      expect(await page.locator('h1').evaluate((h1) => getComputedStyle(h1).fontFamily)).toContain('Cormorant Garamond');
      expect(await page.locator('body').evaluate((body) => getComputedStyle(body).fontFamily)).toContain('Hanken Grotesk');
      // A preload that is never used, or used with the wrong settings, is reported in the console.
      expect(seen.errors).toEqual([]);
    });

    test('every photo is on this site, loads, and has words that describe it', async ({ page }) => {
      const seen = await watch(page);
      await page.goto(path, { waitUntil: 'networkidle' });
      await walkThePage(page);
      const photos = await page.locator('img').evaluateAll((imgs) =>
        (imgs as HTMLImageElement[]).map((img) => ({
          src: new URL(img.currentSrc || img.src).pathname,
          alt: img.alt,
          shown: img.getClientRects().length > 0,
          loaded: img.complete && img.naturalWidth > 0,
          sized: img.hasAttribute('width') && img.hasAttribute('height'),
        })),
      );
      // Rates is the one page told in words and tables alone.
      expect(photos.length > 0).toBe(path !== '/rates/');
      for (const photo of photos) {
        expect(photo.src, photo.src).toMatch(/^\/photos\/petrel-[a-z0-9-]+-\d+\.[0-9a-f]{8}\.webp$/);
        expect(photo.alt.length, photo.src).toBeGreaterThan(20);
        expect(photo.sized, photo.src).toBe(true);
        // A photo the stylesheet hides at this width (the small pool photo on a phone) is never asked for.
        if (photo.shown) expect(photo.loaded, photo.src).toBe(true);
      }
      expect(seen.failedFiles).toEqual([]);
    });

    test('is no wider than the window', async ({ page }) => {
      await page.goto(path, { waitUntil: 'networkidle' });
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    });

    test('the menu and the footer lead to the other pages, and mark the current one', async ({ page }) => {
      await page.goto(path);
      const menu = page.getByRole('navigation', { name: 'Main' });
      for (const [name, href] of [['Stay', '/stay/'], ['Rates', '/rates/'], ['Location', '/location/']] as const) {
        await expect(menu.getByRole('link', { name, exact: true })).toHaveAttribute('href', href);
      }
      const current = path === '/' ? null : path.startsWith('/stay/') ? 'Stay' : path === '/rates/' ? 'Rates' : 'Location';
      await expect(menu.locator('[aria-current="page"]')).toHaveCount(current ? 1 : 0);
      if (current) await expect(menu.locator('[aria-current="page"]')).toHaveText(current);
      const footer = page.getByRole('navigation', { name: 'Footer' });
      await expect(footer.getByRole('link')).toHaveText(['Home', 'Stay', 'Rates and policies', 'Location']);
      await expect(page.locator('.pp-logo')).toHaveAttribute('href', '/');
    });
  });
}

test.describe('the honesty labels', () => {
  test('home labels its prices and its reviews', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByText('Example prices', { exact: true })).toHaveCount(5);
    await expect(page.getByText('Sample reviews', { exact: true })).toBeVisible();
    await expect(page.getByText('Book direct: 10% off', { exact: true }).first()).toBeVisible();
  });

  test('Stay labels its prices', async ({ page }) => {
    await page.goto('/stay/');
    await expect(page.locator('.pp-pagehead').getByText('Example prices', { exact: true })).toBeVisible();
  });

  test('Rates labels its prices, its tax and its policies, and has the honesty line by the worked example', async ({ page }) => {
    await page.goto('/rates/');
    await expect(page.locator('.pp-pagehead').getByText('Example prices', { exact: true })).toBeVisible();
    await expect(page.getByRole('rowheader', { name: 'Sample tax (10%)' })).toBeVisible();
    await expect(page.getByText('Sample policies', { exact: true })).toBeVisible();
    await expect(page.getByText(HONESTY_LINE, { exact: true })).toBeVisible();
    await expect(page.getByText('This is a sample site, so nothing is charged and no booking is made.')).toBeVisible();
  });

  test('Location says its address and phone number are samples', async ({ page }) => {
    await page.goto('/location/');
    await expect(page.getByText('Sample address and phone number', { exact: true })).toBeVisible();
  });

  for (const { path, heading } of SITE_PAGES.filter((page) => page.bodyClass === 'pp pp-has-bar')) {
    test(`${path} has the honesty line by its booking box, and labels its prices, tax, policies and phone number`, async ({ page }) => {
      // The calendar depends on the date, so the page runs on one pretend day (a Monday).
      const today = '2026-12-07';
      await page.clock.setFixedTime(new Date(`${today}T10:00:00`));
      await page.goto(path);
      const box = page.locator('#book');
      // With the page running the box is the stay planner, and it carries the same labels as the plain rates.
      await expect(box).toHaveAttribute('data-enhanced', '');
      await expect(box.getByRole('heading', { name: `Book ${heading}` })).toBeVisible();
      await expect(box.getByText(HONESTY_LINE, { exact: true })).toBeVisible();
      await expect(box.getByText('Example prices', { exact: true })).toBeVisible();
      await expect(box.getByText('(a sample number)')).toBeVisible();
      // The form works now, and still says it sends nothing.
      await expect(box.getByText('The form works, but it sends nothing and no room is held.')).toBeVisible();
      await expect(box.getByText('This form needs JavaScript, so its button is switched off. It sends nothing.')).toBeHidden();
      await expect(page.getByText('Sample policies', { exact: true })).toBeVisible();

      // The tax is part of the price, so it is on show, labelled as a sample, as soon as there is a price.
      const home = UNITS.find((each) => path === `/stay/${each.id}/`);
      if (!home) throw new Error(`No place for ${path}`);
      let start = '';
      for (let offset = 1; offset < 300 && !start; offset += 1) if (dayFor(home, addDays(today, offset), today).checkIn) start = addDays(today, offset);
      const end = checkOuts(home, start, today)[0] ?? '';
      for (const iso of [start, end]) {
        const day = box.locator(`button[data-iso="${iso}"]`);
        // The month a day is in may be one or two on from the one on show.
        for (let turn = 0; turn < 3 && (await day.count()) === 0; turn += 1) await box.locator('[data-cal-step="1"]').click();
        await day.click();
      }
      await expect(box.locator('[data-price] [data-row="tax"] dt')).toHaveText('Sample tax (10%)');
      await expect(box.locator('[data-price] [data-row="tax"] dt')).toBeVisible();
      await expect(box.locator('[data-price-note]')).toHaveText('Example prices. The cleaning fee is charged once per stay, however long you stay.');
      await expect(box.locator('[data-price-note]')).toBeVisible();
    });
  }
});

test.describe('what a browser may keep', () => {
  test('a photo, a font and a build file are kept for a year, and still carry the security headers', async ({ page, request }) => {
    await page.goto('/');
    const photo = await page.locator('img.pp-hero-img').evaluate((img) => new URL((img as HTMLImageElement).currentSrc).pathname);
    const style = await page.locator('link[rel="stylesheet"]').first().getAttribute('href');
    expect(style).toMatch(/^\/_next\/static\//);
    for (const path of [photo, FONTS[0]!, FONTS[1]!, style!]) {
      const response = await request.get(path);
      expect(response.status(), path).toBe(200);
      expect(response.headers()['cache-control'], path).toBe(KEPT_A_YEAR);
      expect(response.headers()['x-content-type-options'], path).toBe('nosniff');
      expect(response.headers()['x-robots-tag'], path).toBe('noindex');
    }
    expect((await request.get(photo)).headers()['content-type']).toBe('image/webp');
    expect((await request.get(FONTS[0]!)).headers()['content-type']).toBe('font/woff2');
  });

  test('a photo under its old plain name is gone', async ({ request }) => {
    expect((await request.get('/photos/petrel-hero-1600.webp')).status()).toBe(404);
  });
});

test.describe('an address with no page', () => {
  for (const { path, heading, title, bodyClass } of MISSING_PAGES) {
    test(`${path} answers 404 with a page that says so and leads home`, async ({ page }) => {
      const response = await page.goto(path);
      expect(response!.status()).toBe(404);
      await expect(page.locator('h1')).toHaveCount(1);
      await expect(page.locator('h1')).toHaveText(heading);
      await expect(page).toHaveTitle(title);
      await expect(page.locator('body')).toHaveClass(bodyClass);
      await expect(page.locator('meta[name="robots"]').first()).toHaveAttribute('content', 'noindex');
      await expect(page.getByRole('link', { name: 'Go to the home page' })).toHaveAttribute('href', '/');
      await expect(page.getByRole('complementary', { name: 'About this sample site' })).toBeVisible();
      await hydrated(page);
    });
  }
});
