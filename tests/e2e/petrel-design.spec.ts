import { type Locator, type Page, expect, test } from '@playwright/test';
import { UNITS } from '../../src/lib/booking';
import { decodePng } from './png';

// Carried over from the earlier (Astro) site's petrel-design.spec.ts, the look
// that was agreed in its design round: white words on a photo are measured
// against what the browser paints behind them, the two columns of a place's
// page end at about the same height, the message button never sits on the
// booking box on a phone, and the photos stay inside their budgets.
//
// Two things are done differently here, because this site runs under a policy
// that allows no style tag and no fetch of a data: address. The test's own
// styles go in through a stylesheet object made in script, and the picture of
// an element is measured here in the test, not in the page.
//
// The earlier file's last test, the 450 KB first load, is in perf.spec.ts.

const HOME = '/';
const KB = 1024;
// The calendar depends on the date, so every test runs on the same pretend day.
const NOW = new Date('2026-12-07T10:00:00');

const unitPage = (id: string): string => `/stay/${id}/`;

/** Adds styles for a test without a style tag, which the page's policy would block. */
async function addStyles(page: Page, css: string): Promise<void> {
  await page.evaluate((text) => {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(text);
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
  }, css);
}

/** Every photo in the window has arrived, so what is measured is the photo and not the colour behind it. */
async function photosLoaded(page: Page, scope: string): Promise<void> {
  await expect
    .poll(() => page.evaluate((selector) => [...document.querySelectorAll<HTMLImageElement>(`${selector} img`)].every((image) => image.complete && image.naturalWidth > 0), scope))
    .toBe(true);
}

