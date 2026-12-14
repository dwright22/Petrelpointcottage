import { AxeBuilder } from '@axe-core/playwright';
import { type Locator, type Page, expect, test } from '@playwright/test';
import {
  BOOK_AHEAD_DAYS,
  MIN_NIGHTS,
  UNITS,
  type Stay,
  type Unit,
  addDays,
  checkOuts,
  dateLabel,
  dayFor,
  isBooked,
  moneyLabel,
  priceStay,
  unit,
} from '../../src/lib/booking';
import { breakdown, confirmation, findStays, finderLine, monthLabel, monthOf } from '../../src/lib/planner';
import { watch as watchPolicy } from './helpers';

// Carried over from the earlier (Astro) site's petrel-planner.spec.ts, test for test, so the
// planner that was rebuilt in React is held to what the first one did. planner.spec.ts is the
// short set that came with the rebuild and has the checks that only make sense here (the
// router's note in the history, moving between places without a new document, the focus after
// midnight); some of what is below overlaps it on purpose.
//
// What had to change, and why:
// - Addresses: the site is at the root now, not under /samples/petrel-point.
// - "No inline script, no inline style": this site has inline scripts (the page data React
//   starts from), each allowed by its hash, so the count of them is not a check any more. The
//   check here is that nothing is styled inline (but for the framework's route announcer)
//   and that the page's policy was never broken.
// - Breaking the planner on purpose: the first planner was broken through the DOM calls it
//   made (replaceChildren, the min property). This one does not make those calls, so it is
//   broken through the frame it waits for before it speaks, as in planner.spec.ts.
// - "A part of the box that is missing is named in the console" has no test here. The first
//   planner looked its parts up in the page and could find one missing. This one draws its
//   own parts, so there is nothing to look up; what it does when it breaks is the test above.
// - With no script: a browser context made by hand needs the project's settings handed to it.

const SITE = '';
const STAY = `${SITE}/stay/`;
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
const unitPage = (id: string, query = ''): string => `${STAY}${id}/${query}`;

/** The first date after `from` a stay in this place can start on. */
function firstStart(home: Unit, from = TODAY): string {
  for (let offset = 1; offset < 300; offset += 1) {
    const iso = addDays(from, offset);
    if (dayFor(home, iso, TODAY).checkIn) return iso;
  }
  throw new Error(`Nowhere to start for ${home.id}`);
}

/** The first date after today where two nights are free and the third is booked. */
function beforeBooking(home: Unit): string {
  for (let offset = 1; offset < 300; offset += 1) {
    const iso = addDays(TODAY, offset);
    if (!isBooked(home, iso) && !isBooked(home, addDays(iso, 1)) && isBooked(home, addDays(iso, 2))) return iso;
  }
  throw new Error(`No booking to run into for ${home.id}`);
}

const START = firstStart(almond);
const END = checkOuts(almond, START, TODAY)[0] ?? '';
const PRICE = priceStay(almond, START, END);
const TOTAL = moneyLabel(PRICE.totalCents);

async function axeViolations(page: Page): Promise<string[]> {
  // Axe reads colours at the moment it runs, so let any smooth scroll finish first.
  await page.waitForTimeout(150);
  const results = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
  return results.violations.map((violation) => `${violation.id}: ${violation.nodes.map((node) => node.target.join(' ')).join(', ')}`);
}

async function overflow(page: Page): Promise<number> {
  return page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
}

/**
 * Clicks with a mouse on desktop and taps on the phone project. A control that is marked
 * aria-disabled still takes a press (it says why nothing happened), so Playwright's own
 * wait for "enabled" is skipped for those.
 */
async function press(target: Locator, mobile: boolean): Promise<void> {
  await target.scrollIntoViewIfNeeded();
  const force = (await target.getAttribute('aria-disabled')) === 'true';
  if (mobile) await target.tap({ force });
  else await target.click({ force });
}

/** The words the stylesheet puts under a day's number ("In", "Out"), which are not part of its spoken name. */
async function tagOf(target: Locator): Promise<string> {
  return target.evaluate((element) => getComputedStyle(element, '::after').content.replace(/"/g, ''));
}

/** Everything the page complains about while a test runs. A script that steps down says so with console.warn. */
function watch(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error' || message.type() === 'warning') errors.push(`${message.type()}: ${message.text()}`);
  });
  page.on('pageerror', (error) => errors.push(String(error)));
  return errors;
}

async function openUnit(page: Page, id = 'almond', query = ''): Promise<void> {
  await page.clock.setFixedTime(NOW);
  await page.goto(unitPage(id, query));
  await expect(page.locator('[data-stay-box]')).toHaveAttribute('data-enhanced', '');
}

const box = (page: Page): Locator => page.locator('#book');
const day = (page: Page, iso: string): Locator => page.locator(`#book button[data-iso="${iso}"]`);
const live = (page: Page): Locator => page.locator('#book [data-live]');
const hint = (page: Page): Locator => page.locator('#book [data-cal-hint]');
const priceRows = (page: Page): Locator => page.locator('#book [data-price] > div');
const bar = (page: Page): Locator => page.locator('[data-stay-bar]');

/** Turns the calendar to the month a date is in. */
async function showMonth(page: Page, iso: string, mobile: boolean): Promise<void> {
  const want = monthLabel(monthOf(iso));
  const title = page.locator('#book [data-cal-title]');
  for (let turn = 0; turn < 14; turn += 1) {
    const now = (await title.textContent()) ?? '';
    if (now === want) return;
    const back = new Date(`1 ${now}`).getTime() > new Date(`1 ${want}`).getTime();
    await press(page.getByRole('button', { name: back ? 'Previous month' : 'Next month' }), mobile);
  }
  throw new Error(`The calendar never reached ${want}`);
}

async function pickDay(page: Page, iso: string, mobile: boolean): Promise<void> {
  await showMonth(page, iso, mobile);
  await press(day(page, iso), mobile);
}

/** How many things in the page are styled inline. The framework's route announcer sets its own style from script, and is left out. */
async function inlineStyles(page: Page): Promise<number> {
  return page.evaluate(() => [...document.querySelectorAll('style, [style]')].filter((element) => element.localName !== 'next-route-announcer').length);
}

