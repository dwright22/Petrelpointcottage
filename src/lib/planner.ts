/**
 * Petrel Point Cottages: what the stay planner does with a press, a key or a
 * page address. The rules of a stay (what is booked, what a stay costs, what
 * is wrong with a pair of dates) are in ./booking. This file sits between
 * those rules and the page: it turns one press into the next stay and a
 * sentence to read out, lays a month out as cells, and writes the price rows.
 *
 * Everything here is a pure function, so it is unit tested with no browser.
 * Nothing reads the clock: the caller passes today's date in.
 */
import {
  BASE,
  BOOK_AHEAD_DAYS,
  DEFAULT_GUESTS,
  DIRECT_LABEL,
  EMPTY,
  MAX_NIGHTS,
  MIN_NIGHTS,
  MONTHS,
  PRICE_LABEL,
  SEASONS,
  TAX_LABEL,
  UNITS,
  type Issue,
  type Quote,
  type QuoteResult,
  type Restored,
  type Stay,
  type Unit,
  addDays,
  checkOuts,
  dateLabel,
  dayFor,
  moneyLabel,
  nightsBetween,
  parseIso,
  parseStay,
  priceStay,
  quote,
  stayIssue,
  staySearch,
  unit,
} from './booking';

const nightsLabel = (nights: number): string => `${nights} ${nights === 1 ? 'night' : 'nights'}`;
const guestsLabel = (guests: number): string => `${guests} ${guests === 1 ? 'guest' : 'guests'}`;
const lowest = (home: Unit): number => Math.min(home.rate.low, home.rate.high);

/** The nights between two dates. It throws when either is not a date, so "0 nights" is never said for dates that could not be read. */
function nightsOf(checkIn: string, checkOut: string): number {
  const nights = nightsBetween(checkIn, checkOut);
  if (nights === null) throw new Error(`Not a stay: ${checkIn} to ${checkOut}`);
  return nights;
}

/** "4 nights in Almond Cottage, 2 guests. Total $818.40, example price." */
export function stayLine(price: Quote, guests: number): string {
  return `${nightsLabel(price.nights)} in ${price.unit.name}, ${guestsLabel(guests)}. Total ${moneyLabel(price.totalCents)}, example price.`;
}

/* ---------- One press at a time ---------- */

export type Action = { type: 'day'; iso: string } | { type: 'guests'; guests: number } | { type: 'clear' };

/** What a press did: the stay after it, whether that is a different stay, and one sentence to read out. */
export interface Step {
  stay: Stay;
  changed: boolean;
  say: string;
}

const same = (stay: Stay, say: string): Step => ({ stay, changed: false, say });

/**
 * A press on a day of the calendar.
 *
 * With no check-in yet, or with both dates picked, the day becomes check-in
 * (a new stay). With check-in picked and no check-out: the same day again
 * lets go of it, an earlier day moves check-in there, and a later day becomes
 * check-out when it makes a stay that passes. A press that cannot be taken
 * changes nothing and says why, in the words ./booking gives for it.
 */
function pressDay(stay: Stay, iso: string, today: string): Step {
  const home = stay.unit === null ? undefined : unit(stay.unit);
  // The calendar is only ever drawn for a place on the list. If a press arrives with none, say so.
  if (!home) return same(stay, 'Pick a place to stay first.');
  if (parseIso(iso) === null) return same(stay, 'That date could not be read. Pick a day on the calendar.');
  const { checkIn, checkOut } = stay;

  if (checkIn !== null && checkOut === null) {
    if (iso === checkIn) return { stay: { ...stay, checkIn: null }, changed: true, say: 'Check-in cleared. Pick your check-in date.' };
    if (iso > checkIn) {
      const next: Stay = { ...stay, checkOut: iso };
      const wrong = stayIssue(next, today);
      if (wrong) return same(stay, `${wrong.message} Check-in is still ${dateLabel(checkIn)}.`);
      return { stay: next, changed: true, say: `Check-out ${dateLabel(iso)}. ${stayLine(priceStay(home, checkIn, iso), stay.guests)}` };
    }
  }

  // A new check-in. What is already picked is kept when the day cannot start a stay.
  const kept = checkOut !== null ? ' Your dates are unchanged.' : checkIn !== null ? ` Check-in is still ${dateLabel(checkIn)}.` : '';
  const next: Stay = { ...stay, checkIn: iso, checkOut: null };
  // This also turns down a free night with a booked night straight after it (see stayIssue in ./booking).
  const wrong = stayIssue(next, today);
  if (wrong) return same(stay, `${wrong.message}${kept}`);
  return { stay: next, changed: true, say: `Check-in ${dateLabel(iso)}. Now pick your check-out date.` };
}

