import { type BrowserContext, type Locator, type Page, expect, test } from '@playwright/test';
import { type Stay, type Unit, addDays, checkOuts, dateLabel, dayFor, moneyLabel, priceStay, unit } from '../../src/lib/booking';
import { confirmation, findStays, monthLabel, monthOf } from '../../src/lib/planner';
import { hydrated, watch } from './helpers';

// Two things only a whole visit can show.
//
// The site sends nothing: from the first page to the sample confirmation, and
// on through a second place, every request the browser makes is a GET to this
// site. Not one request to another site, and nothing posted anywhere.
//
// A move between pages that keeps the same document (the site's own router
// swaps the page) starts every planner again from nothing. What was picked on
// the page before does not come along.

// The calendar depends on the date, so every test runs on the same pretend day (a Monday).
const TODAY = '2026-12-07';
const NOW = new Date('2026-12-07T10:00:00');

const place = (id: string): Unit => {
  const found = unit(id);
  if (!found) throw new Error(id);
  return found;
};

/** The first date after today a stay in this place can start on. */
function firstStart(home: Unit): string {
  for (let offset = 1; offset < 300; offset += 1) {
    const iso = addDays(TODAY, offset);
    if (dayFor(home, iso, TODAY).checkIn) return iso;
  }
  throw new Error(`Nowhere to start for ${home.id}`);
}

const box = (page: Page): Locator => page.locator('#book');
const day = (page: Page, iso: string): Locator => page.locator(`#book button[data-iso="${iso}"]`);
const bar = (page: Page): Locator => page.locator('[data-stay-bar]');
const priceRows = (page: Page): Locator => page.locator('#book [data-price] > div');

/** A press with the mouse, or a tap on the phone project. */
async function press(target: Locator): Promise<void> {
  await target.scrollIntoViewIfNeeded();
  if (test.info().project.name === 'mobile') await target.tap();
  else await target.click();
}

async function pickDay(page: Page, iso: string): Promise<void> {
  const want = monthLabel(monthOf(iso));
  const title = page.locator('#book [data-cal-title]');
  for (let turn = 0; turn < 14 && ((await title.textContent()) ?? '') !== want; turn += 1) {
    const back = new Date(`1 ${(await title.textContent()) ?? ''}`).getTime() > new Date(`1 ${want}`).getTime();
    await press(page.locator(`#book [data-cal-step="${back ? '-1' : '1'}"]`));
  }
  await press(day(page, iso));
}

/** Lets the page finish fetching its own files before a link takes the browser to a new document. */
const settled = (page: Page): Promise<void> => page.waitForLoadState('networkidle');

/** Marks the document, so a later look can tell whether a move loaded a new one. */
const mark = (page: Page): Promise<unknown> => page.evaluate(() => Object.assign(window, { __sameDocument: true }));
const sameDocument = (page: Page): Promise<boolean> => page.evaluate(() => '__sameDocument' in window);

interface Asked {
  method: string;
  url: string;
  kind: string;
  body: boolean;
}

/** Every request anything in this browser makes, from before the first page is asked for. */
function everyRequest(context: BrowserContext, page: Page): { asked: Asked[]; sockets: string[]; cutShort: string[]; refused: string[] } {
  const asked: Asked[] = [];
  const sockets: string[] = [];
  // A request that did not finish, with the browser's reason, and the page it was made from.
  const cutShort: string[] = [];
  // A request the site answered with an error. The page itself is never one of these here.
  const refused: string[] = [];
  context.on('requestfailed', (request) => cutShort.push(`${request.failure()?.errorText ?? 'no reason given'} ${request.resourceType()} ${new URL(request.url()).pathname}`));
  context.on('response', (response) => {
    if (response.status() >= 400) refused.push(`${response.status()} ${response.url()}`);
  });
  context.on('request', (request) => asked.push({ method: request.method(), url: request.url(), kind: request.resourceType(), body: request.postData() !== null }));
  page.on('websocket', (socket) => sockets.push(socket.url()));
  return { asked, sockets, cutShort, refused };
}