test.describe('the stay planner on a place page', () => {
  test('three presses to a priced stay: check-in, check-out, then on to the request, and a sample confirmation that sends nothing', async ({ page }, testInfo) => {
    const mobile = testInfo.project.name === 'mobile';
    const errors = watch(page);
    const policy = await watchPolicy(page);
    await openUnit(page);
    await page.waitForLoadState('networkidle');

    // Before anything is picked: the plain rates are put away, the calendar is on show, and there is no price yet.
    await expect(box(page).getByRole('heading', { name: 'Book Almond Cottage' })).toBeVisible();
    await expect(box(page).locator('[data-plain-only]').first()).toBeHidden();
    await expect(box(page).locator('[data-cal-title]')).toHaveText('December 2026');
    await expect(hint(page)).toHaveText('Pick your check-in date.');
    await expect(box(page).locator('[data-price-empty]')).toBeVisible();
    await expect(box(page).getByText('Sample booking. On your site this connects to the booking engine you choose. We never handle cards.')).toBeVisible();
    await expect(box(page).getByRole('button', { name: 'Send booking request' })).toBeEnabled();
    await expect(box(page).getByText('The form works, but it sends nothing and no room is held.')).toBeVisible();
    if (mobile) {
      await expect(bar(page)).toBeInViewport();
      await expect(bar(page).locator('[data-bar-main]')).toHaveText('From $165 a night');
      await expect(bar(page).locator('[data-bar-go]')).toHaveText('Pick dates');
    } else {
      await expect(bar(page)).toBeHidden();
    }

    // Nothing may leave the page from here on, and the page may ask for nothing either.
    const sent: string[] = [];
    page.on('request', (request) => sent.push(`${request.method()} ${request.url()}`));

    // Press one: check-in.
    await showMonth(page, START, mobile);
    await press(day(page, START), mobile);
    await expect(day(page, START)).toHaveAttribute('data-role', 'in');
    await expect(day(page, START)).toHaveAttribute('aria-label', `${dateLabel(START)}, check-in`);
    expect(await tagOf(day(page, START))).toBe('In');
    await expect(box(page).locator('[data-stay-in]')).toHaveText(dateLabel(START));
    await expect(live(page)).toHaveText(`Check-in ${dateLabel(START)}. Now pick your check-out date.`);
    await expect(hint(page)).toHaveText(`Now pick your check-out date. The shortest stay is ${MIN_NIGHTS} nights.`);
    await expect(page).toHaveURL(new RegExp(`\\?u=almond&in=${START}&g=2$`));

    // Press two: check-out. The whole price is there, line by line.
    await showMonth(page, END, mobile);
    await press(day(page, END), mobile);
    await expect(day(page, END)).toHaveAttribute('data-role', 'out');
    expect(await tagOf(day(page, END))).toBe('Out');
    await expect(box(page).locator('[data-stay-out]')).toHaveText(dateLabel(END));
    await expect(live(page)).toHaveText(`Check-out ${dateLabel(END)}. 2 nights in Almond Cottage, 2 guests. Total ${TOTAL}, example price.`);
    const rows = breakdown(PRICE);
    await expect(priceRows(page)).toHaveCount(rows.length);
    for (const [index, row] of rows.entries()) {
      await expect(priceRows(page).nth(index).locator('dt')).toHaveText(row.label);
      await expect(priceRows(page).nth(index).locator('dd')).toHaveText(row.amount);
    }
    await expect(box(page).locator('[data-price] [data-row="saving"] dt')).toHaveText('Book direct: 10% off');
    await expect(box(page).locator('[data-price] [data-row="tax"] dt')).toHaveText('Sample tax (10%)');
    await expect(box(page).locator('[data-price] [data-row="total"] dd')).toHaveText(TOTAL);
    await expect(box(page).locator('[data-price-note]')).toContainText('Example prices.');
    await expect(page).toHaveURL(new RegExp(`\\?u=almond&in=${START}&out=${END}&g=2$`));

    // Press three: on to the request.
    const name = page.getByRole('textbox', { name: 'Your name' });
    if (mobile) {
      await expect(bar(page).locator('[data-bar-main]')).toHaveText(`Total ${TOTAL}`);
      await expect(bar(page).locator('[data-bar-sub]')).toHaveText('2 nights. Example price');
      await bar(page).getByRole('link', { name: 'Book these dates' }).tap();
      await expect(name).toBeFocused();
      await expect(name).toBeInViewport({ ratio: 1 });
      // Once the page has finished scrolling, nothing fixed to the bottom of the window sits on top of the field.
      const dock = await bar(page).boundingBox();
      await expect
        .poll(async () => {
          const field = await name.boundingBox();
          return (field?.y ?? 0) + (field?.height ?? 0);
        })
        .toBeLessThanOrEqual(dock?.y ?? 0);
      const settled = await name.boundingBox();
      expect(settled?.y ?? -1).toBeGreaterThanOrEqual(0);
    } else {
      await page.getByRole('button', { name: 'Send booking request' }).click();
      await expect(name).toBeFocused();
      await expect(name).toHaveAttribute('aria-invalid', 'true');
      await expect(page.locator('#pp-name-error')).toHaveText('Add your name so we know who is coming.');
      await expect(page.locator('#pp-email-error')).toHaveText('Add an email address, like name@example.com.');
      await expect(live(page)).toHaveText('Check your name and email.');
    }

    // An email that is not one is turned down, with the reason beside the field.
    await name.fill('Ada Lovelace');
    const email = page.getByRole('textbox', { name: 'Email' });
    await email.fill('ada at example');
    await press(page.getByRole('button', { name: 'Send booking request' }), mobile);
    await expect(email).toBeFocused();
    await expect(email).toHaveAttribute('aria-invalid', 'true');
    await expect(name).not.toHaveAttribute('aria-invalid', 'true');
    await expect(page.locator('#pp-name-error')).toHaveText('');

    await email.fill('ada@example.com');
    await press(page.getByRole('button', { name: 'Send booking request' }), mobile);
    const done = box(page).locator('[data-done]');
    await expect(done).toBeVisible();
    await expect(done.getByText('Sample confirmation')).toBeVisible();
    await expect(page.locator('#pp-done-title')).toBeFocused();
    await expect(done.locator('[data-done-text]')).toHaveText(confirmation(PRICE, 2, 'Ada Lovelace'));
    await expect(done.getByText('This is a sample site, so nothing was sent, no room is held and no card was asked for.')).toBeVisible();
    await expect(box(page).locator('[data-stay-form]')).toBeHidden();
    await expect(box(page).locator('[data-stay-plan]')).toBeHidden();
    await expect(box(page).getByText('Sample booking. On your site this connects to the booking engine you choose. We never handle cards.')).toBeVisible();
    if (mobile) await expect(bar(page).locator('[data-bar-main]')).toHaveText('Sample request made');

    // Nothing was sent anywhere, and the page was not left.
    expect(sent).toEqual([]);
    expect(new URL(page.url()).pathname).toBe(unitPage('almond'));

    // Starting again: an empty stay in the same place, with the focus on the calendar.
    await press(done.getByRole('button', { name: 'Plan another stay' }), mobile);
    await expect(done).toBeHidden();
    await expect(box(page).locator('[data-stay-in]')).toHaveText('Not picked yet');
    await expect(box(page).locator('[data-price-empty]')).toBeVisible();
    await expect(name).toHaveValue('');
    await expect(email).toHaveValue('');
    await expect(box(page).locator('button[data-iso][tabindex="0"]')).toBeFocused();
    await expect(page).toHaveURL(new RegExp(`${unitPage('almond')}$`));

    expect(await inlineStyles(page)).toBe(0);
    expect(await policy.violations()).toEqual([]);
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    expect(errors).toEqual([]);
  });

  test('booked nights, the stay and its ends are told apart without colour, and a press that cannot be taken says why', async ({ page }, testInfo) => {
    const mobile = testInfo.project.name === 'mobile';
    await openUnit(page);
    const start = beforeBooking(almond);
    const turnover = addDays(start, 2);
    const past = addDays(start, 3);
    expect(isBooked(almond, turnover)).toBe(true);
    await showMonth(page, start, mobile);

    // A booked night: struck through and hatched, named as booked, and it still takes a press to say why.
    const booked = day(page, turnover);
    if (monthOf(turnover) !== monthOf(start)) await showMonth(page, turnover, mobile);
    await expect(booked).toHaveAttribute('aria-label', `${dateLabel(turnover)}, booked`);
    await expect(booked).toHaveAttribute('aria-disabled', 'true');
    await expect(booked).toHaveAttribute('data-booked', '');
    const cue = await booked.evaluate((element) => ({
      line: getComputedStyle(element.querySelector('.pp-day-num') as HTMLElement).textDecorationLine,
      hatch: getComputedStyle(element).backgroundImage,
    }));
    expect(cue.line).toBe('line-through');
    expect(cue.hatch).toContain('repeating-linear-gradient');
    await press(booked, mobile);
    const why = `Almond Cottage is already booked on the night of ${dateLabel(turnover)}. Pick dates that do not cross it.`;
    await expect(hint(page)).toHaveText(why);
    await expect(hint(page)).toBeVisible();
    await expect(live(page)).toHaveText(why);
    await expect(box(page).locator('[data-stay-in]')).toHaveText('Not picked yet');

    // Check-in two nights before it. The day the next guest arrives can be check-out, and is no longer drawn as booked.
    await pickDay(page, start, mobile);
    await expect(hint(page)).toHaveText(`Now pick your check-out date. The shortest stay is ${MIN_NIGHTS} nights.`);
    await showMonth(page, turnover, mobile);
    await expect(day(page, turnover)).toHaveAttribute('aria-label', `${dateLabel(turnover)}, check out here for 2 nights`);
    await expect(day(page, turnover)).not.toHaveAttribute('aria-disabled', 'true');
    await expect(day(page, turnover)).not.toHaveAttribute('data-booked', '');
    await expect(day(page, addDays(start, 1))).toHaveAttribute('aria-label', `${dateLabel(addDays(start, 1))}, too soon to check out, the shortest stay is 2 nights`);

    // A stay cannot cross the booked night: the press is turned down and check-in is kept.
    if (monthOf(past) === monthOf(turnover)) {
      await expect(day(page, past)).toHaveAttribute('aria-disabled', 'true');
      await press(day(page, past), mobile);
      await expect(hint(page)).toHaveText(`${why} Check-in is still ${dateLabel(start)}.`);
      await expect(box(page).locator('[data-stay-in]')).toHaveText(dateLabel(start));
      await expect(box(page).locator('[data-stay-out]')).toHaveText('Not picked yet');
    }

    // One night is too short.
    await showMonth(page, addDays(start, 1), mobile);
    await press(day(page, addDays(start, 1)), mobile);
    await expect(hint(page)).toHaveText(`The shortest stay is 2 nights. Check-in is still ${dateLabel(start)}.`);

    // Checking out on the turnover day works, and the nights between carry their own mark.
    await pickDay(page, turnover, mobile);
    await expect(box(page).locator('[data-stay-out]')).toHaveText(dateLabel(turnover));
    await expect(day(page, turnover)).toHaveAttribute('data-role', 'out');
    if (monthOf(addDays(start, 1)) === monthOf(turnover)) {
      const between = day(page, addDays(start, 1));
      await expect(between).toHaveAttribute('data-role', 'between');
      await expect(between).toHaveAttribute('aria-label', `${dateLabel(addDays(start, 1))}, part of your stay`);
      expect(await between.evaluate((element) => getComputedStyle(element).boxShadow)).toContain('inset');
    }
    await expect(priceRows(page).last().locator('dd')).toHaveText(moneyLabel(priceStay(almond, start, turnover).totalCents));

    // Clear dates puts everything back, and the focus goes to the calendar.
    await press(box(page).getByRole('button', { name: 'Clear dates' }), mobile);
    await expect(box(page).locator('[data-stay-in]')).toHaveText('Not picked yet');
    await expect(box(page).getByRole('button', { name: 'Clear dates' })).toBeHidden();
    await expect(live(page)).toHaveText('Dates cleared. Pick your check-in date.');
    await expect(box(page).locator('button[data-iso][tabindex="0"]')).toBeFocused();
  });

  test('days that have passed are not buttons, and the calendar stops at its two ends', async ({ page }, testInfo) => {
    const mobile = testInfo.project.name === 'mobile';
    await openUnit(page);
    const grid = box(page).getByRole('grid', { name: 'December 2026' });
    await expect(grid).toBeVisible();
    await expect(grid.getByRole('columnheader')).toHaveCount(7);
    await expect(grid.getByRole('columnheader').first()).toContainText('Sunday');
    await expect(day(page, '2026-12-06')).toHaveCount(0);
    await expect(day(page, TODAY)).toHaveCount(1);
    await expect(box(page).locator('button[data-iso]')).toHaveCount(25);

    const back = box(page).getByRole('button', { name: 'Previous month' });
    await expect(back).toHaveAttribute('aria-disabled', 'true');
    await press(back, mobile);
    await expect(box(page).locator('[data-cal-title]')).toHaveText('December 2026');
    await expect(live(page)).toHaveText('The calendar starts this month.');

    const next = box(page).getByRole('button', { name: 'Next month' });
    await press(next, mobile);
    await expect(box(page).locator('[data-cal-title]')).toHaveText('January 2027');
    await expect(live(page)).toHaveText('Showing January 2027.');
    await expect(back).not.toHaveAttribute('aria-disabled', 'true');

    const last = addDays(TODAY, BOOK_AHEAD_DAYS);
    await showMonth(page, last, mobile);
    await expect(next).toHaveAttribute('aria-disabled', 'true');
    await expect(day(page, last)).toHaveAttribute('aria-label', `${dateLabel(last)}, check-out only`);
    await expect(day(page, addDays(last, 1))).toHaveCount(0);
    await press(next, mobile);
    await expect(live(page)).toHaveText(`The calendar ends in ${monthLabel(monthOf(last))}.`);
  });

  test('guests go up to what the place sleeps and no further, and the reason is said', async ({ page }, testInfo) => {
    const mobile = testInfo.project.name === 'mobile';
    await openUnit(page);
    const count = box(page).locator('[data-guests]');
    const more = box(page).getByRole('button', { name: 'More guests' });
    const fewer = box(page).getByRole('button', { name: 'Fewer guests' });
    await expect(box(page).getByRole('group', { name: /Guests/ })).toContainText('Sleeps up to 3');
    await expect(count).toHaveText('2');

    await press(more, mobile);
    await expect(count).toHaveText('3');
    await expect(live(page)).toHaveText('3 guests.');
    await expect(more).toHaveAttribute('aria-disabled', 'true');
    await expect(page).toHaveURL(/\?u=almond&g=3$/);

    await press(more, mobile);
    await expect(count).toHaveText('3');
    await expect(live(page)).toHaveText('Almond Cottage sleeps up to 3.');

    await press(fewer, mobile);
    await press(fewer, mobile);
    await expect(count).toHaveText('1');
    await expect(fewer).toHaveAttribute('aria-disabled', 'true');
    await press(fewer, mobile);
    await expect(count).toHaveText('1');
    await expect(live(page)).toHaveText('Pick at least 1 guest.');

    // The house takes five.
    await openUnit(page, 'petrel-house');
    for (let turn = 0; turn < 5; turn += 1) await press(box(page).getByRole('button', { name: 'More guests' }), mobile);
    await expect(box(page).locator('[data-guests]')).toHaveText('5');
  });

  test('keyboard only: Tab to the calendar, arrow keys between days, Enter to pick, and on through the form, with a focus ring at every stop', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name === 'mobile', 'The keyboard walk is a desktop check.');
    await openUnit(page);

    const focused = async (): Promise<{ iso: string; outlined: boolean; stops: number }> =>
      page.evaluate(() => {
        const element = document.activeElement as HTMLElement;
        const style = getComputedStyle(element);
        return {
          iso: element.dataset.iso ?? '',
          outlined: style.outlineStyle !== 'none' && Number.parseFloat(style.outlineWidth) >= 2,
          stops: document.querySelectorAll('#book button[data-iso][tabindex="0"]').length,
        };
      });

    // The month has one Tab stop: the first day a stay can start on.
    await page.getByRole('button', { name: 'Next month' }).focus();
    await page.keyboard.press('Tab');
    const first = firstStart(almond, addDays(TODAY, -1));
    expect(await focused()).toEqual({ iso: first, outlined: true, stops: 1 });

    // Arrow keys move by a day and by a week, Home and End to the ends of the week.
    await page.keyboard.press('ArrowRight');
    expect((await focused()).iso).toBe(addDays(first, 1));
    await page.keyboard.press('ArrowDown');
    expect((await focused()).iso).toBe(addDays(first, 8));
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('ArrowLeft');
    expect(await focused()).toEqual({ iso: first, outlined: true, stops: 1 });
    await page.keyboard.press('End');
    expect(new Date(`${(await focused()).iso}T00:00:00Z`).getUTCDay()).toBe(6);
    await page.keyboard.press('Home');
    const home = (await focused()).iso;
    expect(home >= TODAY).toBe(true);

    // The arrow keys never leave the calendar: today is as far back as they go.
    for (let turn = 0; turn < 12; turn += 1) await page.keyboard.press('ArrowLeft');
    expect((await focused()).iso).toBe(TODAY);

    // Page Down turns the month and keeps the focus on the same day of it.
    await page.keyboard.press('PageDown');
    await expect(box(page).locator('[data-cal-title]')).toHaveText('January 2027');
    expect(await focused()).toEqual({ iso: '2027-01-07', outlined: true, stops: 1 });
    // Walking off the end of a month turns it too.
    await page.keyboard.press('PageUp');
    await page.keyboard.press('End');
    for (let turn = 0; turn < 26; turn += 1) await page.keyboard.press('ArrowRight');
    await expect(box(page).locator('[data-cal-title]')).toHaveText('January 2027');

    // Walk to a day a stay can start on, pick it with Enter, then two days on, pick check-out with Space.
    const start = firstStart(almond, '2026-12-31');
    const end = addDays(start, 2);
    for (let turn = 0; turn < 40 && (await focused()).iso !== start; turn += 1) {
      await page.keyboard.press((await focused()).iso < start ? 'ArrowRight' : 'ArrowLeft');
    }
    expect((await focused()).iso).toBe(start);
    await page.keyboard.press('Enter');
    await expect(day(page, start)).toHaveAttribute('data-role', 'in');
    // The month was drawn again, and the focus is still on the day that was pressed.
    expect(await focused()).toEqual({ iso: start, outlined: true, stops: 1 });
    await page.keyboard.press('ArrowRight');
    // One night is too short: Enter here says so and moves nothing.
    await page.keyboard.press('Enter');
    await expect(live(page)).toHaveText(`The shortest stay is 2 nights. Check-in is still ${dateLabel(start)}.`);
    expect((await focused()).iso).toBe(addDays(start, 1));
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Space');
    await expect(box(page).locator('[data-stay-out]')).toHaveText(dateLabel(end));
    expect(await focused()).toEqual({ iso: end, outlined: true, stops: 1 });
    const total = moneyLabel(priceStay(almond, start, end).totalCents);
    await expect(priceRows(page).last().locator('dd')).toHaveText(total);

    // Tab leaves the calendar in one press (no trap): Clear dates, then the guests, then the form.
    await page.keyboard.press('Tab');
    await expect(box(page).getByRole('button', { name: 'Clear dates' })).toBeFocused();
    expect((await focused()).outlined).toBe(true);
    await page.keyboard.press('Tab');
    await expect(box(page).getByRole('button', { name: 'Fewer guests' })).toBeFocused();
    expect((await focused()).outlined).toBe(true);
    await page.keyboard.press('Tab');
    await expect(box(page).getByRole('button', { name: 'More guests' })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(box(page).locator('[data-guests]')).toHaveText('3');
    await page.keyboard.press('Tab');
    await expect(page.getByRole('textbox', { name: 'Your name' })).toBeFocused();
    expect((await focused()).outlined).toBe(true);
    await page.keyboard.type('Grace Hopper');
    await page.keyboard.press('Tab');
    await page.keyboard.type('grace@example.com');
    await page.keyboard.press('Enter');
    await expect(page.locator('#pp-done-title')).toBeFocused();
    await expect(box(page).locator('[data-done-text]')).toHaveText(confirmation(priceStay(almond, start, end), 3, 'Grace Hopper'));

    // Starting again puts the focus on the calendar, and Shift+Tab from there goes back to the month buttons.
    await page.keyboard.press('Tab');
    await expect(box(page).getByRole('button', { name: 'Plan another stay' })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(box(page).locator('button[data-iso][tabindex="0"]')).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await expect(box(page).getByRole('button', { name: 'Next month' })).toBeFocused();
  });

  test('asking to book with no dates says what is missing and takes the focus to the calendar', async ({ page }, testInfo) => {
    const mobile = testInfo.project.name === 'mobile';
    await openUnit(page);
    await press(box(page).getByRole('button', { name: 'Send booking request' }), mobile);
    await expect(box(page).locator('[data-form-error]')).toHaveText('Pick your check-in and check-out dates first.');
    await expect(live(page)).toHaveText('Pick your check-in and check-out dates first.');
    await expect(box(page).locator('button[data-iso][tabindex="0"]')).toBeFocused();

    await pickDay(page, START, mobile);
    await expect(box(page).locator('[data-form-error]')).toHaveText('');
    await press(box(page).getByRole('button', { name: 'Send booking request' }), mobile);
    await expect(box(page).locator('[data-form-error]')).toHaveText('Pick your check-out date first.');
    await expect(day(page, START)).toBeFocused();
    await expect(box(page).locator('[data-done]')).toBeHidden();
  });
});