/** The one place the stay changes. A stay that passes always comes out as a stay that passes. */
export function reduce(stay: Stay, action: Action, today: string): Step {
  switch (action.type) {
    case 'day':
      return pressDay(stay, action.iso, today);
    case 'guests': {
      // Only the guests are checked, so the number can change while dates are still being typed.
      const wrong = stayIssue({ unit: stay.unit, checkIn: null, checkOut: null, guests: action.guests }, today);
      if (wrong) return same(stay, wrong.message);
      const next: Stay = { ...stay, guests: action.guests };
      const priced = quote(next, today);
      const say = `${guestsLabel(action.guests)}.${priced.ok ? ` ${stayLine(priced.quote, action.guests)}` : ''}`;
      return { stay: next, changed: next.guests !== stay.guests, say };
    }
    case 'clear':
      if (stay.checkIn === null && stay.checkOut === null) return same(stay, 'There are no dates to clear.');
      return { stay: { ...stay, checkIn: null, checkOut: null }, changed: true, say: 'Dates cleared. Pick your check-in date.' };
  }
}

/* ---------- The calendar ---------- */

const MONTH = /^(\d{4})-(\d{2})$/;

/** "2027-01" for any date in January 2027. */
export function monthOf(iso: string): string {
  return iso.slice(0, 7);
}

/** The month this many months later (or earlier, for a negative number). */
export function addMonths(month: string, by: number): string {
  const match = MONTH.exec(month);
  if (!match) throw new Error(`Not a month: ${month}`);
  const index = Number(match[1]) * 12 + Number(match[2]) - 1 + by;
  return `${String(Math.floor(index / 12)).padStart(4, '0')}-${String((index % 12) + 1).padStart(2, '0')}`;
}

/** "January 2027". It throws for anything that is not a month, so a blank title is never shown. */
export function monthLabel(month: string): string {
  const match = MONTH.exec(month);
  const name = match ? MONTHS[Number(match[2]) - 1] : undefined;
  if (!match || name === undefined) throw new Error(`Not a month: ${month}`);
  return `${name} ${match[1]}`;
}

/** The last date on the calendar: the last day anyone can check out. */
const lastDay = (today: string): string => addDays(today, BOOK_AHEAD_DAYS);

/** The months the calendar can show: this month to the month of the last check-out date. */
export function monthRange(today: string): { first: string; last: string } {
  return { first: monthOf(today), last: monthOf(lastDay(today)) };
}

/** A month the calendar can show: the one asked for, or the nearest end of the range. */
export function clampMonth(month: string, today: string): string {
  const { first, last } = monthRange(today);
  if (!MONTH.test(month) || parseIso(`${month}-01`) === null || month < first) return first;
  return month > last ? last : month;
}

function weekday(iso: string): number {
  const ms = parseIso(iso);
  if (ms === null) throw new Error(`Not a date: ${iso}`);
  return new Date(ms).getUTCDay();
}

function daysIn(month: string): number {
  let days = 28;
  while (parseIso(`${month}-${days + 1}`) !== null) days += 1;
  return days;
}

/** How a day stands in the stay being picked. */
export type Role = 'in' | 'out' | 'between' | null;

/** One day of the month on show. */
export interface Cell {
  iso: string;
  /** The day of the month, 1 to 31. */
  number: number;
  /** Inside the calendar (today to the last check-out date). Other days are shown as plain text. */
  button: boolean;
  /** The night that starts on this day is taken in the sample calendar. */
  booked: boolean;
  /** Pressing it now changes the stay. */
  pick: boolean;
  role: Role;
  /** The full spoken name: "Tuesday 12 January 2027, check-in". */
  name: string;
}

/** Why a day after check-in cannot be check-out, said in a few words. */
function noCheckOut(stay: Stay, iso: string, today: string): string {
  switch (stayIssue({ ...stay, checkOut: iso }, today)?.problem) {
    case 'min-nights':
      return `too soon to check out, the shortest stay is ${MIN_NIGHTS} nights`;
    case 'max-nights':
      return `more than ${MAX_NIGHTS} nights after check-in`;
    case 'booked':
      return 'a booked night is in the way';
    default:
      return 'not open for check-out';
  }
}

