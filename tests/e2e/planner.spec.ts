import { AxeBuilder } from '@axe-core/playwright';
import { type Locator, type Page, expect, test } from '@playwright/test';
import { type Stay, type Unit, addDays, checkOuts, dateLabel, dayFor, isBooked, moneyLabel, priceStay, unit } from '../../src/lib/booking';
import { breakdown, confirmation, findStays, finderLine, monthLabel, monthOf } from '../../src/lib/planner';
import { hydrated, watch } from './helpers';

// The stay planner in a real browser, on the built site under its real
// policy. What a press does to a stay is unit tested in src/lib and what the
// components draw for it in src/components. These tests are about what only
// a browser can show: that the planner starts, that the focus goes where it
// is asked to, that changes are read out, that the address keeps the stay,
// and that nothing at all is sent.
//
// This is the short set that came with the planner. The full port of the
// earlier site's browser tests, and the picture-by-picture comparison, are a
// later slice.

const AXE_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

// The calendar depends on the date, so every test runs on the same pretend day (a Monday).
const TODAY = '2026-12-07';
const NOW = new Date('2026-12-07T10:00:00');

const place = (id: string): Unit => {
  const found = unit(id);
  if (!found) throw new Error(id);
  return found;
};
const almond = place('almond');

/** The first date after today a stay in this place can start on. */
function firstStart(home: Unit): string {
  for (let offset = 1; offset < 300; offset += 1) {
    const iso = addDays(TODAY, offset);
    if (dayFor(home, iso, TODAY).checkIn) return iso;
  }
  throw new Error(`Nowhere to start for ${home.id}`);
}

function firstBooked(home: Unit): string {
  for (let offset = 1; offset < 300; offset += 1) {
    const iso = addDays(TODAY, offset);
    if (isBooked(home, iso)) return iso;
  }
  throw new Error(`Nothing booked for ${home.id}`);
}

const START = firstStart(almond);
const END = checkOuts(almond, START, TODAY)[0] ?? '';
const BOOKED = firstBooked(almond);
const PRICE = priceStay(almond, START, END);
const TOTAL = moneyLabel(PRICE.totalCents);

const box = (page: Page): Locator => page.locator('#book');
const day = (page: Page, iso: string): Locator => page.locator(`#book button[data-iso="${iso}"]`);
const live = (page: Page): Locator => page.locator('#book [data-live]');
const priceRows = (page: Page): Locator => page.locator('#book [data-price] > div');
const bar = (page: Page): Locator => page.locator('[data-stay-bar]');

async function openUnit(page: Page, id = 'almond', query = ''): Promise<void> {
  await page.clock.setFixedTime(NOW);
  await page.goto(`/stay/${id}/${query}`);
  await expect(page.locator('[data-stay-box]')).toHaveAttribute('data-enhanced', '');
}

/**
 * A press with the mouse, or a tap on the phone project. A control that is marked aria-disabled
 * still takes a press (it says why nothing happened), so Playwright's own wait for "enabled" is
 * skipped for those.
 */
async function press(target: Locator): Promise<void> {
  await target.scrollIntoViewIfNeeded();
  const force = (await target.getAttribute('aria-disabled')) === 'true';
  if (test.info().project.name === 'mobile') await target.tap({ force });
  else await target.click({ force });
}

/** Turns the calendar to the month a date is in. */
async function showMonth(page: Page, iso: string): Promise<void> {
  const want = monthLabel(monthOf(iso));
  const title = page.locator('#book [data-cal-title]');
  for (let turn = 0; turn < 14; turn += 1) {
    const now = (await title.textContent()) ?? '';
    if (now === want) return;
    const back = new Date(`1 ${now}`).getTime() > new Date(`1 ${want}`).getTime();
    await press(page.locator(`#book [data-cal-step="${back ? '-1' : '1'}"]`));
  }
  throw new Error(`The calendar never reached ${want}`);
}

async function pickDay(page: Page, iso: string): Promise<void> {
  await showMonth(page, iso);
  await press(day(page, iso));
}