test.describe('the stay in the page address', () => {
  test('a shared link opens with the dates, the guests and the price, and junk in the address is ignored', async ({ page }) => {
    const policy = await watchPolicy(page);
    await openUnit(page, 'almond', `?u=almond&in=${START}&out=${END}&g=3&x=%3Cscript%3E`);
    await expect(box(page).locator('[data-stay-in]')).toHaveText(dateLabel(START));
    await expect(box(page).locator('[data-stay-out]')).toHaveText(dateLabel(END));
    await expect(box(page).locator('[data-guests]')).toHaveText('3');
    await expect(box(page).locator('[data-cal-title]')).toHaveText(monthLabel(monthOf(START)));
    await expect(day(page, START)).toHaveAttribute('data-role', 'in');
    await expect(priceRows(page).last().locator('dd')).toHaveText(TOTAL);
    await expect(box(page).locator('[data-stay-notice]')).toBeHidden();
    await expect(live(page)).toHaveText('');
    await expect(page).toHaveURL(new RegExp(`\\?u=almond&in=${START}&out=${END}&g=3$`));
    // The junk went nowhere: it is not in the page, and nothing tried to run.
    expect(await page.evaluate(() => document.documentElement.outerHTML.includes('x=%3Cscript') || document.documentElement.outerHTML.includes('x=<script'))).toBe(false);
    expect(await policy.violations()).toEqual([]);
    expect(policy.errors).toEqual([]);
  });

  test('campaign tags and an anchor survive every change, and nothing else does', async ({ page }, testInfo) => {
    const mobile = testInfo.project.name === 'mobile';
    await openUnit(page, 'almond', '?utm_source=flyer&junk=1&gclid=abc#book');
    await expect(page).toHaveURL(/\/almond\/\?utm_source=flyer&gclid=abc#book$/);
    await pickDay(page, START, mobile);
    await expect(page).toHaveURL(new RegExp(`\\?u=almond&in=${START}&g=2&utm_source=flyer&gclid=abc#book$`));
    await press(box(page).getByRole('button', { name: 'Clear dates' }), mobile);
    await expect(page).toHaveURL(/\/almond\/\?utm_source=flyer&gclid=abc#book$/);
  });

  test('a link whose dates have passed is announced, not dropped quietly: the place and the guests stay', async ({ page }) => {
    await openUnit(page, 'almond', '?u=almond&in=2026-11-02&out=2026-11-06&g=3');
    const said = `${dateLabel('2026-11-02')} has already passed. Pick new dates.`;
    await expect(live(page)).toHaveText(said);
    await expect(live(page)).toHaveAttribute('role', 'status');
    await expect(live(page)).toHaveAttribute('aria-live', 'polite');
    await expect(box(page).locator('[data-stay-notice]')).toBeVisible();
    await expect(box(page).locator('[data-stay-notice]')).toHaveText(said);
    await expect(box(page).locator('[data-guests]')).toHaveText('3');
    await expect(box(page).locator('[data-stay-in]')).toHaveText('Not picked yet');
    await expect(box(page).locator('[data-price-empty]')).toBeVisible();
    await expect(page).toHaveURL(/\?u=almond&g=3$/);
  });

  test('a link with a night that is now booked names the night, and one made for another place says so', async ({ page }, testInfo) => {
    const mobile = testInfo.project.name === 'mobile';
    const from = beforeBooking(almond);
    await openUnit(page, 'almond', `?u=almond&in=${from}&out=${addDays(from, 4)}&g=2`);
    const said = `Almond Cottage is already booked on the night of ${dateLabel(addDays(from, 2))}. Pick dates that do not cross it.`;
    await expect(live(page)).toHaveText(said);
    await expect(box(page).locator('[data-stay-notice]')).toHaveText(said);
    await expect(box(page).locator('[data-stay-in]')).toHaveText('Not picked yet');
    // The notice goes once the visitor picks something.
    await pickDay(page, START, mobile);
    await expect(box(page).locator('[data-stay-notice]')).toBeHidden();

    await openUnit(page, 'almond', `?u=garden-1&in=2027-02-30&g=9`);
    await expect(box(page).locator('[data-stay-notice]')).toHaveText(
      'That link was made for Garden Room 1. This page is Almond Cottage, so the dates were checked again here. Almond Cottage sleeps up to 3, so the guests are set to 3. The dates in that link could not be read. Pick your dates again.',
    );
    await expect(live(page)).toContainText('That link was made for Garden Room 1.');
    await expect(box(page).locator('[data-guests]')).toHaveText('3');
  });

  /** From now on the browser turns down every change to the page address, as some do after too many of them. */
  const REFUSE = (): void => {
    window.history.replaceState = () => {
      throw new DOMException('Too many calls', 'SecurityError');
    };
  };

  test('if the browser starts refusing to change the page address, the planner still works', async ({ page }, testInfo) => {
    const mobile = testInfo.project.name === 'mobile';
    const warnings: string[] = [];
    page.on('console', (message) => {
      if (message.type() === 'warning') warnings.push(message.text());
    });
    await openUnit(page);
    await page.evaluate(REFUSE);
    const share = box(page).locator('[data-share-note]');
    await expect(share).toHaveText("Your dates are kept in this page's address, so you can copy the link and share it.");
    await expect(share).toBeVisible();
    await pickDay(page, START, mobile);
    await pickDay(page, END, mobile);
    await expect(priceRows(page).last().locator('dd')).toHaveText(TOTAL);
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toContain('[petrel]');
    // The address was not written, so the page no longer says the link can be shared.
    await expect(share).toBeHidden();
    await expect(page).not.toHaveURL(/in=/);
  });

  test('if the browser refuses to change the page address from the moment the page opens, the page is still there', async ({ page }) => {
    // NOT MET TODAY, and marked so: this test is expected to fail, and Playwright will say so the day it passes.
    // This is the earlier site's test as it was: the refusal is in place before the page's own scripts run. There
    // the planner started and carried on. Here the framework's router writes the page address itself as it starts
    // (Next.js keeps its notes in history.state). When that write is refused the error is not caught anywhere, the
    // whole page that the server sent is taken down, and Next.js puts up its own plain screen ("This page couldn't
    // load"), whose inline style the page's policy then blocks. Nothing in src/ makes that write, and there is no
    // src/app/global-error.tsx to put a page of our own up. What to do about it is the owner's decision (N5 report).
    test.fail();
    await page.addInitScript(REFUSE);
    await page.clock.setFixedTime(NOW);
    await page.goto(unitPage('almond'));
    await page.waitForLoadState('networkidle');
    // The least that should hold: the page the server sent is still on show, with its rates.
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Almond Cottage', { timeout: 2000 });
    await expect(page.locator('#book')).toBeVisible({ timeout: 2000 });
  });

  test('a link with a check-in that no check-out can follow says so, and does not restore it', async ({ page }) => {
    // The first free night after today whose next night is booked.
    let gap = '';
    for (let offset = 1; offset < 300 && !gap; offset += 1) {
      const iso = addDays(TODAY, offset);
      if (!isBooked(almond, iso) && isBooked(almond, addDays(iso, 1))) gap = iso;
    }
    await openUnit(page, 'almond', `?u=almond&in=${gap}&g=2`);
    const said = `A stay cannot start on ${dateLabel(gap)}. The shortest stay is 2 nights and the next night is booked.`;
    await expect(box(page).locator('[data-stay-notice]')).toHaveText(said);
    await expect(live(page)).toHaveText(said);
    await expect(box(page).locator('[data-stay-in]')).toHaveText('Not picked yet');
    await expect(page).not.toHaveURL(/in=/);
  });
});

test.describe('which places are free for my dates', () => {
  const stay: Stay = { unit: null, checkIn: START, checkOut: addDays(START, 3), guests: 2 };

  for (const path of [`${SITE}/`, STAY]) {
    test(`${path} takes dates and guests, says which places are free, and opens one with the dates filled in`, async ({ page }, testInfo) => {
      const mobile = testInfo.project.name === 'mobile';
      const errors = watch(page);
      await page.clock.setFixedTime(NOW);
      await page.goto(path);
      const finder = page.locator('[data-stay-finder]');
      await expect(finder).toHaveAttribute('data-enhanced', '');
      await expect(finder.getByRole('heading', { name: 'Check your dates' })).toBeVisible();
      const status = finder.getByRole('status');
      await expect(status).toHaveText('Pick a check-in and a check-out date to see which places are free.');
      const rows = finder.locator('a[data-unit]');
      await expect(rows).toHaveCount(6);
      await expect(rows.first()).toHaveAttribute('href', unitPage('garden-1'));
      await expect(rows.first()).toContainText('From $95');

      const checkIn = finder.getByLabel('Check-in');
      const checkOut = finder.getByLabel('Check-out');
      await expect(checkIn).toHaveAttribute('min', TODAY);
      await checkIn.fill(START);
      await expect(status).toHaveText('Now pick a check-out date.');
      await checkOut.fill(addDays(START, 1));
      await expect(status).toHaveText('The shortest stay is 2 nights.');
      await checkOut.fill(addDays(START, 3));

      const found = findStays(stay, TODAY);
      await expect(status).toHaveText(finderLine(found, stay));
      for (const row of found.rows) {
        const link = finder.locator(`a[data-unit="${row.unit.id}"]`);
        await expect(link).toHaveAttribute('href', row.href);
        await expect(link).toHaveAttribute('data-state', row.state);
        await expect(link.locator('[data-unit-text]')).toHaveText(row.text);
      }
      await expect(page).toHaveURL(new RegExp(`\\?in=${START}&out=${addDays(START, 3)}&g=2$`));
      // The longer lines stay inside their pills.
      const spill = await rows.evaluateAll((items) =>
        items.filter((item) => {
          const edge = item.getBoundingClientRect();
          return [...item.querySelectorAll('span')].some((span) => span.getBoundingClientRect().right > edge.right - 8 || span.getBoundingClientRect().left < edge.left + 8);
        }).length,
      );
      expect(spill).toBe(0);
      // A place that is not free is told apart by its dashed edge as well as its words.
      const taken = found.rows.find((row) => row.state === 'booked');
      if (taken) expect(await finder.locator(`a[data-unit="${taken.unit.id}"]`).evaluate((element) => getComputedStyle(element).borderTopStyle)).toBe('dashed');

      // Four guests: only the house is big enough.
      await press(finder.getByRole('button', { name: 'More guests' }), mobile);
      await press(finder.getByRole('button', { name: 'More guests' }), mobile);
      await expect(finder.locator('[data-guests]')).toHaveText('4');
      await expect(status).toContainText('4 guests.');
      await expect(finder.locator('a[data-unit="almond"] [data-unit-text]')).toHaveText('Sleeps 3');
      await press(finder.getByRole('button', { name: 'Fewer guests' }), mobile);
      await press(finder.getByRole('button', { name: 'Fewer guests' }), mobile);

      expect(await axeViolations(page)).toEqual([]);
      expect(await inlineStyles(page)).toBe(0);
      expect(await overflow(page)).toBeLessThanOrEqual(0);

      // Open a free place: its page has the same dates and the whole price.
      const free = found.rows.find((row) => row.state === 'free');
      if (!free) throw new Error('nothing free');
      await press(finder.locator(`a[data-unit="${free.unit.id}"]`), mobile);
      await expect(page).toHaveURL(new RegExp(`/stay/${free.unit.id}/\\?u=${free.unit.id}&in=${START}&out=${addDays(START, 3)}&g=2$`));
      await expect(page.locator('[data-stay-box]')).toHaveAttribute('data-enhanced', '');
      await expect(box(page).locator('[data-stay-in]')).toHaveText(dateLabel(START));
      await expect(box(page).locator('[data-stay-out]')).toHaveText(dateLabel(addDays(START, 3)));
      await expect(priceRows(page).last().locator('dd')).toHaveText(moneyLabel(priceStay(free.unit, START, addDays(START, 3)).totalCents));
      await expect(box(page).locator('[data-stay-notice]')).toBeHidden();
      expect(errors).toEqual([]);
    });
  }

  test('a stale link to the Stay page says why its dates are gone, and keeps the guests', async ({ page }) => {
    await page.clock.setFixedTime(NOW);
    await page.goto(`${STAY}?in=2026-11-02&out=2026-11-06&g=4`);
    const finder = page.locator('[data-stay-finder]');
    await expect(finder.getByRole('status')).toHaveText(
      `${dateLabel('2026-11-02')} has already passed. Pick new dates. Pick a check-in and a check-out date to see which places are free.`,
    );
    await expect(finder.locator('[data-guests]')).toHaveText('4');
    await expect(finder.getByLabel('Check-in')).toHaveValue('');
    await expect(page).toHaveURL(/\/stay\/\?g=4$/);
  });

  test('more guests than a place sleeps: its link carries them, and its page brings them down and says so', async ({ page }, testInfo) => {
    const mobile = testInfo.project.name === 'mobile';
    await page.clock.setFixedTime(NOW);
    await page.goto(`${SITE}/`);
    const finder = page.locator('[data-stay-finder]');
    await expect(finder).toHaveAttribute('data-enhanced', '');
    await press(finder.getByRole('button', { name: 'More guests' }), mobile);
    await press(finder.getByRole('button', { name: 'More guests' }), mobile);
    await expect(finder.locator('[data-guests]')).toHaveText('4');
    const link = finder.locator('a[data-unit="almond"]');
    await expect(link).toHaveAttribute('href', unitPage('almond', '?u=almond&g=4'));
    await press(link, mobile);
    await expect(page.locator('[data-stay-box]')).toHaveAttribute('data-enhanced', '');
    const said = 'Almond Cottage sleeps up to 3, so the guests are set to 3.';
    await expect(box(page).locator('[data-stay-notice]')).toHaveText(said);
    await expect(live(page)).toHaveText(said);
    await expect(box(page).locator('[data-guests]')).toHaveText('3');
  });

  test('a link with more guests than the biggest place says how many it sleeps', async ({ page }) => {
    await page.clock.setFixedTime(NOW);
    await page.goto(`${STAY}?g=9`);
    const finder = page.locator('[data-stay-finder]');
    await expect(finder.getByRole('status')).toHaveText(
      'Our biggest place sleeps 5, so the guests are set to 5. Pick a check-in and a check-out date to see which places are free.',
    );
    await expect(finder.locator('[data-guests]')).toHaveText('5');
  });

  test('every place has room for a short stay in the weeks ahead, so the list always has something free to show', () => {
    for (const home of UNITS) expect(firstStart(home) < addDays(TODAY, 60)).toBe(true);
  });
});

test.describe('the planner says so when something goes wrong', () => {
  /** Keeps every change to a line that is read out, in order, so a test can see it being emptied and filled again. */
  async function record(region: Locator): Promise<() => Promise<string[]>> {
    await region.evaluate((element) => {
      const said: string[] = [];
      (window as unknown as { ppSaid: string[] }).ppSaid = said;
      new MutationObserver(() => said.push(element.textContent ?? '')).observe(element, { childList: true, characterData: true, subtree: true });
    });
    return () => region.evaluate(() => (window as unknown as { ppSaid: string[] }).ppSaid);
  }

  test('the same refusal twice in a row is read out twice: the line is emptied, then filled again', async ({ page }, testInfo) => {
    const mobile = testInfo.project.name === 'mobile';
    await openUnit(page);
    let booked = '';
    for (let offset = 1; offset < 300 && !booked; offset += 1) if (isBooked(almond, addDays(TODAY, offset))) booked = addDays(TODAY, offset);
    await showMonth(page, booked, mobile);
    const said = await record(live(page));
    const refusal = `Almond Cottage is already booked on the night of ${dateLabel(booked)}. Pick dates that do not cross it.`;
    await press(day(page, booked), mobile);
    await expect(live(page)).toHaveText(refusal);
    await press(day(page, booked), mobile);
    await expect.poll(async () => (await said()).slice(-3)).toEqual([refusal, '', refusal]);
    await expect(hint(page)).toHaveText(refusal);

    // The line about the places on the home page does the same.
    await page.goto(`${SITE}/?g=5`);
    const finder = page.locator('[data-stay-finder]');
    await expect(finder).toHaveAttribute('data-enhanced', '');
    const status = finder.locator('[data-finder-status]');
    const line = 'Our biggest place sleeps 5. Pick a check-in and a check-out date to see which places are free.';
    await press(finder.getByRole('button', { name: 'More guests' }), mobile);
    await expect(status).toHaveText(line);
    const heard = await record(status);
    await press(finder.getByRole('button', { name: 'More guests' }), mobile);
    await expect.poll(async () => (await heard()).slice(-2)).toEqual(['', line]);
  });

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

  test('if the planner breaks as it starts, the plain rates box stays, its button stays off and the console says why', async ({ page }) => {
    const errors = watch(page);
    await breakFrames(page);
    // A stale link, so the planner has something to say as it starts.
    await page.goto(unitPage('almond', '?u=almond&in=2026-11-02&out=2026-11-06'));
    await expect.poll(() => errors.join(' ')).toContain('[petrel]');
    expect(errors.join(' ')).toContain('broken on purpose');
    const plain = page.locator('#book');
    await expect(plain).not.toHaveAttribute('data-enhanced', '');
    await expect(plain.getByRole('heading', { name: 'Rates for Almond Cottage' })).toBeVisible();
    await expect(plain.getByText('$165 a night', { exact: true })).toBeVisible();
    await expect(plain.locator('[data-cal]')).toBeHidden();
    await expect(plain.getByRole('button', { name: 'Send booking request' })).toBeDisabled();
    await expect(plain.getByText('This form needs JavaScript, so its button is switched off. It sends nothing.')).toBeVisible();
  });

  test('if the dates check breaks as it starts, the plain list of places stays and the console says why', async ({ page }) => {
    const errors = watch(page);
    await breakFrames(page);
    await page.goto(`${SITE}/`);
    await expect.poll(() => errors.join(' ')).toContain('[petrel]');
    const quick = page.locator('[data-stay-finder]');
    await expect(quick).not.toHaveAttribute('data-enhanced', '');
    await expect(quick.getByRole('heading', { name: 'Start with a place' })).toBeVisible();
    await expect(quick.locator('input[type="date"]').first()).toBeHidden();
    await expect(quick.locator('a[data-unit="almond"]')).toHaveAttribute('href', unitPage('almond'));
  });

  test('a page left open past midnight reads the date again: days that passed are closed and dates that passed are let go, out loud', async ({ page }, testInfo) => {
    const mobile = testInfo.project.name === 'mobile';
    const errors = watch(page);
    await openUnit(page);
    await pickDay(page, START, mobile);
    await pickDay(page, END, mobile);
    await expect(priceRows(page).last().locator('dd')).toHaveText(TOTAL);

    // The next morning nothing has passed: the stay and its price are kept.
    await page.clock.setFixedTime(new Date(`${addDays(TODAY, 1)}T08:00:00`));
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await showMonth(page, TODAY, mobile);
    await expect(day(page, TODAY)).toHaveCount(0);
    await expect(day(page, addDays(TODAY, 1))).toHaveCount(1);
    await expect(priceRows(page).last().locator('dd')).toHaveText(TOTAL);
    await expect(box(page).locator('[data-stay-notice]')).toBeHidden();

    // The morning after check-in the dates have passed.
    await page.clock.setFixedTime(new Date(`${addDays(START, 1)}T08:00:00`));
    await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })));
    const said = `${dateLabel(START)} has already passed. Pick new dates.`;
    await expect(box(page).locator('[data-stay-notice]')).toHaveText(said);
    await expect(live(page)).toHaveText(said);
    await expect(box(page).locator('[data-stay-in]')).toHaveText('Not picked yet');
    await expect(box(page).locator('[data-price-empty]')).toBeVisible();
    await expect(page).not.toHaveURL(/in=/);
    await showMonth(page, START, mobile);
    await expect(day(page, START)).toHaveCount(0);

    // The dates check on the home page moves its first day too.
    await page.clock.setFixedTime(NOW);
    await page.goto(`${SITE}/`);
    const finder = page.locator('[data-stay-finder]');
    await expect(finder.getByLabel('Check-in')).toHaveAttribute('min', TODAY);
    await page.clock.setFixedTime(new Date(`${addDays(TODAY, 1)}T08:00:00`));
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await expect(finder.getByLabel('Check-in')).toHaveAttribute('min', addDays(TODAY, 1));
    expect(errors).toEqual([]);
  });
});

