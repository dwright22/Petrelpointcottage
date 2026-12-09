import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { wireSizes } from '../../scripts/wire-size.mjs';

// The first-load budget: a phone downloads at most 450 KB for the home page
// before any scrolling. Counted in compressed bytes (scripts/wire-size.mjs):
// pages, styles and scripts as a host sends them with gzip, photos and fonts
// as they are. The local server does not compress, so each file the page asked
// for is read from out/ and sized here.
//
// Two numbers come out. The first leaves out the photos marked to wait until
// they are near (loading="lazy"). The second adds the ones the browser chose
// to fetch early anyway, which depends on the browser and the connection it
// thinks it has, not on the page.

const KB = 1024;
const OUT = join(process.cwd(), 'out');
const BUDGET = 450 * KB;

interface Loaded {
  name: string;
  kind: string;
  lazy: boolean;
  bytes: Buffer;
}

const total = (files: Loaded[]) => wireSizes(files.map(({ name, bytes }) => ({ name, bytes }))).total;
const kb = (bytes: number): string => `${(bytes / KB).toFixed(1)} KB`;

/** Every file a phone downloads for the home page before any scrolling, and the photo at the top. */
async function firstLoad(page: Page, context: BrowserContext): Promise<{ files: Loaded[]; top: string }> {
  const wire = await context.newCDPSession(page);
  await wire.send('Network.enable');
  // No cache, so every file is asked for and counted.
  await wire.send('Network.setCacheDisabled', { cacheDisabled: true });
  const asked = new Map<string, { path: string; kind: string }>();
  const finished: { path: string; kind: string }[] = [];
  wire.on('Network.responseReceived', (event) => {
    // Only what comes over the wire is counted. A data: address is not downloaded: the browser draws the
    // small calendar icon in a date field from one of its own, and the home page now has two date fields.
    if (!/^https?:/.test(event.response.url)) return;
    asked.set(event.requestId, { path: new URL(event.response.url).pathname, kind: event.type });
  });
  wire.on('Network.loadingFinished', (event) => {
    const file = asked.get(event.requestId);
    if (file) finished.push(file);
  });

  await page.goto('/', { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(500);
  expect(await page.evaluate(() => window.scrollY)).toBe(0);

  const lazy = new Set(
    await page
      .locator('img[loading="lazy"]')
      .evaluateAll((imgs) => (imgs as HTMLImageElement[]).filter((img) => img.currentSrc !== '').map((img) => new URL(img.currentSrc).pathname)),
  );
  const top = await page.locator('img.pp-hero-img').evaluate((img) => new URL((img as HTMLImageElement).currentSrc).pathname);
  const files = finished.map(({ path, kind }) => {
    const name = path.endsWith('/') ? `${path}index.html` : path;
    return { name, kind, lazy: lazy.has(path), bytes: readFileSync(join(OUT, name)) };
  });
  return { files, top };
}

test.describe('first load', () => {
  test('a phone loads the home page in at most 450 KB before any scrolling, not counting the photos that wait', async ({ page, context }, testInfo) => {
    test.skip(testInfo.project.name !== 'mobile', 'A phone budget.');
    const { files, top } = await firstLoad(page, context);
    // Each file once: nothing is fetched twice on a first load.
    expect(new Set(files.map((file) => file.name)).size).toBe(files.length);

    const first = total(files.filter((file) => !file.lazy));
    const withLazy = total(files);
    const kinds = [...new Set(files.map((file) => file.kind))].map((kind) => `${kind} ${kb(total(files.filter((file) => file.kind === kind && !file.lazy)).gzip)}`);
    const line =
      `home first load on a phone, before scrolling: ${kb(first.gzip)} gzip (${kb(first.brotli)} brotli, ${kb(first.raw)} stored) without the photos that wait; ` +
      `${kb(withLazy.gzip)} gzip (${kb(withLazy.brotli)} brotli, ${kb(withLazy.raw)} stored) with the ${files.filter((file) => file.lazy).length} of them the browser fetched early. ` +
      `By kind, gzip, without the photos that wait: ${kinds.join(', ')}. ${files.length} files.`;
    testInfo.annotations.push({ type: 'first-load', description: line });
    console.log(line);

    expect(first.gzip, line).toBeLessThanOrEqual(BUDGET);
    expect(first.gzip, line).toBeGreaterThan(100 * KB);

    // Both fonts and the photo at the top are in that number, and the phone got the tall pool photo, not the wide villa.
    const names = files.filter((file) => !file.lazy).map((file) => file.name);
    expect(names.filter((name) => name.endsWith('.woff2')).sort()).toEqual([
      '/fonts/cormorant-garamond/CormorantGaramond-Variable.woff2',
      '/fonts/hanken-grotesk/HankenGrotesk-Variable.woff2',
    ]);
    expect(top).toMatch(/^\/photos\/petrel-pool-\d+\.[0-9a-f]{8}\.webp$/);
    expect(names).toContain(top);
    expect(files.filter((file) => file.name.includes('petrel-hero-'))).toEqual([]);
    // The page itself, one stylesheet, scripts only from the build, and no photo but the one at the top.
    expect(names.filter((name) => name.endsWith('.html'))).toEqual(['/index.html']);
    expect(names.filter((name) => name.endsWith('.css'))).toHaveLength(1);
    for (const name of names.filter((each) => each.endsWith('.js'))) expect(name).toMatch(/^\/_next\/static\//);
    expect(names.filter((name) => name.endsWith('.webp'))).toEqual([top]);
  });

  test('counted with the photos the browser fetches early, the same load is inside 450 KB', async ({ page, context }, testInfo) => {
    test.skip(testInfo.project.name !== 'mobile', 'A phone budget.');
    // Not met today, and marked so: this test is expected to fail, and Playwright
    // will say so the day it starts passing. In the test browser four waiting
    // photos (about 157 KB) are fetched before any scrolling, which takes the
    // load over 450 KB now that the page carries the React and Next.js scripts
    // (about 137 KB gzip). Whether the budget counts those photos, or is
    // raised, is the owner's decision (risk R2 in the project pack).
    test.fail();
    const { files } = await firstLoad(page, context);
    const withLazy = total(files);
    expect(withLazy.gzip, `${kb(withLazy.gzip)} gzip with the photos fetched early`).toBeLessThanOrEqual(BUDGET);
  });
});