test.describe('a whole booking sends nothing', () => {
  test('from the home page to a sample confirmation, and on to a second place: every request is a GET to this site', async ({ page, context, baseURL }) => {
    const { asked, sockets, cutShort, refused } = everyRequest(context, page);
    const seen = await watch(page);
    // The page is told to say so if it ever tries to hand anything to the browser to send later.
    await page.addInitScript(() => {
      const tried: string[] = [];
      Object.defineProperty(window, '__beacons', { value: tried });
      const beacon = navigator.sendBeacon?.bind(navigator);
      if (beacon) navigator.sendBeacon = (url, data) => (tried.push(String(url)), beacon(url, data));
    });
    await page.clock.setFixedTime(NOW);

    // 1. The home page: which places are free for these dates?
    await page.goto('/');
    const finder = page.locator('[data-stay-finder]');
    await expect(finder).toHaveAttribute('data-enhanced', '');
    const almond = place('almond');
    const start = firstStart(almond);
    const end = addDays(start, 3);
    await finder.getByLabel('Check-in').fill(start);
    await finder.getByLabel('Check-out').fill(end);
    await press(finder.getByRole('button', { name: 'More guests' }));
    const stay: Stay = { unit: null, checkIn: start, checkOut: end, guests: 3 };
    const free = findStays(stay, TODAY).rows.find((row) => row.state === 'free');
    if (!free) throw new Error('No place is free for the dates the test picked');
    await expect(finder.locator(`a[data-unit="${free.unit.id}"]`)).toHaveAttribute('data-state', 'free');

    // 2. On to a free place, with the dates and the guests filled in.
    await settled(page);
    await press(finder.locator(`a[data-unit="${free.unit.id}"]`));
    await expect(page).toHaveURL(new RegExp(`/stay/${free.unit.id}/\\?u=${free.unit.id}&in=${start}&out=${end}&g=3$`));
    await expect(page.locator('[data-stay-box]')).toHaveAttribute('data-enhanced', '');
    await hydrated(page);
    const price = priceStay(free.unit, start, end);
    await expect(priceRows(page).last().locator('dd')).toHaveText(moneyLabel(price.totalCents));

    // 3. Change of mind: clear the dates, pick others, one guest fewer.
    await press(box(page).getByRole('button', { name: 'Clear dates' }));
    const second = firstStart(free.unit);
    const secondEnd = checkOuts(free.unit, second, TODAY)[0] ?? '';
    await pickDay(page, second);
    await pickDay(page, secondEnd);
    await press(box(page).getByRole('button', { name: 'Fewer guests' }));
    const repriced = priceStay(free.unit, second, secondEnd);
    await expect(priceRows(page).last().locator('dd')).toHaveText(moneyLabel(repriced.totalCents));

    // 4. The request: a try with nothing filled in, then a name and an email, then the sample confirmation.
    const send = box(page).getByRole('button', { name: 'Send booking request' });
    await press(send);
    await expect(box(page).locator('[data-form-error]')).toHaveText('Check your name and email.');
    await box(page).getByLabel('Your name').fill('Ada Lovelace');
    await box(page).getByLabel('Email').fill('ada.lovelace@example.com');
    await box(page).getByLabel('Email').press('Enter');
    const done = box(page).locator('[data-done]');
    await expect(done).toBeVisible();
    await expect(done.locator('[data-done-text]')).toHaveText(confirmation(repriced, 2, 'Ada Lovelace'));
    await expect(done).toContainText('This is a sample site, so nothing was sent, no room is held and no card was asked for.');

    // 5. The message button, which on a real site would open WhatsApp. Here it opens a note.
    await press(page.locator('.pp-chat > summary:visible').first());
    await expect(page.locator('.pp-chat[open] .pp-chat-note:visible')).toContainText('Here it sends nothing.');

    // 6. Another stay, then across to the rates page and back to the list of places.
    await press(done.getByRole('button', { name: 'Plan another stay' }));
    await expect(box(page).locator('[data-stay-in]')).toHaveText('Not picked yet');
    await settled(page);
    await press(box(page).getByRole('link', { name: 'Rates and policies' }));
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Rates and policies');
    await hydrated(page);
    await settled(page);
    await page.getByRole('navigation', { name: 'Footer' }).getByRole('link', { name: 'Stay', exact: true }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Places to stay');
    await expect(page.locator('[data-stay-finder]')).toHaveAttribute('data-enhanced', '');
    await settled(page);

    // 7. A second place, booked on a phone through the bar and on a wide window through the box.
    await page.getByRole('link', { name: 'See Garden Room 1' }).click();
    await expect(page.locator('[data-stay-box]')).toHaveAttribute('data-enhanced', '');
    const garden = place('garden-1');
    const gardenStart = firstStart(garden);
    const gardenEnd = checkOuts(garden, gardenStart, TODAY)[0] ?? '';
    await pickDay(page, gardenStart);
    await pickDay(page, gardenEnd);
    if (test.info().project.name === 'mobile') await bar(page).locator('[data-bar-go]').tap();
    await box(page).getByLabel('Your name').fill('Grace Hopper');
    await box(page).getByLabel('Email').fill('grace.hopper@example.com');
    await press(send);
    await expect(box(page).locator('[data-done-text]')).toHaveText(confirmation(priceStay(garden, gardenStart, gardenEnd), 2, 'Grace Hopper'));
    await page.waitForLoadState('networkidle');

    // Everything the browser asked for, from the first page on.
    const origin = new URL(baseURL!).origin;
    expect(asked.length).toBeGreaterThan(40);
    // Four pages were loaded whole: home, the first place, Rates, the second place. The list of places came through the router.
    expect(asked.filter((each) => each.kind === 'document').map((each) => new URL(each.url).pathname)).toEqual(['/', `/stay/${free.unit.id}/`, '/rates/', '/stay/garden-1/']);
    expect(asked.filter((each) => each.kind === 'fetch').length).toBeGreaterThan(0);
    // Nothing went to another site.
    expect(asked.filter((each) => !each.url.startsWith(`${origin}/`)).map((each) => `${each.method} ${each.url}`)).toEqual([]);
    // Nothing was posted, put or deleted, and no request carried a body.
    expect(asked.filter((each) => each.method !== 'GET' || each.body).map((each) => `${each.method} ${each.url}`)).toEqual([]);
    // No socket was opened and nothing was handed to the browser to send later.
    expect(sockets).toEqual([]);
    expect(await page.evaluate(() => (window as unknown as { __beacons: string[] }).__beacons)).toEqual([]);
    // What was typed into the form is in no address that was asked for.
    expect(asked.filter((each) => /ada|lovelace|grace|hopper|example\.com/i.test(decodeURIComponent(each.url))).map((each) => each.url)).toEqual([]);
    // Every kind of request is one a static page makes for itself. A "fetch" is the router reading the next page's data from this site.
    expect([...new Set(asked.map((each) => each.kind))].sort().filter((kind) => !['document', 'fetch', 'font', 'image', 'script', 'stylesheet'].includes(kind))).toEqual([]);
    // The policy was never tested: nothing was blocked, so nothing was tried.
    expect(await seen.violations()).toEqual([]);
    expect(refused).toEqual([]);
    // A link from one part of the site to another (home, the plain pages, the place pages) is followed in two
    // steps: the router starts to fetch the next page's data and script, finds the page belongs to another
    // layout, and loads the whole document. Now and then that leaves the first fetch of the script unfinished.
    // That is the one kind of unfinished request allowed here: this site's own script or page data, dropped by the browser.
    expect(cutShort.filter((each) => !/^net::ERR_ABORTED (?:script \/_next\/static\/\S+\.js|fetch \/\S*\.txt)$/.test(each))).toEqual([]);
    expect(seen.errors).toEqual([]);
    // And the browser kept nothing: no cookie, and nothing in its stores.
    expect(await context.cookies()).toEqual([]);
    expect(await page.evaluate(() => [window.localStorage.length, window.sessionStorage.length])).toEqual([0, 0]);
  });
});

test.describe('moving between pages without a new document starts the planner again', () => {
  test('a place to its twin, mid-request: the dates, the guests, the fields, the errors and the phone bar all start again', async ({ page }) => {
    const seen = await watch(page);
    await page.clock.setFixedTime(NOW);
    await page.goto('/stay/studio-1/');
    await expect(page.locator('[data-stay-box]')).toHaveAttribute('data-enhanced', '');
    const studio = place('studio-1');
    const start = firstStart(studio);
    const end = checkOuts(studio, start, TODAY)[0] ?? '';
    await pickDay(page, start);
    await pickDay(page, end);
    await press(box(page).getByRole('button', { name: 'Fewer guests' }));
    await box(page).getByLabel('Your name').fill('Ada');
    await press(box(page).getByRole('button', { name: 'Send booking request' }));
    await expect(box(page).getByLabel('Email')).toHaveAttribute('aria-invalid', 'true');
    await expect(bar(page).locator('[data-bar-main]')).toHaveText(`Total ${moneyLabel(priceStay(studio, start, end).totalCents)}`);
    await expect(page).toHaveURL(new RegExp(`\\?u=studio-1&in=${start}&out=${end}&g=1$`));
    await mark(page);

    await page.getByRole('link', { name: 'See Sea View Studio 2' }).click();
    await expect(page).toHaveURL(/\/stay\/studio-2\/$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Sea View Studio 2');
    expect(await sameDocument(page)).toBe(true);

    // The planner is the second place's, and it is as a visitor first finds it.
    await expect(page.locator('[data-stay-box]')).toHaveAttribute('data-unit', 'studio-2');
    await expect(page.locator('[data-stay-box]')).toHaveAttribute('data-enhanced', '');
    await expect(box(page).getByRole('heading', { name: 'Book Sea View Studio 2' })).toBeVisible();
    await expect(box(page).locator('[data-stay-in]')).toHaveText('Not picked yet');
    await expect(box(page).locator('[data-stay-out]')).toHaveText('Not picked yet');
    await expect(box(page).locator('[data-guests]')).toHaveText('2');
    await expect(box(page).locator('[data-cal-title]')).toHaveText('December 2026');
    await expect(box(page).locator('[data-role]')).toHaveCount(0);
    await expect(box(page).locator('[data-price]')).toBeHidden();
    await expect(box(page).locator('[data-price-empty]')).toBeVisible();
    await expect(box(page).getByRole('button', { name: 'Clear dates' })).toBeHidden();
    await expect(box(page).locator('[data-stay-notice]')).toBeHidden();
    await expect(box(page).getByLabel('Your name')).toHaveValue('');
    await expect(box(page).getByLabel('Email')).toHaveValue('');
    await expect(box(page).getByLabel('Email')).not.toHaveAttribute('aria-invalid', 'true');
    await expect(box(page).locator('[data-form-error]')).toHaveText('');
    await expect(box(page).locator('#pp-email-error')).toHaveText('');
    await expect(box(page).locator('[data-done]')).toBeHidden();
    await expect(box(page).locator('[data-share-note]')).toBeVisible();
    await expect(box(page).locator('[data-live]')).toHaveText('');
    // The bar is in the dock, outside the box, and starts again too.
    const twin = place('studio-2');
    await expect(bar(page).locator('[data-bar-main]')).toHaveText(`From ${moneyLabel(Math.min(twin.rate.low, twin.rate.high))} a night`);
    await expect(bar(page).locator('[data-bar-go]')).toHaveText('Pick dates');
    // Nothing of the first stay is written into the second page's address a moment later.
    await page.waitForTimeout(300);
    await expect(page).toHaveURL(/\/stay\/studio-2\/$/);

    // The second place plans a stay of its own.
    const twinStart = firstStart(twin);
    await pickDay(page, twinStart);
    await expect(page).toHaveURL(new RegExp(`\\?u=studio-2&in=${twinStart}&g=2$`));

    // Back is the first place, at the address that was left, and the planner reads the stay from that address: it is a link like any other.
    await page.goBack();
    await expect(page).toHaveURL(new RegExp(`/stay/studio-1/\\?u=studio-1&in=${start}&out=${end}&g=1$`));
    await expect(page.locator('[data-stay-box]')).toHaveAttribute('data-unit', 'studio-1');
    await expect(page.locator('[data-stay-box]')).toHaveAttribute('data-enhanced', '');
    await expect(box(page).locator('[data-stay-in]')).toHaveText(dateLabel(start));
    await expect(box(page).locator('[data-stay-out]')).toHaveText(dateLabel(end));
    await expect(box(page).locator('[data-guests]')).toHaveText('1');
    await expect(priceRows(page).last().locator('dd')).toHaveText(moneyLabel(priceStay(studio, start, end).totalCents));
    // What was typed and the complaint about it were never in the address, so they are gone.
    await expect(box(page).getByLabel('Your name')).toHaveValue('');
    await expect(box(page).getByLabel('Email')).not.toHaveAttribute('aria-invalid', 'true');

    expect(seen.errors).toEqual([]);
    expect(await seen.violations()).toEqual([]);
  });

  test('a sample confirmation does not follow the visitor to the twin place', async ({ page }) => {
    await page.clock.setFixedTime(NOW);
    await page.goto('/stay/garden-2/');
    await expect(page.locator('[data-stay-box]')).toHaveAttribute('data-enhanced', '');
    const garden = place('garden-2');
    const start = firstStart(garden);
    await pickDay(page, start);
    await pickDay(page, checkOuts(garden, start, TODAY)[0] ?? '');
    await box(page).getByLabel('Your name').fill('Ada');
    await box(page).getByLabel('Email').fill('ada@example.com');
    await press(box(page).getByRole('button', { name: 'Send booking request' }));
    await expect(box(page).locator('[data-done]')).toBeVisible();
    await expect(bar(page).locator('[data-bar-main]')).toHaveText('Sample request made');
    await mark(page);

    await page.getByRole('link', { name: 'See Garden Room 1' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Garden Room 1');
    expect(await sameDocument(page)).toBe(true);
    await expect(page.locator('[data-stay-box]')).toHaveAttribute('data-unit', 'garden-1');
    await expect(box(page).locator('[data-done]')).toBeHidden();
    await expect(box(page).locator('[data-stay-plan]')).toBeVisible();
    await expect(box(page).locator('form')).toBeVisible();
    await expect(box(page).locator('[data-stay-in]')).toHaveText('Not picked yet');
    await expect(box(page).getByLabel('Your name')).toHaveValue('');
    const first = place('garden-1');
    await expect(bar(page).locator('[data-bar-main]')).toHaveText(`From ${moneyLabel(Math.min(first.rate.low, first.rate.high))} a night`);
    await expect(page).toHaveURL(/\/stay\/garden-1\/$/);
  });

  test('the dates check on the Stay page starts again after a visit to another page in the same document', async ({ page }) => {
    const seen = await watch(page);
    await page.clock.setFixedTime(NOW);
    await page.goto('/stay/');
    const finder = page.locator('[data-stay-finder]');
    await expect(finder).toHaveAttribute('data-enhanced', '');
    await hydrated(page);
    const start = firstStart(place('almond'));
    await finder.getByLabel('Check-in').fill(start);
    await finder.getByLabel('Check-out').fill(addDays(start, 3));
    await press(finder.getByRole('button', { name: 'More guests' }));
    // With dates in, no place is left at "open": each is free, booked or too small.
    await expect(finder.locator('a[data-unit]')).toHaveCount(6);
    await expect(finder.locator('a[data-state="open"]')).toHaveCount(0);
    await expect(page).toHaveURL(new RegExp(`/stay/\\?in=${start}&out=${addDays(start, 3)}&g=3$`));
    await mark(page);

    // Away, by a link the router follows, and back by another.
    const menu = page.getByRole('navigation', { name: 'Footer' });
    await menu.getByRole('link', { name: 'Location', exact: true }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('On the point, above the harbour');
    await expect(page).toHaveURL(/\/location\/$/);
    await page.getByRole('navigation', { name: 'Footer' }).getByRole('link', { name: 'Stay', exact: true }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Places to stay');
    expect(await sameDocument(page)).toBe(true);

    const again = page.locator('[data-stay-finder]');
    await expect(again).toHaveAttribute('data-enhanced', '');
    await expect(again.getByLabel('Check-in')).toHaveValue('');
    await expect(again.getByLabel('Check-out')).toHaveValue('');
    await expect(again.locator('[data-guests]')).toHaveText('2');
    await expect(again.locator('[data-finder-status]')).toHaveText('Pick a check-in and a check-out date to see which places are free.');
    await expect(again.locator('a[data-state="open"]')).toHaveCount(6);
    await expect(again.locator('a[data-unit="almond"]')).toHaveAttribute('href', '/stay/almond/');
    await expect(again.locator('a[data-unit="almond"] [data-unit-text]')).toHaveText('From $165');
    await page.waitForTimeout(300);
    await expect(page).toHaveURL(/\/stay\/$/);

    expect(seen.errors).toEqual([]);
    expect(await seen.violations()).toEqual([]);
  });
});