test.describe('the planner on a phone', () => {
  test('390px: every day is at least 44px, the bar leads to the box, nothing covers a control and the page never scrolls sideways', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'mobile', 'A phone check.');
    await openUnit(page);
    await expect(bar(page).locator('[data-bar-go]')).toHaveText('Pick dates');
    await bar(page).getByRole('link', { name: 'Pick dates' }).tap();
    await expect(box(page).getByRole('heading', { name: 'Book Almond Cottage' })).toBeInViewport();

    await pickDay(page, START, true);
    const small = await page.evaluate(() => {
      const found: string[] = [];
      for (const element of document.querySelectorAll<HTMLElement>('#book button, #book a, #book input, [data-stay-bar] a')) {
        const rect = element.getBoundingClientRect();
        if (rect.width <= 1 || rect.height <= 1) continue;
        if (element.tagName === 'A' && getComputedStyle(element).display === 'inline') continue;
        if (rect.height < 44 || rect.width < 44) found.push(`${element.tagName} "${(element.getAttribute('aria-label') ?? element.textContent ?? '').trim().slice(0, 40)}" ${Math.round(rect.width)}x${Math.round(rect.height)}`);
      }
      return found;
    });
    expect(small).toEqual([]);
    expect(await overflow(page)).toBeLessThanOrEqual(0);

    // The grid stays inside the box, and the words in a cell are at least 12px.
    const fit = await page.evaluate(() => {
      const grid = (document.querySelector('#book .pp-cal-grid') as HTMLElement).getBoundingClientRect();
      const frame = (document.querySelector('#book') as HTMLElement).getBoundingClientRect();
      const tagged = document.querySelector('#book .pp-day[data-role="in"]') as HTMLElement;
      return { inside: grid.left >= frame.left && grid.right <= frame.right, tag: Number.parseFloat(getComputedStyle(tagged, '::after').fontSize) };
    });
    expect(fit.inside).toBe(true);
    expect(fit.tag).toBeGreaterThanOrEqual(12);

    // A day in the middle of the screen is never under the bar or the strip: a tap on it lands on it.
    await pickDay(page, END, true);
    await expect(bar(page).locator('[data-bar-main]')).toHaveText(`Total ${TOTAL}`);
    await expect(bar(page)).toBeInViewport();
    await expect(page.getByRole('complementary', { name: 'About this sample site' })).toBeInViewport();
  });

  test('other window sizes: the planner works and never scrolls sideways', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop', 'Sizes are set by hand here.');
    for (const width of [360, 768, 1024]) {
      await page.setViewportSize({ width, height: 800 });
      await openUnit(page);
      await pickDay(page, START, false);
      await pickDay(page, END, false);
      await expect(priceRows(page).last().locator('dd')).toHaveText(TOTAL);
      expect(await overflow(page), `${width}px`).toBeLessThanOrEqual(0);
    }
  });
});