/** The date of the day that has the focus, or what has it when it is not a day. */
const focusedDay = (page: Page): Promise<string> =>
  page.evaluate(() => {
    const active = document.activeElement;
    return active instanceof HTMLElement ? (active.dataset.iso ?? `not a day: ${active.tagName.toLowerCase()}${active.id ? `#${active.id}` : ''}`) : 'nothing';
  });

/** Every request the page makes from now on. */
function requestsFrom(page: Page): string[] {
  const made: string[] = [];
  page.on('request', (request) => made.push(`${request.method()} ${request.url()}`));
  return made;
}

/** Keeps every change to a line that is read out, in order, so a test can see it being emptied and filled again. */
async function record(region: Locator): Promise<() => Promise<string[]>> {
  await region.evaluate((element) => {
    const said: string[] = [];
    (window as unknown as { ppSaid: string[] }).ppSaid = said;
    new MutationObserver(() => said.push(element.textContent ?? '')).observe(element, { childList: true, characterData: true, subtree: true });
  });
  return () => region.evaluate(() => (window as unknown as { ppSaid: string[] }).ppSaid);
}

test.describe('the stay planner on a place page', () => {
  test('starts once the page is running: the plain rates give way to the planner, and the form stops saying it needs JavaScript', async ({ page }) => {
    const seen = await watch(page);
    await openUnit(page);
    await hydrated(page);

    await expect(box(page).getByRole('heading', { name: 'Book Almond Cottage' })).toBeVisible();
    await expect(box(page).getByRole('heading', { name: 'Rates for Almond Cottage' })).toBeHidden();
    await expect(box(page).locator('[data-cal]')).toBeVisible();
    await expect(box(page).locator('[data-cal-title]')).toHaveText('December 2026');
    await expect(box(page).locator('[data-guests-group]')).toBeVisible();
    await expect(box(page).getByText("Your dates are kept in this page's address")).toBeVisible();

    // The form is on, and the note under it is the one for a form that works.
    await expect(box(page).getByRole('button', { name: 'Send booking request' })).toBeEnabled();
    await expect(box(page).getByText('The form works, but it sends nothing and no room is held.')).toBeVisible();
    await expect(box(page).getByText('This form needs JavaScript, so its button is switched off. It sends nothing.')).toBeHidden();
    await expect(bar(page).locator('[data-bar-go]')).toHaveText('Pick dates');

    // The page the server sent and the first draw in the browser were the same: no hydration error, nothing blocked.
    expect(seen.errors).toEqual([]);
    expect(await seen.violations()).toEqual([]);
    expect(await page.evaluate(() => document.querySelectorAll('#book [style], #book style, [data-stay-bar] [style]').length)).toBe(0);
  });

  test('three presses to a priced stay, then a sample confirmation, and nothing is sent at any point', async ({ page }) => {
    const seen = await watch(page);
    await openUnit(page);
    await page.waitForLoadState('networkidle');
    const made = requestsFrom(page);
    const stepsBefore = await page.evaluate(() => window.history.length);

    await pickDay(page, START);
    await expect(live(page)).toHaveText(`Check-in ${dateLabel(START)}. Now pick your check-out date.`);
    await expect(day(page, START)).toBeFocused();
    await expect(day(page, START)).toHaveAttribute('data-role', 'in');
    await expect(box(page).locator('[data-cal-hint]')).toHaveText('Now pick your check-out date. The shortest stay is 2 nights.');

    await pickDay(page, END);
    await expect(box(page).locator('[data-stay-in]')).toHaveText(dateLabel(START));
    await expect(box(page).locator('[data-stay-out]')).toHaveText(dateLabel(END));
    await expect(live(page)).toContainText(`Check-out ${dateLabel(END)}.`);
    await expect(live(page)).toContainText(`Total ${TOTAL}, example price.`);

    // The whole price, line by line, the same sums the unit tests check.
    const rows = breakdown(PRICE);
    await expect(priceRows(page)).toHaveCount(rows.length);
    for (const [index, row] of rows.entries()) {
      await expect(priceRows(page).nth(index).locator('dt')).toHaveText(row.label);
      await expect(priceRows(page).nth(index).locator('dd')).toHaveText(row.amount);
    }
    await expect(box(page).locator('[data-price-note]')).toHaveText('Example prices. The cleaning fee is charged once per stay, however long you stay.');
    await expect(bar(page).locator('[data-bar-main]')).toHaveText(`Total ${TOTAL}`);
    await expect(bar(page).locator('[data-bar-go]')).toHaveText('Book these dates');

    // The stay is in the address, so the link can be shared. It was written over in place: the site's own
    // router still has its note on this step of the history, so Back and Forward go on working.
    expect(await page.evaluate(() => ({ steps: window.history.length, router: (window.history.state as { __NA?: boolean } | null)?.__NA }))).toEqual({ steps: stepsBefore, router: true });
    await expect(page).toHaveURL(new RegExp(`/stay/almond/\\?u=almond&in=${START}&out=${END}&g=2$`));

    await box(page).getByLabel('Your name').fill('Ada');
    await box(page).getByLabel('Email').fill('ada@example.com');
    await box(page).getByRole('button', { name: 'Send booking request' }).click();

    const done = box(page).locator('[data-done]');
    await expect(done).toBeVisible();
    await expect(done.getByText('Sample confirmation', { exact: true })).toBeVisible();
    await expect(done.locator('#pp-done-title')).toBeFocused();
    await expect(done.locator('[data-done-text]')).toHaveText(confirmation(PRICE, 2, 'Ada'));
    await expect(done).toContainText('This is a sample site, so nothing was sent, no room is held and no card was asked for.');
    await expect(done).not.toContainText('ada@example.com');
    await expect(box(page).locator('[data-stay-plan]')).toBeHidden();
    await expect(box(page).locator('form')).toBeHidden();
    await expect(bar(page).locator('[data-bar-main]')).toHaveText('Sample request made');
    await expect(bar(page).locator('[data-bar-sub]')).toHaveText('Nothing was sent');
    // Sending the form did not go anywhere: the same page, and the address still only says the stay.
    await expect(page).toHaveURL(new RegExp(`/stay/almond/\\?u=almond&in=${START}&out=${END}&g=2$`));

    await done.getByRole('button', { name: 'Plan another stay' }).click();
    await expect(box(page).locator('[data-stay-plan]')).toBeVisible();
    await expect(done).toBeHidden();
    await expect(box(page).getByLabel('Your name')).toHaveValue('');
    await expect(box(page).getByLabel('Email')).toHaveValue('');
    await expect(box(page).locator('[data-stay-in]')).toHaveText('Not picked yet');
    await expect(live(page)).toHaveText('Pick your check-in date.');
    // The focus is back in the calendar, on the one day in the Tab order.
    await expect(box(page).locator('[data-cal-days] button[tabindex="0"]')).toBeFocused();
    await expect(page).toHaveURL(/\/stay\/almond\/$/);

    // From the first press to the last, the page asked for nothing and sent nothing.
    await page.waitForTimeout(300);
    expect(made).toEqual([]);
    expect(seen.errors).toEqual([]);
    expect(await seen.violations()).toEqual([]);
  });

  test('keyboard only: one day is in the Tab order, the arrow keys move between days and months, and Enter picks', async ({ page }) => {
    const seen = await watch(page);
    await openUnit(page);
    const stops = box(page).locator('[data-cal-days] button[tabindex="0"]');
    await expect(stops).toHaveCount(1);
    await expect(box(page).locator('[data-cal-days] button')).toHaveCount(31 - 6);

    // Tab from the earlier month button reaches the later one, then the one day in the Tab order.
    await box(page).locator('[data-cal-step="-1"]').focus();
    await page.keyboard.press('Tab');
    await expect(box(page).locator('[data-cal-step="1"]')).toBeFocused();
    await page.keyboard.press('Tab');
    const first = await focusedDay(page);
    expect(first).toMatch(/^2026-12-\d\d$/);
    await expect(stops).toHaveAttribute('data-iso', first);

    await page.keyboard.press('ArrowRight');
    expect(await focusedDay(page)).toBe(addDays(first, 1));
    await expect(stops).toHaveCount(1);
    await expect(stops).toHaveAttribute('data-iso', addDays(first, 1));
    await page.keyboard.press('ArrowDown');
    expect(await focusedDay(page)).toBe(addDays(first, 8));
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('ArrowUp');
    expect(await focusedDay(page)).toBe(first);

    // Past the end of the month the calendar turns the page and the focus goes with it.
    await page.keyboard.press('PageDown');
    await expect(box(page).locator('[data-cal-title]')).toHaveText('January 2027');
    expect(await focusedDay(page)).toMatch(/^2027-01-\d\d$/);
    await expect(stops).toHaveCount(1);
    await page.keyboard.press('PageUp');
    await expect(box(page).locator('[data-cal-title]')).toHaveText('December 2026');
    expect(await focusedDay(page)).toBe(first);

    // The calendar never goes back past today.
    for (let press = 0; press < 12; press += 1) await page.keyboard.press('ArrowLeft');
    expect(await focusedDay(page)).toBe(TODAY);

    // Enter picks the day with the focus, and the focus stays on it.
    await showMonth(page, START);
    await day(page, START).focus();
    await page.keyboard.press('Enter');
    await expect(live(page)).toHaveText(`Check-in ${dateLabel(START)}. Now pick your check-out date.`);
    expect(await focusedDay(page)).toBe(START);

    // Tab leaves the calendar in one press: no other day is in the Tab order.
    await page.keyboard.press('Tab');
    expect(await focusedDay(page)).toMatch(/^not a day/);
    // A key with Ctrl held is the browser's, not the calendar's.
    await day(page, START).focus();
    await page.keyboard.press('Control+ArrowRight');
    expect(await focusedDay(page)).toBe(START);
    expect(seen.errors).toEqual([]);
  });

  test('a press that cannot be taken says why, and the same refusal twice in a row is read out twice', async ({ page }) => {
    await openUnit(page);
    await showMonth(page, BOOKED);
    await expect(day(page, BOOKED)).toHaveAttribute('aria-disabled', 'true');
    await expect(day(page, BOOKED)).toHaveAttribute('data-booked', '');
    const said = await record(live(page));

    await press(day(page, BOOKED));
    const hint = box(page).locator('[data-cal-hint]');
    await expect(hint).toHaveAttribute('data-refused', '');
    const why = (await hint.textContent()) ?? '';
    expect(why.length).toBeGreaterThan(10);
    await expect(live(page)).toHaveText(why);
    // The button that was pressed keeps the focus, though it is marked off.
    await expect(day(page, BOOKED)).toBeFocused();

    await press(day(page, BOOKED));
    await expect.poll(async () => (await said()).filter((text) => text === why).length).toBe(2);
    // Emptied, filled, emptied, filled.
    expect(await said()).toEqual(['', why, '', why].slice((await said())[0] === '' ? 0 : 1));
    await expect(box(page).locator('[data-stay-in]')).toHaveText('Not picked yet');
  });

  test('asking to book with something missing says what, marks the fields, and takes the focus there', async ({ page }) => {
    await openUnit(page);
    const send = box(page).getByRole('button', { name: 'Send booking request' });
    await send.click();
    await expect(box(page).locator('[data-form-error]')).toHaveText('Pick your check-in and check-out dates first.');
    await expect(live(page)).toHaveText('Pick your check-in and check-out dates first.');
    await expect(box(page).locator('[data-cal-days] button[tabindex="0"]')).toBeFocused();

    await pickDay(page, START);
    await pickDay(page, END);
    await send.click();
    await expect(box(page).locator('[data-form-error]')).toHaveText('Check your name and email.');
    await expect(box(page).getByLabel('Your name')).toHaveAttribute('aria-invalid', 'true');
    await expect(box(page).getByLabel('Email')).toHaveAttribute('aria-invalid', 'true');
    await expect(box(page).locator('#pp-name-error')).toHaveText('Add your name so we know who is coming.');
    await expect(box(page).locator('#pp-email-error')).toHaveText('Add an email address, like name@example.com.');
    await expect(box(page).getByLabel('Your name')).toBeFocused();

    await box(page).getByLabel('Your name').fill('Ada');
    await box(page).getByLabel('Email').fill('not an address');
    await send.click();
    await expect(box(page).getByLabel('Your name')).not.toHaveAttribute('aria-invalid', 'true');
    await expect(box(page).getByLabel('Email')).toBeFocused();
    await expect(box(page).locator('[data-done]')).toBeHidden();
  });

  test('guests stop at what the place sleeps, and the reason is said', async ({ page }) => {
    await openUnit(page);
    const more = box(page).getByRole('button', { name: 'More guests' });
    const count = box(page).locator('[data-guests]');
    await press(more);
    await expect(count).toHaveText('3');
    await expect(more).toHaveAttribute('aria-disabled', 'true');
    await expect(page).toHaveURL(/\?u=almond&g=3$/);
    await press(more);
    await expect(count).toHaveText('3');
    await expect(live(page)).toContainText('3');
    // The button that has nothing to do keeps the focus.
    await expect(more).toBeFocused();
  });
});

test.describe('the stay in the page address', () => {
  test('a shared link opens with the dates, the guests and the price', async ({ page }) => {
    const seen = await watch(page);
    await openUnit(page, 'almond', `?u=almond&in=${START}&out=${END}&g=3&junk=%3Cscript%3E`);
    await expect(box(page).locator('[data-stay-in]')).toHaveText(dateLabel(START));
    await expect(box(page).locator('[data-stay-out]')).toHaveText(dateLabel(END));
    await expect(box(page).locator('[data-guests]')).toHaveText('3');
    await expect(priceRows(page).last().locator('dd')).toHaveText(TOTAL);
    await expect(box(page).locator('[data-cal-title]')).toHaveText(monthLabel(monthOf(START)));
    await expect(box(page).locator('[data-stay-notice]')).toBeHidden();
    // Anything in the address that is not the stay or a campaign tag is dropped.
    await expect(page).toHaveURL(new RegExp(`/stay/almond/\\?u=almond&in=${START}&out=${END}&g=3$`));
    expect(seen.errors).toEqual([]);
  });

  test('a link whose dates have passed is said out loud as the page opens, in the notice above the dates', async ({ page }) => {
    await openUnit(page, 'almond', '?u=almond&in=2026-11-02&out=2026-11-06&g=3&utm_source=flyer#book');
    const notice = box(page).locator('[data-stay-plan] > [data-stay-notice]');
    await expect(notice).toBeVisible();
    const told = (await notice.textContent()) ?? '';
    expect(told).toContain('passed');
    await expect(live(page)).toHaveText(told);
    await expect(box(page).locator('[data-guests]')).toHaveText('3');
    await expect(box(page).locator('[data-stay-in]')).toHaveText('Not picked yet');
    // The dates are let go of; the guests, the campaign tag and the anchor stay.
    await expect(page).toHaveURL(/\/stay\/almond\/\?u=almond&g=3&utm_source=flyer#book$/);
    // The next press that does something takes the notice down.
    await pickDay(page, START);
    await expect(notice).toBeHidden();
  });

  test('if the browser refuses to change the page address, the planner carries on and stops saying the link can be shared', async ({ page }) => {
    await page.clock.setFixedTime(NOW);
    await page.goto('/stay/almond/');
    await expect(page.locator('[data-stay-box]')).toHaveAttribute('data-enhanced', '');
    const warnings: string[] = [];
    page.on('console', (message) => {
      if (message.type() === 'warning') warnings.push(message.text());
    });
    await page.evaluate(() => {
      window.history.replaceState = () => {
        throw new Error('refused on purpose');
      };
    });
    const share = box(page).getByText("Your dates are kept in this page's address");
    await expect(share).toBeVisible();
    await pickDay(page, START);
    await expect(share).toBeHidden();
    await pickDay(page, END);
    await expect(priceRows(page).last().locator('dd')).toHaveText(TOTAL);
    await expect(page).toHaveURL(/\/stay\/almond\/$/);
    // Said once in the console, not once a press.
    expect(warnings.filter((text) => text.includes('[petrel] The page address could not be updated'))).toHaveLength(1);
  });
});

test.describe('a page left open past midnight', () => {
  test('reads the date again: yesterday is closed, and the focus that was on it goes back into the calendar', async ({ page }) => {
    const seen = await watch(page);
    await openUnit(page);
    await day(page, TODAY).focus();
    expect(await focusedDay(page)).toBe(TODAY);

    await page.clock.setFixedTime(new Date(`${addDays(TODAY, 1)}T08:00:00`));
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    // Yesterday is plain text now, which dropped the focus. It is back on the one day in the Tab order.
    await expect(day(page, TODAY)).toHaveCount(0);
    await expect(box(page).locator('[data-cal-days] button[tabindex="0"]')).toBeFocused();
    expect(await focusedDay(page)).toMatch(/^2026-12-\d\d$/);
    expect(seen.errors).toEqual([]);
  });

  test('leaves the focus alone when it was somewhere else, and lets go of dates that have passed, out loud', async ({ page }) => {
    await openUnit(page);
    await pickDay(page, START);
    await pickDay(page, END);
    await expect(priceRows(page).last().locator('dd')).toHaveText(TOTAL);
    await box(page).getByLabel('Your name').focus();

    // The next morning nothing has passed: the stay and its price are kept, and the focus stays in the field.
    await page.clock.setFixedTime(new Date(`${addDays(TODAY, 1)}T08:00:00`));
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await showMonth(page, TODAY);
    await expect(day(page, TODAY)).toHaveCount(0);
    await expect(priceRows(page).last().locator('dd')).toHaveText(TOTAL);
    await box(page).getByLabel('Your name').focus();

    // The morning after check-in the dates have passed.
    await page.clock.setFixedTime(new Date(`${addDays(START, 1)}T08:00:00`));
    await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })));
    const said = `${dateLabel(START)} has already passed. Pick new dates.`;
    await expect(box(page).locator('[data-stay-notice]')).toHaveText(said);
    await expect(live(page)).toHaveText(said);
    await expect(box(page).locator('[data-stay-in]')).toHaveText('Not picked yet');
    await expect(box(page).getByLabel('Your name')).toBeFocused();
    await expect(page).not.toHaveURL(/in=/);
  });
});