function cellFor(home: Unit, iso: string, stay: Stay, outs: readonly string[], today: string): Cell {
  const last = lastDay(today);
  const day = dayFor(home, iso, today);
  const { checkIn, checkOut } = stay;
  const base = { iso, number: Number(iso.slice(8, 10)), booked: day.status === 'booked' };
  const named = (button: boolean, pick: boolean, role: Role, state: string): Cell => ({ ...base, button, pick, role, name: `${day.label}, ${state}` });

  if (iso < today) return named(false, false, null, 'passed');
  if (iso > last) return named(false, false, null, 'not open for booking yet');
  if (iso === checkIn) return named(true, checkOut === null || day.checkIn, 'in', 'check-in');
  if (iso === checkOut) return named(true, day.checkIn, 'out', 'check-out');
  if (checkIn !== null && checkOut !== null && iso > checkIn && iso < checkOut) return named(true, day.checkIn, 'between', 'part of your stay');

  if (checkIn !== null && checkOut === null && iso > checkIn) {
    if (outs.includes(iso)) return named(true, true, null, `check out here for ${nightsLabel(nightsOf(checkIn, iso))}`);
    return named(true, false, null, noCheckOut(stay, iso, today));
  }

  if (day.checkIn) return named(true, true, null, 'free');
  if (day.status === 'booked') return named(true, false, null, 'booked');
  if (day.status === 'closed' || addDays(iso, MIN_NIGHTS) > last) return named(true, false, null, 'check-out only');
  return named(true, false, null, `free, but too short a gap for a ${MIN_NIGHTS} night stay`);
}

/**
 * One month of one unit's calendar, as weeks that run Sunday to Saturday.
 * The gaps before the 1st and after the last day are null. It throws for
 * anything that is not a month, so an empty calendar is never drawn.
 */
export function monthCells(home: Unit, month: string, stay: Stay, today: string): (Cell | null)[][] {
  const first = `${month}-01`;
  if (!MONTH.test(month) || parseIso(first) === null) throw new Error(`Not a month: ${month}`);
  const outs = stay.checkIn !== null && stay.checkOut === null ? checkOuts(home, stay.checkIn, today) : [];
  const cells: (Cell | null)[] = Array.from({ length: weekday(first) }, () => null);
  for (let day = 0; day < daysIn(month); day += 1) cells.push(cellFor(home, addDays(first, day), stay, outs, today));
  while (cells.length % 7) cells.push(null);
  const weeks: (Cell | null)[][] = [];
  for (let at = 0; at < cells.length; at += 7) weeks.push(cells.slice(at, at + 7));
  return weeks;
}

/**
 * Where a key takes the focus from this day: the arrow keys by a day or a
 * week, Home and End to the ends of the week, Page Up and Page Down by a
 * month. It never leaves the calendar (today to the last check-out date).
 * Null for any other key, and for a date that is not one.
 */
export function moveDay(iso: string, key: string, today: string): string | null {
  if (parseIso(iso) === null) return null;
  const byMonth = (by: number): string => {
    const month = addMonths(monthOf(iso), by);
    return `${month}-${String(Math.min(Number(iso.slice(8, 10)), daysIn(month))).padStart(2, '0')}`;
  };
  let next: string;
  switch (key) {
    case 'ArrowLeft':
      next = addDays(iso, -1);
      break;
    case 'ArrowRight':
      next = addDays(iso, 1);
      break;
    case 'ArrowUp':
      next = addDays(iso, -7);
      break;
    case 'ArrowDown':
      next = addDays(iso, 7);
      break;
    case 'Home':
      next = addDays(iso, -weekday(iso));
      break;
    case 'End':
      next = addDays(iso, 6 - weekday(iso));
      break;
    case 'PageUp':
      next = byMonth(-1);
      break;
    case 'PageDown':
      next = byMonth(1);
      break;
    default:
      return null;
  }
  const last = lastDay(today);
  return next < today ? today : next > last ? last : next;
}

/**
 * The one day in the month on show that Tab stops on: the day asked for (the
 * one that had the focus), or check-in, or the first day that can be pressed,
 * or the first day in the calendar. Null when the month has no day to stop on.
 */
export function tabStop(weeks: readonly (Cell | null)[][], wanted: string | null): string | null {
  const cells = weeks.flatMap((week) => week.flatMap((cell) => (cell?.button ? [cell] : [])));
  const found =
    cells.find((cell) => cell.iso === wanted) ?? cells.find((cell) => cell.role === 'in') ?? cells.find((cell) => cell.pick) ?? cells[0];
  return found ? found.iso : null;
}