test.describe('the planner has no axe errors', () => {
  test('at every stage: the calendar open, check-in picked, a press turned down, the price, the form errors and the confirmation', async ({ page }, testInfo) => {
    const mobile = testInfo.project.name === 'mobile';
    await openUnit(page);
    await page.evaluate(() => document.fonts.ready);
    await box(page).scrollIntoViewIfNeeded();
    expect(await axeViolations(page), 'calendar open').toEqual([]);

    await pickDay(page, START, mobile);
    expect(await axeViolations(page), 'check-in picked').toEqual([]);

    await press(day(page, addDays(START, 1)), mobile);
    await expect(hint(page)).toHaveAttribute('data-refused', '');
    expect(await axeViolations(page), 'a press turned down').toEqual([]);

    await pickDay(page, END, mobile);
    expect(await axeViolations(page), 'priced').toEqual([]);

    await press(box(page).getByRole('button', { name: 'More guests' }), mobile);
    await press(box(page).getByRole('button', { name: 'Send booking request' }), mobile);
    await expect(page.locator('#pp-name-error')).not.toHaveText('');
    expect(await axeViolations(page), 'form errors').toEqual([]);

    await page.getByRole('textbox', { name: 'Your name' }).fill('Ada');
    await page.getByRole('textbox', { name: 'Email' }).fill('ada@example.com');
    await press(box(page).getByRole('button', { name: 'Send booking request' }), mobile);
    await expect(box(page).locator('[data-done]')).toBeVisible();
    expect(await axeViolations(page), 'confirmation').toEqual([]);

    // A stale link, with its notice on show.
    await openUnit(page, 'studio-1', '?u=studio-1&in=2026-11-02&out=2026-11-06&g=2');
    await expect(box(page).locator('[data-stay-notice]')).toBeVisible();
    expect(await axeViolations(page), 'stale link').toEqual([]);

    // The last month of the calendar, where days past its end are plain text.
    await showMonth(page, addDays(TODAY, BOOK_AHEAD_DAYS), mobile);
    expect(await axeViolations(page), 'last month').toEqual([]);
  });
});