function luminance(r: number, g: number, b: number): number {
  const [x, y, z] = [r, g, b].map((part) => {
    const value = part / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * x + 0.7152 * y + 0.0722 * z;
}

/**
 * The lowest contrast between an element's words and anything painted behind them.
 *
 * The colour of the words is read first. Then the words are made see-through and the
 * element is photographed, so the picture holds the photo and the scrim exactly as the
 * browser laid one over the other. Every pixel of it is compared with the colour of the
 * words. One pixel of bright photo with too little scrim over it is enough to bring the
 * number down.
 */
async function lowestContrast(target: Locator): Promise<{ lowest: number; pixels: number; color: string }> {
  await target.scrollIntoViewIfNeeded();
  const color = await target.evaluate((element) => getComputedStyle(element).color);
  await target.evaluate((element) => element.setAttribute('data-measure', ''));
  const picture = decodePng(await target.screenshot({ animations: 'disabled' }));
  await target.evaluate((element) => element.removeAttribute('data-measure'));
  const channels = (color.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number);
  const words = luminance(channels[0] ?? 0, channels[1] ?? 0, channels[2] ?? 0);
  let lowest = Number.POSITIVE_INFINITY;
  for (let at = 0; at < picture.data.length; at += 4) {
    const behind = luminance(picture.data[at] ?? 0, picture.data[at + 1] ?? 0, picture.data[at + 2] ?? 0);
    const ratio = (Math.max(words, behind) + 0.05) / (Math.min(words, behind) + 0.05);
    if (ratio < lowest) lowest = ratio;
  }
  return { lowest, pixels: picture.data.length / 4, color };
}

/** Hides the words being measured, and the dock, which is fixed to the window and could drift into a picture. */
async function readyToMeasure(page: Page): Promise<void> {
  await addStyles(page, '[data-measure], [data-measure] * { color: transparent !important; text-decoration-color: transparent !important; } .pp-dock { visibility: hidden !important; }');
  // The styles took: the policy did not turn them away.
  await expect(page.locator('.pp-dock')).toHaveCSS('visibility', 'hidden');
}

test.describe('design: white words on a photo', () => {
  test.use({ reducedMotion: 'reduce' });

  test('the name at the top of the home page holds 3 to 1 against the photo, and the small words hold 4.5 to 1', async ({ page }) => {
    await page.goto(HOME);
    await page.evaluate(() => document.fonts.ready);
    await photosLoaded(page, '.pp-hero');
    await readyToMeasure(page);

    // The photo is really there, across the whole window, behind the name.
    const hero = await page.evaluate(() => {
      const image = document.querySelector('.pp-hero-img') as HTMLImageElement;
      const name = (document.querySelector('.pp-hero-name') as HTMLElement).getBoundingClientRect();
      const edge = image.getBoundingClientRect();
      return { width: edge.width, window: document.documentElement.clientWidth, behindName: edge.top <= name.top && edge.bottom >= name.bottom, natural: image.naturalWidth };
    });
    expect(hero.width).toBe(hero.window);
    expect(hero.behindName).toBe(true);
    expect(hero.natural).toBeGreaterThan(0);

    const name = await lowestContrast(page.locator('.pp-hero-name'));
    expect(name.color).toBe('rgb(255, 255, 255)');
    // Large words (WCAG: 24px and up) need 3 to 1.
    expect(Number.parseFloat(await page.locator('.pp-hero-name').evaluate((element) => getComputedStyle(element).fontSize))).toBeGreaterThanOrEqual(24);
    expect(name.pixels).toBeGreaterThan(5000);
    expect(name.lowest, 'the name').toBeGreaterThanOrEqual(3);

    const line = await lowestContrast(page.locator('.pp-hero-line'));
    expect(line.lowest, 'the line under the name').toBeGreaterThanOrEqual(4.5);
  });

  test('the header over the photo holds 4.5 to 1 for every word in it', async ({ page }) => {
    await page.goto(HOME);
    await page.evaluate(() => document.fonts.ready);
    await photosLoaded(page, '.pp-hero');
    await readyToMeasure(page);
    await expect(page.locator('.pp-header')).toHaveCSS('position', 'absolute');

    const words = page.locator('.pp-header .pp-logo > span:not(.pp-sr), .pp-header .pp-logo small, .pp-header .pp-nav-link:visible');
    const total = await words.count();
    expect(total).toBeGreaterThanOrEqual(5);
    for (let index = 0; index < total; index += 1) {
      const word = words.nth(index);
      const measured = await lowestContrast(word);
      expect(measured.lowest, `"${((await word.textContent()) ?? '').trim()}" in the header`).toBeGreaterThanOrEqual(4.5);
    }
  });

  test('the header only lies over a photo on the home page', async ({ page }) => {
    await page.goto('/stay/');
    await expect(page.locator('.pp-header')).toHaveCSS('position', 'static');
    await expect(page.locator('body')).not.toHaveClass(/pp-overlay/);
  });

  test('the words of each photo chapter hold 4.5 to 1 against the photo behind their card', async ({ page }) => {
    await page.goto(HOME);
    await page.evaluate(() => document.fonts.ready);
    await readyToMeasure(page);

    const chapters = page.locator('.pp-chapter');
    await expect(chapters).toHaveCount(2);
    await expect(page.getByRole('heading', { level: 2, name: 'The pool' })).toBeVisible();
    for (const title of ['The sea', 'The way in']) {
      const chapter = chapters.filter({ has: page.getByRole('heading', { level: 2, name: title }) });
      await chapter.scrollIntoViewIfNeeded();
      await expect.poll(() => chapter.locator('img').evaluate((image: HTMLImageElement) => image.complete && image.naturalWidth > 0)).toBe(true);
      // The photo runs the whole width of the window, behind the card.
      const spans = await chapter.evaluate((element) => {
        const image = (element.querySelector('img') as HTMLElement).getBoundingClientRect();
        const card = (element.querySelector('.pp-chapter-card') as HTMLElement).getBoundingClientRect();
        return { full: image.width === document.documentElement.clientWidth, behind: image.top <= card.top && image.bottom >= card.bottom };
      });
      expect(spans).toEqual({ full: true, behind: true });

      const words = chapter.locator('.pp-chapter-card :is(h2, p)');
      const total = await words.count();
      expect(total).toBeGreaterThanOrEqual(2);
      for (let index = 0; index < total; index += 1) {
        const measured = await lowestContrast(words.nth(index));
        expect(measured.color, title).toBe('rgb(255, 255, 255)');
        expect(measured.lowest, `${title}, line ${index + 1}`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  test('the measure itself tells a bare photo from a scrim: white words on the sea photo with no card fail', async ({ page }) => {
    await page.goto(HOME);
    await page.evaluate(() => document.fonts.ready);
    await readyToMeasure(page);
    const chapter = page.locator('.pp-chapter').first();
    await chapter.scrollIntoViewIfNeeded();
    await expect.poll(() => chapter.locator('img').evaluate((image: HTMLImageElement) => image.complete && image.naturalWidth > 0)).toBe(true);
    await addStyles(page, '.pp-chapter-card { background: transparent !important; }');
    const bare = await lowestContrast(chapter.locator('.pp-chapter-card h2'));
    expect(bare.lowest).toBeLessThan(3);
  });
});

test.describe('design: a place page', () => {
  /** Where the left column and the booking box end, and how tall each is. */
  async function columns(page: Page): Promise<{ left: number; box: number; apart: number }> {
    return page.evaluate(() => {
      const left = ((document.querySelector('.pp-unit') as HTMLElement).firstElementChild as HTMLElement).getBoundingClientRect();
      const box = (document.querySelector('#book') as HTMLElement).getBoundingClientRect();
      return { left: left.height, box: box.height, apart: Math.abs(box.bottom - left.bottom) };
    });
  }

  /** Picks the first stay the calendar will take, so the box is at its tallest: the price is on show. */
  async function pickAStay(page: Page): Promise<void> {
    const open = '#book button[data-iso]:not([aria-disabled="true"])';
    for (let turn = 0; turn < 12 && (await page.locator(open).count()) === 0; turn += 1) {
      await page.getByRole('button', { name: 'Next month' }).click();
    }
    await page.locator(open).first().click();
    const checkIn = (await page.locator('#book button[data-role="in"]').getAttribute('data-iso')) ?? '';
    for (let turn = 0; turn < 3; turn += 1) {
      const later = await page.locator(open).evaluateAll((days, from) => days.map((day) => (day as HTMLElement).dataset.iso ?? '').filter((iso) => iso > from), checkIn);
      if (later[0]) {
        await page.locator(`#book button[data-iso="${later[0]}"]`).click();
        break;
      }
      await page.getByRole('button', { name: 'Next month' }).click();
    }
    await expect(page.locator('#book [data-price] > div').last()).toBeVisible();
  }

  for (const home of UNITS) {
    test(`${home.name}: at 1440 the two columns end within 15% of each other, with no dates and with dates picked`, async ({ page }, testInfo) => {
      test.skip(testInfo.project.name !== 'desktop', 'A wide window check.');
      await page.clock.setFixedTime(NOW);
      await page.goto(unitPage(home.id));
      await expect(page.locator('[data-stay-box]')).toHaveAttribute('data-enhanced', '');
      await page.evaluate(() => document.fonts.ready);

      // The photos are in the left column, above the words, and the box is beside them.
      const layout = await page.evaluate(() => {
        const unit = document.querySelector('.pp-unit') as HTMLElement;
        const left = unit.firstElementChild as HTMLElement;
        const gallery = left.querySelector('.pp-gallery');
        const about = left.querySelector('#about-title');
        const box = (document.querySelector('#book') as HTMLElement).getBoundingClientRect();
        const edge = left.getBoundingClientRect();
        return {
          galleryFirst: gallery !== null && about !== null && (gallery.compareDocumentPosition(about) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0,
          sideBySide: box.left >= edge.right && Math.abs(box.top - edge.top) < 4,
          goodToKnow: left.querySelector('#know-title')?.textContent,
          ratesLink: left.querySelector('#know-title')?.closest('section')?.querySelector('a')?.getAttribute('href'),
        };
      });
      expect(layout).toEqual({ galleryFirst: true, sideBySide: true, goodToKnow: 'Good to know', ratesLink: '/rates/' });

      const empty = await columns(page);
      expect(empty.apart / Math.max(empty.left, empty.box), `no dates: ${JSON.stringify(empty)}`).toBeLessThanOrEqual(0.15);
      await pickAStay(page);
      const picked = await columns(page);
      expect(picked.box).toBeGreaterThan(empty.box);
      expect(picked.apart / Math.max(picked.left, picked.box), `dates picked: ${JSON.stringify(picked)}`).toBeLessThanOrEqual(0.15);
    });
  }

  test('the booking box stays beside the text only on a window tall enough to hold all of it', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop', 'A wide window check.');
    await page.clock.setFixedTime(NOW);
    await page.goto(unitPage('almond'));
    await expect(page.locator('[data-stay-box]')).toHaveAttribute('data-enhanced', '');
    const side = page.locator('.pp-unit-side');
    // 900px tall: the box is taller than the window, so it scrolls with the page.
    expect((await page.locator('#book').boundingBox())?.height ?? 0).toBeGreaterThan(900);
    await expect(side).toHaveCSS('position', 'static');
    // A very tall window holds the whole box, and there it stays put.
    await page.setViewportSize({ width: 1440, height: 1700 });
    expect((await page.locator('#book').boundingBox())?.height ?? 0).toBeLessThan(1700);
    await expect(side).toHaveCSS('position', 'sticky');
  });

  test('"The facts" and the name of the booking box are in the serif, and the working parts of the box are not', async ({ page }) => {
    await page.clock.setFixedTime(NOW);
    await page.goto(unitPage('almond'));
    await page.evaluate(() => document.fonts.ready);
    const family = (selector: string): Promise<string> => page.locator(selector).first().evaluate((element) => getComputedStyle(element).fontFamily);
    expect(await family('#facts-title')).toContain('Cormorant Garamond');
    expect(await family('#know-title')).toContain('Cormorant Garamond');
    expect(await family('#book-title')).toContain('Cormorant Garamond');
    for (const selector of ['#book .pp-box-price', '#book [data-cal-title]', '#book .pp-label', '#book label', '#book .pp-btn']) {
      expect(await family(selector), selector).toMatch(/^"?Hanken Grotesk/);
    }
  });
});

test.describe('design: the message button and the booking box on a phone', () => {
  test('390px: on a place page no message button floats over the page, and the one in the page is under the box, outside it', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'mobile', 'A phone check.');
    await page.clock.setFixedTime(NOW);
    await page.goto(unitPage('almond'));
    await expect(page.locator('[data-stay-box]')).toHaveAttribute('data-enhanced', '');

    const floating = page.locator('.pp-dock > .pp-chat');
    const inPage = page.locator('.pp-chat-flow .pp-chat');
    await expect(floating).toBeHidden();
    await expect(inPage.locator('summary')).toBeVisible();
    await expect(inPage.locator('summary')).toHaveText('Message us');
    expect(await page.locator('#book .pp-chat').count()).toBe(0);

    // Down the whole page: the only things fixed to the window are the strip and the booking bar, in one stack at the bottom, and no message button is ever on top of the box.
    const height = await page.evaluate(() => document.documentElement.scrollHeight);
    const trouble: string[] = [];
    for (let top = 0; top < height; top += 400) {
      await page.evaluate((y) => window.scrollTo({ top: y, behavior: 'instant' }), top);
      const found = await page.evaluate(() => {
        const book = (document.querySelector('#book') as HTMLElement).getBoundingClientRect();
        const over: string[] = [];
        for (const summary of document.querySelectorAll<HTMLElement>('.pp-chat summary')) {
          const edge = summary.getBoundingClientRect();
          if (edge.width === 0 || edge.height === 0) continue;
          const apart = edge.bottom <= book.top || edge.top >= book.bottom || edge.right <= book.left || edge.left >= book.right;
          if (!apart) over.push(`a message button at ${Math.round(edge.top)} is on the booking box`);
        }
        const dock = (document.querySelector('.pp-dock') as HTMLElement).getBoundingClientRect();
        const parts = [...document.querySelectorAll<HTMLElement>('.pp-dock > *')].filter((part) => part.getBoundingClientRect().height > 0).map((part) => part.className.split(' ')[0]);
        return { over, parts, dockHeight: Math.round(dock.height) };
      });
      trouble.push(...found.over);
      expect(found.parts.sort()).toEqual(['pp-bar', 'sample-strip']);
      // The strip and the bar: about 130px. A third thing in the stack would make it taller.
      expect(found.dockHeight).toBeLessThan(150);
    }
    expect(trouble).toEqual([]);

    // The button in the page comes after the box, and its note opens in the page, under it.
    const order = await page.evaluate(() => {
      const book = document.querySelector('#book') as HTMLElement;
      const chat = document.querySelector('.pp-chat-flow .pp-chat') as HTMLElement;
      return (book.compareDocumentPosition(chat) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0 && !book.contains(chat);
    });
    expect(order).toBe(true);
    await inPage.locator('summary').scrollIntoViewIfNeeded();
    await inPage.locator('summary').tap();
    const note = inPage.locator('.pp-chat-note');
    await expect(note).toBeVisible();
    const placed = await page.evaluate(() => {
      const book = (document.querySelector('#book') as HTMLElement).getBoundingClientRect();
      const text = (document.querySelector('.pp-chat-flow .pp-chat-note') as HTMLElement).getBoundingClientRect();
      const button = (document.querySelector('.pp-chat-flow summary') as HTMLElement).getBoundingClientRect();
      return { underBox: button.top >= book.bottom, noteUnderButton: text.top >= button.bottom, sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth };
    });
    expect(placed).toEqual({ underBox: true, noteUnderButton: true, sideways: 0 });
  });

  test('where there is no booking bar, and on wide windows, the message button floats as before', async ({ page }, testInfo) => {
    const mobile = testInfo.project.name === 'mobile';
    await page.goto(HOME);
    await expect(page.locator('.pp-dock > .pp-chat summary')).toBeVisible();
    await expect(page.locator('.pp-chat-flow')).toHaveCount(0);
    await page.clock.setFixedTime(NOW);
    await page.goto(unitPage('almond'));
    if (mobile) return;
    await expect(page.locator('.pp-dock > .pp-chat summary')).toBeVisible();
    await expect(page.locator('.pp-chat-flow')).toBeHidden();
  });
});

test.describe('design: photo budgets', () => {
  /** How big a file is on the wire. Photos are sent as they are stored, so the stored size is the wire size. */
  async function sizeOf(page: Page, url: string): Promise<number> {
    const response = await page.request.get(url);
    expect(response.ok(), url).toBe(true);
    return (await response.body()).length;
  }

  test('the photo at the top of the home page: at most 150 KB on a phone, at most 280 KB for the 1600 cut', async ({ page }, testInfo) => {
    const mobile = testInfo.project.name === 'mobile';
    await page.goto(HOME);
    await photosLoaded(page, '.pp-hero');
    const hero = await page.locator('.pp-hero-img').evaluate((image: HTMLImageElement) => {
      // The width the file was cut to is written beside it in the list the browser chose from.
      const lists = [image, ...(image.parentElement?.querySelectorAll('source') ?? [])].map((element) => element.getAttribute('srcset') ?? '');
      const chosen = lists
        .flatMap((list) => list.split(','))
        .map((part) => part.trim().split(/\s+/))
        .find(([url]) => url !== undefined && image.currentSrc.endsWith(url));
      return { url: image.currentSrc, cut: Number.parseInt(chosen?.[1] ?? '', 10), loading: image.loading, priority: image.getAttribute('fetchpriority') };
    });
    expect(hero.loading).toBe('eager');
    expect(hero.priority).toBe('high');
    const bytes = await sizeOf(page, hero.url);
    if (mobile) {
      // The tall pool photo, 800 wide.
      expect(hero.url).toContain('petrel-pool');
      expect(hero.cut).toBe(800);
      expect(bytes, `${hero.url} is ${Math.round(bytes / KB)} KB`).toBeLessThanOrEqual(150 * KB);
    } else {
      // The long villa photo, in its 1600 cut.
      expect(hero.url).toContain('petrel-hero');
      expect(hero.cut).toBe(1600);
      expect(bytes, `${hero.url} is ${Math.round(bytes / KB)} KB`).toBeLessThanOrEqual(280 * KB);
    }
  });

  test('every other photo file on every page is at most 180 KB, and only the full-width photos have a 1600 cut', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop', 'The files are the same on every window size.');
    const pages = [HOME, '/stay/', ...UNITS.map((home) => unitPage(home.id)), '/rates/', '/location/'];
    const files = new Map<string, number>();
    for (const path of pages) {
      await page.goto(path);
      const urls = await page.evaluate(() => {
        const found = new Set<string>();
        const add = (list: string | null): void => {
          for (const part of (list ?? '').split(',')) {
            const [url, width] = part.trim().split(/\s+/);
            if (url) found.add(`${new URL(url, location.href).pathname} ${width ?? ''}`);
          }
        };
        for (const element of document.querySelectorAll('img, source')) {
          add(element.getAttribute('srcset'));
          add(element.getAttribute('src'));
        }
        // The big file each gallery photo opens.
        for (const link of document.querySelectorAll('a[data-shot]')) add(link.getAttribute('href'));
        return [...found];
      });
      for (const entry of urls) {
        const [url, width] = entry.split(' ');
        if (!url) continue;
        const known = files.get(url) ?? 0;
        files.set(url, Math.max(known, Number.parseInt(width ?? '', 10) || 0));
      }
    }
    expect(files.size).toBeGreaterThan(60);

    // A photo file is named petrel-<photo>-<width>.<tag>.webp on this site.
    const photoOf = (url: string): string => /\/petrel-([a-z0-9-]+)-\d+\.[0-9a-f]{8}\.webp$/.exec(url)?.[1] ?? url;
    const over: string[] = [];
    const wide: string[] = [];
    for (const [url, width] of files) {
      const bytes = await sizeOf(page, url);
      const top = photoOf(url) === 'hero' && width === 1600;
      if (width === 1600) wide.push(photoOf(url));
      if (bytes > (top ? 280 : 180) * KB) over.push(`${url} is ${Math.round(bytes / KB)} KB`);
    }
    expect(over).toEqual([]);
    expect(wide.sort()).toEqual(['hero', 'sea', 'way']);
  });
});