/* ---------- The price ---------- */

export interface Row {
  kind: 'nights' | 'saving' | 'fee' | 'tax' | 'total';
  label: string;
  amount: string;
}

/** The price of a stay, line by line: the nights by season, the saving, cleaning, tax and the total. */
export function breakdown(price: Quote): Row[] {
  const season = (id: string): string => (SEASONS.find((item) => item.id === id)?.name ?? id).toLowerCase();
  return [
    ...price.seasons.map(
      (line): Row => ({ kind: 'nights', label: `${nightsLabel(line.nights)}, ${season(line.season)}, ${moneyLabel(line.rateCents)} a night`, amount: moneyLabel(line.cents) }),
    ),
    { kind: 'saving', label: DIRECT_LABEL, amount: moneyLabel(-price.discountCents) },
    { kind: 'fee', label: 'Cleaning fee, once per stay', amount: moneyLabel(price.cleaningCents) },
    { kind: 'tax', label: TAX_LABEL, amount: moneyLabel(price.taxCents) },
    { kind: 'total', label: 'Total', amount: moneyLabel(price.totalCents) },
  ];
}

/** The words on the phone bar: the lowest rate until there is a price, then the total. */
export interface Bar {
  main: string;
  sub: string;
  action: string;
  priced: boolean;
}

export function barFor(home: Unit, result: QuoteResult): Bar {
  if (!result.ok) return { main: `From ${moneyLabel(lowest(home))} a night`, sub: PRICE_LABEL, action: 'Pick dates', priced: false };
  return { main: `Total ${moneyLabel(result.quote.totalCents)}`, sub: `${nightsLabel(result.quote.nights)}. ${PRICE_LABEL}`, action: 'Book these dates', priced: true };
}

/* ---------- The page address ---------- */

/** The page of one place to stay. The same address ./site builds. */
export function unitPath(id: string): string {
  return `${BASE}/stay/${id}/`;
}

/**
 * The query part of the page address for the stay being picked. Nothing is
 * written until something is picked (dates, or guests other than the usual
 * two), dates that do not pass are never written, and campaign tags are kept
 * (see staySearch in ./booking).
 */
export function planSearch(stay: Stay, currentSearch: string, today: string): string {
  const dated = stay.checkIn !== null && stayIssue(stay, today) === null;
  const clean: Stay = dated ? stay : { ...stay, checkIn: null, checkOut: null };
  const bare = clean.checkIn === null && clean.guests === DEFAULT_GUESTS;
  return staySearch(bare ? { ...clean, unit: null } : clean, shortTags(currentSearch));
}

/**
 * The longest campaign tag that is carried along in the page address, name
 * and value together ("utm_source=flyer"). Long enough for the click ids the
 * ad platforms add. A longer one is left out whole, never cut short: half a
 * tag is a different tag.
 */
export const MAX_TAG_LENGTH = 256;

/** The query part of an address with every part that is too long to be a campaign tag taken out. */
function shortTags(search: string): string {
  return search
    .replace(/^\?/, '')
    .split('&')
    .filter((part) => part.length <= MAX_TAG_LENGTH)
    .join('&');
}

/**
 * Reads the stay for one place's page from the page address. The place is
 * the page's own, whatever the address says: a link made for another place
 * says so, and its dates are checked against this one. Everything else is
 * parseStay's work, so a link that has gone stale keeps the guests, drops the
 * dates and says why. Nothing from the address is repeated in a message.
 */
export function restore(search: string, unitId: string, today: string): Restored {
  const home = unit(unitId);
  if (!home) return { stay: EMPTY, issues: [{ problem: 'unit', message: 'That place to stay is not on our list. Pick one to start.' }] };
  const params = new URLSearchParams(search);
  const asked = params.get('u') ?? '';
  params.set('u', home.id);
  const restored = parseStay(`?${params.toString()}`, today);
  if (!asked || asked === home.id) return restored;
  const other = unit(asked);
  const note: Issue = other
    ? { problem: 'unit', message: `That link was made for ${other.name}. This page is ${home.name}, so the dates were checked again here.` }
    : { problem: 'unit', message: `That link was made for a place to stay we do not have. This page is ${home.name}.` };
  return { stay: restored.stay, issues: [note, ...restored.issues] };
}

/**
 * The stay on a new day. A page left open overnight reads today's date again
 * (see src/scripts/petrel-stay.ts): a stay that still passes is kept, and one
 * that no longer does (its dates have passed) keeps the place and the guests,
 * lets go of the dates and says why.
 */
