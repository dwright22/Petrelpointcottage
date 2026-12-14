import { expect, test } from '@playwright/test';
import { SITE_PAGES } from './helpers';

// Carried over from the earlier (Astro) site's petrel.spec.ts: the keyboard
// focus is never under the things fixed to the bottom of the window, and the
// photo viewer.

// The strip, the phone booking bar and the message button are fixed to the bottom of the
// window (.pp-dock). A control that takes the keyboard focus must be brought up clear of them.
test.describe('the keyboard focus is never under the bottom of the window', () => {
  // The calm version scrolls at once, so each stop is measured where it ends up.
  test.use({ reducedMotion: 'reduce' });

  for (const { path } of SITE_PAGES) {
    test(`${path} Tab through the whole page: no stop is covered by the strip, the booking bar or the message button`, async ({ page }) => {
      await page.clock.setFixedTime(new Date('2026-12-07T10:00:00'));
      await page.goto(path);
      await page.waitForLoadState('networkidle');
      await page.evaluate(() => document.fonts.ready);

      const covered: string[] = [];
      const seen: string[] = [];
      let inFooter = 0;
      for (let stop = 0; stop < 200; stop += 1) {
        await page.keyboard.press('Tab');
        const info = await page.evaluate(() => {
          const element = document.activeElement as HTMLElement | null;
          if (!element || element === document.body) return null;
          const name = `${element.tagName} "${(element.getAttribute('aria-label') ?? element.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 40)}"`;
          const dock = document.querySelector('.pp-dock');
          // The dock's own controls and the skip link are fixed in place and sit on top.
          const fixed = dock?.contains(element) === true || element.classList.contains('pp-skip');
          const rect = element.getBoundingClientRect();
          // The focus ring is 3px wide and 3px off the control, and it must show too.
          const ring = 6;
          const under: string[] = [];
          if (!fixed) {
            for (const part of dock?.querySelectorAll<HTMLElement>(':scope > .sample-strip, :scope > .pp-bar, :scope > .pp-chat > summary') ?? []) {
              const edge = part.getBoundingClientRect();
              if (edge.width === 0 || edge.height === 0) continue;
              const apart = rect.bottom + ring <= edge.top || rect.top - ring >= edge.bottom || rect.right + ring <= edge.left || rect.left - ring >= edge.right;
              if (!apart) under.push(part.className || part.tagName);
            }
            if (rect.bottom > window.innerHeight || rect.top < 0) under.push('off the window');
          }
          return { name, fixed, under, footer: element.closest('.pp-footer') !== null, dock: dock?.contains(element) === true };
        });
        if (!info) break;
        // The walk is over once the focus comes round to the skip link again.
        if (stop > 0 && info.name === seen[0]) break;
        seen.push(info.name);
        if (info.footer) inFooter += 1;
        if (info.under.length > 0) covered.push(`${info.name} is under ${info.under.join(', ')}`);
      }

      expect(covered).toEqual([]);
      // The walk went the whole way: past the page, through the footer.
      expect(seen.length).toBeGreaterThan(10);
      expect(inFooter).toBeGreaterThan(3);
    });
  }
});