test.describe('reduced motion', () => {
  test.use({ reducedMotion: 'reduce' });

  test('the planner works the same', async ({ page }, testInfo) => {
    const mobile = testInfo.project.name === 'mobile';
    await openUnit(page);
    await pickDay(page, START, mobile);
    await pickDay(page, END, mobile);
    await expect(priceRows(page).last().locator('dd')).toHaveText(TOTAL);
  });
});

test.describe('no script', () => {
  test('a place page shows its rates and a form that is switched off, and says why', async ({ browser }, testInfo) => {
    const context = await browser.newContext({ ...testInfo.project.use, javaScriptEnabled: false });
    const page = await context.newPage();
    await page.goto(unitPage('almond'));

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
    // Nothing that needs the script is on show.
    await expect(plain.locator('[data-cal]')).toBeHidden();
    await expect(plain.locator('[data-guests-group]')).toBeHidden();
    await expect(plain.locator('[data-price-empty]')).toBeHidden();
    await expect(plain.getByText("Your dates are kept in this page's address")).toBeHidden();

    // The form is there, switched off, and says so.
    await expect(plain.getByRole('textbox', { name: 'Your name' })).toBeVisible();
    await expect(plain.getByRole('textbox', { name: 'Email' })).toBeVisible();
    await expect(plain.getByRole('button', { name: 'Send booking request' })).toBeDisabled();
    await expect(plain.getByText('This form needs JavaScript, so its button is switched off. It sends nothing.')).toBeVisible();
    await expect(plain.getByText('The form works, but it sends nothing and no room is held.')).toBeHidden();
    await expect(plain.getByText('Sample booking. On your site this connects to the booking engine you choose. We never handle cards.')).toBeVisible();
    await expect(plain.getByRole('link', { name: '(876) 555-0167' })).toBeVisible();
    await expect(plain.getByRole('link', { name: 'Rates and policies' })).toHaveAttribute('href', `${SITE}/rates/`);
    await expect(page.locator('[data-stay-bar] [data-bar-go]')).toHaveText('See rates');
    await expect(page.locator('[data-stay-bar] [data-bar-go]')).toHaveAttribute('href', '#book');

    // The home page keeps its list of places as plain links, and the Stay page lists every place itself.
    await page.goto(`${SITE}/`);
    const quick = page.locator('[data-stay-finder]');
    await expect(quick.getByRole('heading', { name: 'Start with a place' })).toBeVisible();
    await expect(quick.locator('input[type="date"]').first()).toBeHidden();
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
    await expect(quick.locator('a[data-unit="almond"]')).toHaveAttribute('href', unitPage('almond'));
    await expect(quick.locator('a[data-unit="almond"]')).toContainText('From $165');
    await page.goto(STAY);
    await expect(page.locator('[data-stay-finder]')).toBeHidden();
    await expect(page.locator('.pp-stays > li')).toHaveCount(6);
    await context.close();
  });

  test('if the script is blocked, the plain box stays and its button stays off', async ({ page }) => {
    await page.route('**/*.js', (route) => route.abort());
    await page.goto(unitPage('almond'));
    await expect(page.locator('[data-stay-box]')).not.toHaveAttribute('data-enhanced', '');
    await expect(page.locator('#book').getByRole('button', { name: 'Send booking request' })).toBeDisabled();
    await expect(page.locator('#book').getByText('This form needs JavaScript, so its button is switched off. It sends nothing.')).toBeVisible();
    await expect(page.locator('#book').getByText('$165 a night', { exact: true })).toBeVisible();
    // The plain box, as it is with no script, has no axe errors either.
    await page.locator('#book').scrollIntoViewIfNeeded();
    expect(await axeViolations(page)).toEqual([]);
  });
});