test.describe('moving between places', () => {
  test('a link from one place to its twin starts a new, empty stay without loading a new document', async ({ page }) => {
    const seen = await watch(page);
    await openUnit(page, 'garden-1');
    const garden = place('garden-1');
    const start = firstStart(garden);
    await pickDay(page, start);
    await box(page).getByLabel('Your name').fill('Ada');
    await expect(page).toHaveURL(/\?u=garden-1/);
    await page.evaluate(() => Object.assign(window, { __sameDocument: true }));

    await page.getByRole('link', { name: 'See Garden Room 2' }).click();
    await expect(page).toHaveURL(/\/stay\/garden-2\/$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Garden Room 2');
    expect(await page.evaluate(() => '__sameDocument' in window)).toBe(true);

    await expect(page.locator('[data-stay-box]')).toHaveAttribute('data-unit', 'garden-2');
    await expect(page.locator('[data-stay-box]')).toHaveAttribute('data-enhanced', '');
    await expect(box(page).getByRole('heading', { name: 'Book Garden Room 2' })).toBeVisible();
    await expect(box(page).locator('[data-stay-in]')).toHaveText('Not picked yet');
    await expect(box(page).locator('[data-cal-title]')).toHaveText('December 2026');
    await expect(box(page).getByLabel('Your name')).toHaveValue('');
    await expect(box(page).locator('[data-role]')).toHaveCount(0);
    // The stay picked on the first page did not come along in the address.
    await page.waitForTimeout(200);
    await expect(page).toHaveURL(/\/stay\/garden-2\/$/);
    expect(seen.errors).toEqual([]);
    expect(await seen.violations()).toEqual([]);
  });
});

test.describe('which places are free for my dates', () => {
  for (const path of ['/', '/stay/']) {
    test(`${path} takes dates and guests, says which places are free, and opens one with the dates filled in`, async ({ page }) => {
      const seen = await watch(page);
      await page.clock.setFixedTime(NOW);
      await page.goto(path);
      const finder = page.locator('[data-stay-finder]');
      await expect(finder).toHaveAttribute('data-enhanced', '');
      await expect(finder).toBeVisible();
      await expect(finder.getByRole('heading', { name: 'Check your dates' })).toBeVisible();
      await expect(finder.getByRole('heading', { name: 'Start with a place' })).toBeHidden();
      const status = finder.locator('[data-finder-status]');
      await expect(status).toHaveText('Pick a check-in and a check-out date to see which places are free.');

      const checkIn = finder.getByLabel('Check-in');
      const checkOut = finder.getByLabel('Check-out');
      await expect(checkIn).toHaveAttribute('min', TODAY);
      await expect(checkOut).toHaveAttribute('max', addDays(TODAY, 365));
      await page.waitForLoadState('networkidle');
      const made = requestsFrom(page);

      await checkIn.fill(START);
      await expect(status).toHaveText('Now pick a check-out date.');
      await expect(checkOut).toHaveAttribute('min', addDays(START, 2));
      await checkOut.fill(END);
      const stay: Stay = { unit: null, checkIn: START, checkOut: END, guests: 2 };
      const found = findStays(stay, TODAY);
      await expect(status).toHaveText(finderLine(found, stay));
      for (const row of found.rows) {
        const link = finder.locator(`a[data-unit="${row.unit.id}"]`);
        await expect(link).toHaveAttribute('data-state', row.state);
        await expect(link).toHaveAttribute('href', row.href);
        await expect(link.locator('[data-unit-text]')).toHaveText(row.text);
      }
      await expect(page).toHaveURL(new RegExp(`\\?in=${START}&out=${END}&g=2$`));

      // One more guest is said before the line about the places.
      await finder.getByRole('button', { name: 'More guests' }).click();
      await expect(status).toContainText('3 guests.');
      await expect(finder.locator('[data-guests]')).toHaveText('3');
      await finder.getByRole('button', { name: 'Fewer guests' }).click();
      await expect(finder.locator('[data-guests]')).toHaveText('2');
      await page.waitForTimeout(200);
      // Nothing was sent. The one thing the page may still ask for is one of its own photos that was waiting to be near:
      // the list of places gets longer once it has dates, which can bring a photo below it into range.
      expect(made.filter((each) => !/^GET http:\/\/127\.0\.0\.1:\d+\/photos\/petrel-[a-z0-9-]+\.[0-9a-f]{8}\.webp$/.test(each))).toEqual([]);

      // A free place opens on its own page with the dates and the price already in.
      const free = found.rows.find((row) => row.state === 'free');
      if (!free) throw new Error('No place is free for the dates the test picked');
      await finder.locator(`a[data-unit="${free.unit.id}"]`).click();
      await expect(page).toHaveURL(new RegExp(`/stay/${free.unit.id}/\\?u=${free.unit.id}&in=${START}&out=${END}&g=2$`));
      await expect(page.locator('[data-stay-box]')).toHaveAttribute('data-enhanced', '');
      await expect(box(page).locator('[data-stay-in]')).toHaveText(dateLabel(START));
      await expect(box(page).locator('[data-stay-out]')).toHaveText(dateLabel(END));
      await expect(priceRows(page).last().locator('dd')).toHaveText(moneyLabel(priceStay(free.unit, START, END).totalCents));
      expect(seen.errors).toEqual([]);
      expect(await seen.violations()).toEqual([]);
    });
  }

  test('a date the calendar cannot take is said when its field is left, not while it is being typed', async ({ page }) => {
    await page.clock.setFixedTime(NOW);
    await page.goto('/');
    const finder = page.locator('[data-stay-finder]');
    await expect(finder).toHaveAttribute('data-enhanced', '');
    const status = finder.locator('[data-finder-status]');
    const checkIn = finder.getByLabel('Check-in');
    await checkIn.fill(START);
    await expect(status).toHaveText('Now pick a check-out date.');
    // The year typed over: on the way to 2027 the field holds the year 202, a whole date that has passed.
    const halfTyped = `0202${START.slice(4)}`;
    await checkIn.fill(halfTyped);
    await expect(checkIn).toHaveValue(halfTyped);
    await page.waitForTimeout(200);
    await expect(status).toHaveText('Now pick a check-out date.');
    // Left in the field, it is said once the field is left.
    await checkIn.blur();
    await expect(status).toHaveText(`${dateLabel(halfTyped)} has already passed. Pick new dates.`);
  });

  test('a stale link says why its dates are gone as the page opens, and keeps the guests', async ({ page }) => {
    await page.clock.setFixedTime(NOW);
    await page.goto('/stay/?in=2026-11-02&out=2026-11-06&g=4');
    const finder = page.locator('[data-stay-finder]');
    await expect(finder).toHaveAttribute('data-enhanced', '');
    await expect(finder.locator('[data-finder-status]')).toContainText('passed');
    await expect(finder.locator('[data-guests]')).toHaveText('4');
    await expect(finder.getByLabel('Check-in')).toHaveValue('');
    await expect(page).toHaveURL(/\/stay\/\?g=4$/);
  });

  test('a page left open past midnight moves the first day the fields take', async ({ page }) => {
    await page.clock.setFixedTime(NOW);
    await page.goto('/');
    const finder = page.locator('[data-stay-finder]');
    await expect(finder.getByLabel('Check-in')).toHaveAttribute('min', TODAY);
    await page.clock.setFixedTime(new Date(`${addDays(TODAY, 1)}T08:00:00`));
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await expect(finder.getByLabel('Check-in')).toHaveAttribute('min', addDays(TODAY, 1));
  });
});

test.describe('if the planner breaks', () => {
  // The line that is read out is filled on the next frame. With frames broken, the first thing either planner says throws.
  // Put in after the pretend clock, which brings frames of its own.
  async function breakFrames(page: Page): Promise<void> {
    await page.clock.setFixedTime(NOW);
    await page.addInitScript(() => {
      Object.defineProperty(window, 'requestAnimationFrame', {
        configurable: true,
        value: () => {
          throw new Error('broken on purpose');
        },
      });
    });
  }

  test('the plain rates box goes back on show, its button stays off, and the console says why', async ({ page }) => {
    const seen = await watch(page);
    await breakFrames(page);
    // A stale link, so the planner has something to say as it starts.
    await page.goto('/stay/almond/?u=almond&in=2026-11-02&out=2026-11-06');
    await expect.poll(() => seen.errors.join(' ')).toContain('[petrel] The stay planner could not load. The rest of the page still works, with the plain version on show.');
    expect(seen.errors.join(' ')).toContain('broken on purpose');
    const plain = page.locator('#book');
    await expect(plain).not.toHaveAttribute('data-enhanced', '');
    await expect(plain.getByRole('heading', { name: 'Rates for Almond Cottage' })).toBeVisible();
    await expect(plain.getByText('$165 a night', { exact: true })).toBeVisible();
    await expect(plain.locator('[data-cal]')).toBeHidden();
    await expect(plain.getByRole('button', { name: 'Send booking request' })).toBeDisabled();
    await expect(bar(page).locator('[data-bar-go]')).toHaveText('See rates');
    // The rest of the page is still there.
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Almond Cottage');
    await expect(page.locator('.pp-gallery a.pp-shot').first()).toBeVisible();
  });

  test('the plain list of places goes back on show, and the console says why', async ({ page }) => {
    const seen = await watch(page);
    await breakFrames(page);
    await page.goto('/');
    await expect.poll(() => seen.errors.join(' ')).toContain('[petrel] The dates check could not load. The rest of the page still works, with the plain version on show.');
    const quick = page.locator('[data-stay-finder]');
    await expect(quick).not.toHaveAttribute('data-enhanced', '');
    await expect(quick.getByRole('heading', { name: 'Start with a place' })).toBeVisible();
    await expect(quick.locator('input[type="date"]').first()).toBeHidden();
    await expect(quick.locator('a[data-unit="almond"]')).toHaveAttribute('href', '/stay/almond/');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Petrel Point Cottages');
  });
});

test.describe('the planner on a phone', () => {
  test('the bar leads to the box, then to the name field, then to the confirmation', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'mobile', 'The bar is only on show on a phone.');
    await openUnit(page);
    const go = bar(page).locator('[data-bar-go]');
    await expect(bar(page)).toBeVisible();
    await expect(go).toHaveText('Pick dates');
    await go.click();
    // With no price yet it is a plain link to the box.
    await expect(page).toHaveURL(/#book$/);
    await expect(box(page)).toBeInViewport();

    await pickDay(page, START);
    await pickDay(page, END);
    await expect(go).toHaveText('Book these dates');
    await go.click();
    await expect(box(page).getByLabel('Your name')).toBeFocused();
    await expect(box(page).getByLabel('Your name')).toBeInViewport();

    await box(page).getByLabel('Your name').fill('Ada');
    await box(page).getByLabel('Email').fill('ada@example.com');
    await box(page).getByRole('button', { name: 'Send booking request' }).click();
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
    await expect(go).toHaveText('See it');
    await go.click();
    await expect(box(page).locator('#pp-done-title')).toBeFocused();
    await expect(box(page).locator('#pp-done-title')).toBeInViewport();

    // Every day is big enough for a finger, and the page never scrolls sideways.
    await box(page).getByRole('button', { name: 'Plan another stay' }).click();
    const sizes = await box(page).locator('[data-cal-days] button').evaluateAll((buttons) => buttons.map((button) => button.getBoundingClientRect()).map((edge) => Math.min(edge.width, edge.height)));
    expect(Math.min(...sizes)).toBeGreaterThanOrEqual(44);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
});

test.describe('the planner has no axe errors', () => {
  test('at every stage: the calendar open, a press turned down, the price, the form errors and the confirmation', async ({ page }) => {
    await openUnit(page);
    const check = async (stage: string): Promise<void> => {
      const results = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
      expect(results.violations.map((each) => `${stage}: ${each.id} (${each.nodes.length})`)).toEqual([]);
    };
    await check('the calendar open');
    await showMonth(page, BOOKED);
    await press(day(page, BOOKED));
    await check('a press turned down');
    await pickDay(page, START);
    await check('check-in picked');
    await pickDay(page, END);
    await check('the price');
    await box(page).getByRole('button', { name: 'Send booking request' }).click();
    await check('the form errors');
    await box(page).getByLabel('Your name').fill('Ada');
    await box(page).getByLabel('Email').fill('ada@example.com');
    await box(page).getByRole('button', { name: 'Send booking request' }).click();
    await check('the confirmation');
  });

  test('the dates check, empty and with dates in', async ({ page }) => {
    await page.clock.setFixedTime(NOW);
    for (const path of ['/', '/stay/']) {
      await page.goto(path);
      const finder = page.locator('[data-stay-finder]');
      await expect(finder).toHaveAttribute('data-enhanced', '');
      const empty = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
      expect(empty.violations.map((each) => `${path} empty: ${each.id}`)).toEqual([]);
      await finder.getByLabel('Check-in').fill(START);
      await finder.getByLabel('Check-out').fill(END);
      await expect(finder.locator('a[data-state]')).toHaveCount(6);
      const dated = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
      expect(dated.violations.map((each) => `${path} with dates: ${each.id}`)).toEqual([]);
    }
  });
});