test.describe('the photo viewer', () => {
  const ALMOND = '/stay/almond/';
  /** The script writes the whole address of a file, the page writes its path: match the end. */
  const endsWith = (path: string): RegExp => new RegExp(`${path.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`);

  // The viewer that opens a photo big inside the page is not built yet on this site
  // (src/components/Gallery.tsx: "built on this markup in a later slice"). The three
  // tests below are the earlier site's, kept whole and marked as not yet runnable, so
  // they are the bar the viewer has to clear when it is built. Until then a photo is a
  // plain link to its big file, which the test after them checks.
  const NOT_BUILT = 'The photo viewer is not built on this site yet (known gap after N4).';

  test('a photo opens big in the page, Next moves on, and Escape shuts it and gives the focus back', async ({ page }) => {
    test.fixme(true, NOT_BUILT);
    await page.goto(ALMOND);
    const shots = page.locator('a[data-shot]');
    const total = await shots.count();
    expect(total).toBeGreaterThan(2);
    await shots.first().click();
    const viewer = page.locator('dialog[data-viewer]');
    await expect(viewer).toHaveAttribute('open', '');
    const photo = viewer.locator('img');
    await expect(photo).toHaveAttribute('src', endsWith((await shots.first().getAttribute('href')) ?? ''));
    await expect(photo).toHaveAttribute('width', (await shots.first().getAttribute('data-width')) ?? '');
    await expect(viewer.locator('[data-viewer-count]')).toHaveText(`Photo 1 of ${total}`);
    await viewer.getByRole('button', { name: 'Next' }).click();
    await expect(viewer.locator('[data-viewer-count]')).toHaveText(`Photo 2 of ${total}`);
    await expect(photo).toHaveAttribute('src', endsWith((await shots.nth(1).getAttribute('href')) ?? ''));
    await page.keyboard.press('Escape');
    await expect(viewer).not.toHaveAttribute('open', '');
    await expect(shots.first()).toBeFocused();
  });

  test('a photo that will not load says so with a link to the file, and the next photo still shows', async ({ page }) => {
    test.fixme(true, NOT_BUILT);
    await page.goto(ALMOND);
    const shots = page.locator('a[data-shot]');
    const first = (await shots.first().getAttribute('href')) ?? '';
    await page.route(`**${first}`, (route) => route.abort());
    await shots.first().click();
    const viewer = page.locator('dialog[data-viewer]');
    await expect(viewer.getByText('This photo did not load.')).toBeVisible();
    await expect(viewer.getByRole('link', { name: 'Open the photo file' })).toHaveAttribute('href', endsWith(first));
    await expect(viewer.locator('img')).toHaveCount(0);
    await viewer.getByRole('button', { name: 'Next' }).click();
    await expect(viewer.getByText('This photo did not load.')).toHaveCount(0);
    await expect(viewer.locator('img')).toHaveAttribute('src', endsWith((await shots.nth(1).getAttribute('href')) ?? ''));
    await expect.poll(() => viewer.locator('img').evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0);
  });

  test('a photo with no size written on its link is shown without a size of nothing', async ({ page }) => {
    test.fixme(true, NOT_BUILT);
    await page.goto(ALMOND);
    const shots = page.locator('a[data-shot]');
    await shots.first().evaluate((link) => {
      link.removeAttribute('data-width');
      link.removeAttribute('data-height');
    });
    await shots.first().click();
    const photo = page.locator('dialog[data-viewer] img');
    await expect(photo).toBeVisible();
    expect(await photo.evaluate((image) => [image.getAttribute('width'), image.getAttribute('height')])).toEqual([null, null]);
    expect((await photo.boundingBox())?.height ?? 0).toBeGreaterThan(50);
  });

  test('until the viewer is built, every photo of a place is a plain link that opens its big file, and carries what the viewer will need', async ({ page }) => {
    await page.goto(ALMOND);
    await expect(page.locator('dialog')).toHaveCount(0);
    const shots = page.locator('a[data-shot]');
    const total = await shots.count();
    expect(total).toBeGreaterThan(2);
    for (let index = 0; index < total; index += 1) {
      const shot = shots.nth(index);
      await expect(shot).toHaveAttribute('href', /^\/photos\/petrel-[a-z0-9-]+-\d+\.[0-9a-f]{8}\.webp$/);
      await expect(shot).toHaveAttribute('data-width', /^\d+$/);
      await expect(shot).toHaveAttribute('data-height', /^\d+$/);
      expect(((await shot.getAttribute('data-alt')) ?? '').length).toBeGreaterThan(20);
      expect(((await shot.getAttribute('data-space')) ?? '').length).toBeGreaterThan(2);
    }
    const href = (await shots.first().getAttribute('href')) ?? '';
    await shots.first().click();
    await expect(page).toHaveURL(endsWith(href));
    expect(await page.evaluate(() => document.contentType)).toBe('image/webp');
  });
});