export function carryOver(stay: Stay, today: string): Restored {
  const wrong = stay.checkIn === null && stay.checkOut === null ? null : stayIssue(stay, today);
  if (!wrong) return { stay, issues: [] };
  return { stay: { ...stay, checkIn: null, checkOut: null }, issues: [wrong] };
}

/* ---------- Which places are free for these dates ---------- */

/** open: no dates to check yet. small: it sleeps fewer than the guests asked for. */
export type FoundState = 'open' | 'free' | 'booked' | 'small';

export interface Found {
  unit: Unit;
  state: FoundState;
  /** The words beside the place's name. */
  text: string;
  /** The place's page, with the dates filled in when it is free for them. */
  href: string;
}

export interface Finder {
  /** Both dates are picked and pass, so every row has an answer. */
  ready: boolean;
  /** What is wrong with the dates, when something is. */
  issue: Issue | null;
  rows: Found[];
}

/**
 * Every place, checked against the dates and guests being picked (a stay with
 * no place in it). Until both dates are in and pass, each row is the place's
 * lowest rate and a plain link.
 */
export function findStays(stay: Stay, today: string): Finder {
  const { checkIn, checkOut, guests } = stay;
  const issue = checkIn === null ? null : stayIssue({ unit: null, checkIn, checkOut, guests }, today);
  const ready = checkIn !== null && checkOut !== null && issue === null;
  // Every link carries the guests that were asked for, even to a place too small for them:
  // that place's page brings the number down and says so (parseStay), never quietly.
  const link = (home: Unit, dated: boolean): string => {
    const carried: Stay = { unit: home.id, checkIn: dated ? checkIn : null, checkOut: dated ? checkOut : null, guests };
    return `${unitPath(home.id)}${planSearch(carried, '', today)}`;
  };
  const rows = UNITS.map((home): Found => {
    if (!ready) return { unit: home, state: 'open', text: `From ${moneyLabel(lowest(home))}`, href: link(home, false) };
    if (guests > home.sleeps) return { unit: home, state: 'small', text: `Sleeps ${home.sleeps}`, href: link(home, false) };
    const priced = quote({ unit: home.id, checkIn, checkOut, guests }, today);
    if (!priced.ok) return { unit: home, state: 'booked', text: 'Booked on those dates', href: link(home, false) };
    return { unit: home, state: 'free', text: `Free, ${moneyLabel(priced.quote.totalCents)} in all`, href: link(home, true) };
  });
  return { ready, issue, rows };
}

/** One sentence for what the list of places is showing, to put on the page and read out. */
export function finderLine(found: Finder, stay: Stay): string {
  if (found.issue) return found.issue.message;
  if (!found.ready || stay.checkIn === null || stay.checkOut === null) {
    return stay.checkIn === null ? 'Pick a check-in and a check-out date to see which places are free.' : 'Now pick a check-out date.';
  }
  const free = found.rows.filter((row) => row.state === 'free').length;
  const when = `${nightsLabel(nightsOf(stay.checkIn, stay.checkOut))} from ${dateLabel(stay.checkIn)}, for ${guestsLabel(stay.guests)}`;
  if (!free) return `No place is free for ${when}. Try other dates.`;
  return `${free} of ${found.rows.length} places ${free === 1 ? 'is' : 'are'} free for ${when}.`;
}

/* ---------- The details and the sample confirmation ---------- */

/** The most of a name that is kept and shown back, and the most of an email address (the longest a real one can be). */
export const MAX_NAME_LENGTH = 100;
export const MAX_EMAIL_LENGTH = 254;

/** Text cut to this many characters. A character that takes two places in a string (an emoji) is never cut in half. */
export function clip(text: string, max: number): string {
  return text.length <= max ? text : Array.from(text).slice(0, max).join('');
}

/** Looks like an email address: something, an @, something with a dot in it. Nothing is ever sent to it. */
export function emailOk(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
}

/** "Thanks, Ada. Almond Cottage, Monday 12 April 2027 to Saturday 17 April 2027, 5 nights, 2 guests. Total $1,072.50, example price." */
export function confirmation(price: Quote, guests: number, name: string): string {
  return `Thanks, ${name.trim()}. ${price.unit.name}, ${dateLabel(price.checkIn)} to ${dateLabel(price.checkOut)}, ${nightsLabel(price.nights)}, ${guestsLabel(guests)}. Total ${moneyLabel(price.totalCents)}, example price.`;
}
