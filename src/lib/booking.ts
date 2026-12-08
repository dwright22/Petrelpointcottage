/**
 * Petrel Point Cottages, the guesthouse sample site: the stay planner.
 *
 * Everything here is plain data and pure functions, so it can be unit tested
 * with no browser. The units, the rates, the fees, the tax and the nights
 * already "booked" are all made up. Prices are example prices.
 *
 * Dates are ISO strings (2027-01-12) and money is whole cents. A night is
 * named by the date it starts on, so a stay from the 12th to the 16th is the
 * nights of the 12th, 13th, 14th and 15th. Nothing here reads the clock: the
 * caller passes today's date in.
 */

/** The site is its own site, so its pages sit at the root of the address. */
export const BASE = '';
export const PRICE_LABEL = 'Example price';
export const PRICES_LABEL = 'Example prices';

/* ---------- The rules of a stay ---------- */

/** The shortest stay, in nights. */
export const MIN_NIGHTS = 2;
/** The longest stay the planner takes, in nights. It also keeps every loop here short. */
export const MAX_NIGHTS = 28;
/** How far ahead the calendar is open: the last check-out date is this many days after today. */
export const BOOK_AHEAD_DAYS = 365;
/** The saving for booking on this site, as a percentage of the nights. */
export const DIRECT_PERCENT = 10;
export const DIRECT_LABEL = `Book direct: ${DIRECT_PERCENT}% off`;
/** A made-up tax, charged on the nights after the saving plus the cleaning fee. */
export const TAX_PERCENT = 10;
export const TAX_LABEL = `Sample tax (${TAX_PERCENT}%)`;
export const CLEANING_NOTE = 'The cleaning fee is charged once per stay, however long you stay.';

/* ---------- Seasons ---------- */

export type Season = 'low' | 'high';

/**
 * High season is every night from 15 December to 14 April, the dry winter
 * months when a Caribbean guesthouse is busiest. Every other night is low
 * season. The same dates apply every year.
 */
const HIGH_FROM = { month: 12, day: 15 } as const;
const HIGH_TO = { month: 4, day: 14 } as const;

export const SEASONS: readonly { id: Season; name: string; dates: string }[] = [
  { id: 'low', name: 'Low season', dates: '15 April to 14 December' },
  { id: 'high', name: 'High season', dates: '15 December to 14 April' },
];

/* ---------- The places to stay ---------- */

export interface Unit {
  id: string;
  name: string;
  /** The most guests it takes. */
  sleeps: number;
  /** Example nightly rate in cents, by season. */
  rate: Readonly<Record<Season, number>>;
  /**
   * Example cleaning fee in cents, once per stay. Set by the size of the
   * place: $35 for a room, $45 for a studio, $60 for the one-bedroom cottage
   * and $95 for the two-bedroom house.
   */
  cleaning: number;
}

export const UNITS: readonly Unit[] = [
  { id: 'garden-1', name: 'Garden Room 1', sleeps: 2, rate: { low: 9_500, high: 12_500 }, cleaning: 3_500 },
  { id: 'garden-2', name: 'Garden Room 2', sleeps: 2, rate: { low: 9_500, high: 12_500 }, cleaning: 3_500 },
  { id: 'studio-1', name: 'Sea View Studio 1', sleeps: 2, rate: { low: 13_500, high: 17_500 }, cleaning: 4_500 },
  { id: 'studio-2', name: 'Sea View Studio 2', sleeps: 2, rate: { low: 13_500, high: 17_500 }, cleaning: 4_500 },
  { id: 'almond', name: 'Almond Cottage', sleeps: 3, rate: { low: 16_500, high: 21_500 }, cleaning: 6_000 },
  { id: 'petrel-house', name: 'Petrel House', sleeps: 5, rate: { low: 26_000, high: 34_000 }, cleaning: 9_500 },
];

/** The most guests any unit takes. */
export const MAX_GUESTS = Math.max(...UNITS.map((item) => item.sleeps));
export const DEFAULT_GUESTS = 2;

export function unit(id: string): Unit | undefined {
  return UNITS.find((item) => item.id === id);
}

/* ---------- Dates ---------- */

const DAY_MS = 86_400_000;
export const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const;
export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'] as const;

/**
 * Milliseconds for a real ISO date, or null for anything else (2027-02-30,
 * words, markup). A date that does not exist is turned down, never rolled
 * over into the next month.
 */
export function parseIso(iso: string): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match) return null;
  const ms = Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return toIso(ms) === iso ? ms : null;
}

function toIso(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

/** Whole days since 1 January 1970, or null for anything that is not a date. */
function dayOf(iso: string): number | null {
  const ms = parseIso(iso);
  return ms === null ? null : ms / DAY_MS;
}

function mustDay(iso: string): number {
  const day = dayOf(iso);
  if (day === null) throw new Error(`Not a date: ${iso}`);
  return day;
}

const isoOf = (day: number): string => toIso(day * DAY_MS);

export function addDays(iso: string, days: number): string {
  return isoOf(mustDay(iso) + days);
}

/** How many nights from one date to the other. Negative when they are the wrong way round, null when either is not a date. */
export function nightsBetween(checkIn: string, checkOut: string): number | null {
  const from = dayOf(checkIn);
  const to = dayOf(checkOut);
  return from === null || to === null ? null : to - from;
}

/** "Tuesday 12 January 2027" */
export function dateLabel(iso: string): string {
  const date = new Date(mustDay(iso) * DAY_MS);
  return `${WEEKDAYS[date.getUTCDay()]} ${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]} ${date.getUTCFullYear()}`;
}

/** The season of the night that starts on this date. */
export function seasonFor(iso: string): Season {
  mustDay(iso);
  const month = Number(iso.slice(5, 7));
  const day = Number(iso.slice(8, 10));
  const high =
    month > HIGH_FROM.month ||
    (month === HIGH_FROM.month && day >= HIGH_FROM.day) ||
    month < HIGH_TO.month ||
    (month === HIGH_TO.month && day <= HIGH_TO.day);
  return high ? 'high' : 'low';
}

/** The example rate, in cents, for the night that starts on this date. */
export function rateFor(home: Unit, iso: string): number {
  return home.rate[seasonFor(iso)];
}

/** "$95", "$818.40", "$1,234". Cents are shown only when there are some. It throws for anything that is not a number, so "$NaN" is never shown. */
export function moneyLabel(cents: number): string {
  if (!Number.isFinite(cents)) throw new Error(`Not an amount: ${cents}`);
  const whole = Math.round(Math.abs(cents));
  const dollars = String(Math.floor(whole / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const rest = whole % 100;
  return `${cents < 0 ? '-' : ''}$${dollars}${rest ? `.${String(rest).padStart(2, '0')}` : ''}`;
}

/* ---------- The calendar: sample bookings, the same every time ---------- */

/** FNV-1a. A small fixed hash, so the sample calendar never changes between visits. */
export function hash(text: string): number {
  let value = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    value ^= text.charCodeAt(i);
    value = Math.imul(value, 0x01000193) >>> 0;
  }
  return value >>> 0;
}

/** The calendar is cut into stretches of this many days, each holding at most one sample booking. */
const BLOCK_DAYS = 9;
/** How many nights that sample booking lasts. Zero is a stretch with no booking. */
const SAMPLE_NIGHTS = [0, 2, 3, 3, 4, 5] as const;

/**
 * Is the night that starts on this day already booked? Each unit's calendar
 * is cut into nine-day stretches (starting on a different day for each unit),
 * and the hash of the unit id and the first date of the stretch places one
 * sample booking of two to five nights in it, or none. No randomness, and no
 * clock: the same unit and date always give the same answer.
 */
function bookedDay(home: Unit, day: number): boolean {
  const shift = hash(home.id) % BLOCK_DAYS;
  const first = Math.floor((day + shift) / BLOCK_DAYS) * BLOCK_DAYS - shift;
  const seed = hash(`${home.id}|${isoOf(first)}`);
  const nights = SAMPLE_NIGHTS[seed % SAMPLE_NIGHTS.length] ?? 0;
  if (!nights) return false;
  const start = first + ((seed >>> 8) % (BLOCK_DAYS - nights + 1));
  return day >= start && day < start + nights;
}

/** Is the night that starts on this date already booked in the sample calendar? */
export function isBooked(home: Unit, iso: string): boolean {
  return bookedDay(home, mustDay(iso));
}

/**
 * The check-out dates that make a stay that can be booked from this check-in
 * date: at least the minimum stay, never across a booked night, never past
 * the longest stay or the end of the calendar. Checking out on the day the
 * next guest arrives is fine, because that night is not part of the stay.
 * Empty when no stay can start on that date (or it is not a date).
 */
export function checkOuts(home: Unit, checkIn: string, today: string): string[] {
  const start = dayOf(checkIn);
  const now = mustDay(today);
  if (start === null || start < now) return [];
  const last = now + BOOK_AHEAD_DAYS;
  const dates: string[] = [];
  for (let nights = 1; nights <= MAX_NIGHTS; nights += 1) {
    if (start + nights > last || bookedDay(home, start + nights - 1)) break;
    if (nights >= MIN_NIGHTS) dates.push(isoOf(start + nights));
  }
  return dates;
}

/** past: before today. closed: the calendar is not open that far ahead. booked and free: the night that starts that day. */
export type NightStatus = 'past' | 'closed' | 'booked' | 'free';

export interface Day {
  iso: string;
  /** "Tuesday 12 January 2027" */
  label: string;
  status: NightStatus;
  /** A stay can start here. False on a free night with no room for the minimum stay. */
  checkIn: boolean;
}

/** One day of one unit's calendar. */
export function dayFor(home: Unit, iso: string, today: string): Day {
  const day = mustDay(iso);
  const now = mustDay(today);
  const status: NightStatus = day < now ? 'past' : day >= now + BOOK_AHEAD_DAYS ? 'closed' : bookedDay(home, day) ? 'booked' : 'free';
  return { iso, label: dateLabel(iso), status, checkIn: status === 'free' && checkOuts(home, iso, today).length > 0 };
}

/* ---------- The stay: what is picked, and what is wrong with it ---------- */

export interface Stay {
  /** A unit id, or null until one is picked. */
  unit: string | null;
  checkIn: string | null;
  checkOut: string | null;
  guests: number;
}

export const EMPTY: Stay = { unit: null, checkIn: null, checkOut: null, guests: DEFAULT_GUESTS };

export type Problem = 'unit' | 'dates' | 'order' | 'past' | 'too-far' | 'min-nights' | 'max-nights' | 'booked' | 'guests' | 'incomplete';

/** Why a stay cannot be booked, with a plain sentence the page can show and read out. */
export interface Issue {
  problem: Problem;
  message: string;
}

const UNREAD_DATES: Issue = { problem: 'dates', message: 'Those dates could not be read. Pick your dates again.' };
const passed = (iso: string): Issue => ({ problem: 'past', message: `${dateLabel(iso)} has already passed. Pick new dates.` });
const tooFar = (now: number): Issue => ({
  problem: 'too-far',
  message: `Bookings are open up to ${dateLabel(isoOf(now + BOOK_AHEAD_DAYS))}. Pick earlier dates.`,
});
const alreadyBooked = (home: Unit, day: number): Issue => ({
  problem: 'booked',
  message: `${home.name} is already booked on the night of ${dateLabel(isoOf(day))}. Pick dates that do not cross it.`,
});
/** A free night with a booked night straight after it: too short a gap for the shortest stay. */
const noRoomToStart = (iso: string): Issue => ({
  problem: 'booked',
  message: `A stay cannot start on ${dateLabel(iso)}. The shortest stay is ${MIN_NIGHTS} nights and the next night is booked.`,
});

/**
 * What is wrong with a pair of dates, whichever unit they are for: not real
 * dates, the wrong way round, in the past, too short, too long or too far
 * ahead. Null when they are fine. Tonight is not in the past.
 */
export function datesIssue(checkIn: string, checkOut: string, today: string): Issue | null {
  const from = dayOf(checkIn);
  const to = dayOf(checkOut);
  const now = mustDay(today);
  if (from === null || to === null) return UNREAD_DATES;
  const nights = to - from;
  if (nights <= 0) return { problem: 'order', message: 'Check-out has to be after check-in.' };
  if (from < now) return passed(checkIn);
  if (nights < MIN_NIGHTS) return { problem: 'min-nights', message: `The shortest stay is ${MIN_NIGHTS} nights.` };
  if (nights > MAX_NIGHTS) return { problem: 'max-nights', message: `The longest stay you can book here is ${MAX_NIGHTS} nights.` };
  if (to > now + BOOK_AHEAD_DAYS) return tooFar(now);
  return null;
}

/**
 * The first thing wrong with a stay, or null. A stay that is still being
 * picked (no unit yet, no dates yet, or a check-in with no check-out) is not
 * wrong: only the parts that are there are checked. A check-in on its own
 * has to be a night a stay can start on, so one with no check-out date that
 * could follow it is turned down. The order is fixed: the unit, then the
 * dates, then the booked nights, then the guests.
 */
export function stayIssue(stay: Stay, today: string): Issue | null {
  const home = stay.unit === null ? undefined : unit(stay.unit);
  if (stay.unit !== null && !home) return { problem: 'unit', message: 'That place to stay is not on our list. Pick one to start.' };

  if (stay.checkIn === null && stay.checkOut !== null) return UNREAD_DATES;
  if (stay.checkIn !== null) {
    const from = dayOf(stay.checkIn);
    if (from === null) return UNREAD_DATES;
    if (stay.checkOut === null) {
      const now = mustDay(today);
      if (from < now) return passed(stay.checkIn);
      if (from + MIN_NIGHTS > now + BOOK_AHEAD_DAYS) return tooFar(now);
      if (home && bookedDay(home, from)) return alreadyBooked(home, from);
      if (home && checkOuts(home, stay.checkIn, today).length === 0) return noRoomToStart(stay.checkIn);
    } else {
      const wrong = datesIssue(stay.checkIn, stay.checkOut, today);
      if (wrong) return wrong;
      // datesIssue has passed, so this is at most MAX_NIGHTS nights.
      const to = mustDay(stay.checkOut);
      if (home) for (let day = from; day < to; day += 1) if (bookedDay(home, day)) return alreadyBooked(home, day);
    }
  }

  if (!Number.isInteger(stay.guests) || stay.guests < 1) return { problem: 'guests', message: 'Pick at least 1 guest.' };
  if (home && stay.guests > home.sleeps) return { problem: 'guests', message: `${home.name} sleeps up to ${home.sleeps}.` };
  if (stay.guests > MAX_GUESTS) return { problem: 'guests', message: `Our biggest place sleeps ${MAX_GUESTS}.` };
  return null;
}

/* ---------- The price ---------- */

export interface NightLine {
  /** The date the night starts on. */
  date: string;
  season: Season;
  cents: number;
}

export interface SeasonLine {
  season: Season;
  nights: number;
  /** The rate for one night in this season. */
  rateCents: number;
  cents: number;
}

/** The price of a stay, every amount in whole cents. */
export interface Quote {
  unit: Unit;
  checkIn: string;
  checkOut: string;
  nights: number;
  /** One line per night, in date order. */
  lines: NightLine[];
  /** The same nights added up by season, in the order the stay reaches them. */
  seasons: SeasonLine[];
  /** All the nights, before the saving. */
  nightsCents: number;
  /** The book direct saving: DIRECT_PERCENT of the nights. Taken off. */
  discountCents: number;
  /** Once per stay. */
  cleaningCents: number;
  /** TAX_PERCENT of the nights after the saving plus cleaning. */
  taxCents: number;
  totalCents: number;
}

const percentOf = (cents: number, percent: number): number => Math.round((cents * percent) / 100);

/**
 * The price of these nights in this unit. It only does the sums: it does not
 * look at the calendar, the minimum stay or today (quote does). It throws for
 * dates that are not dates, a stay with no nights, or one longer than the
 * longest stay.
 */
export function priceStay(home: Unit, checkIn: string, checkOut: string): Quote {
  const nights = nightsBetween(checkIn, checkOut);
  if (nights === null || nights < 1 || nights > MAX_NIGHTS) throw new Error(`Not a stay: ${checkIn} to ${checkOut}`);
  const lines: NightLine[] = [];
  const seasons: SeasonLine[] = [];
  for (let night = 0; night < nights; night += 1) {
    const date = addDays(checkIn, night);
    const season = seasonFor(date);
    const cents = home.rate[season];
    lines.push({ date, season, cents });
    const line = seasons.find((item) => item.season === season);
    if (line) {
      line.nights += 1;
      line.cents += cents;
    } else {
      seasons.push({ season, nights: 1, rateCents: cents, cents });
    }
  }
  const nightsCents = lines.reduce((sum, line) => sum + line.cents, 0);
  const discountCents = percentOf(nightsCents, DIRECT_PERCENT);
  const cleaningCents = home.cleaning;
  const taxCents = percentOf(nightsCents - discountCents + cleaningCents, TAX_PERCENT);
  const totalCents = nightsCents - discountCents + cleaningCents + taxCents;
  return { unit: home, checkIn, checkOut, nights, lines, seasons, nightsCents, discountCents, cleaningCents, taxCents, totalCents };
}

export type QuoteResult = { ok: true; quote: Quote } | { ok: false; issue: Issue };

/** The price of a stay that can be booked, or the reason there is no price yet. Never throws for a stay, whatever is in it. */
export function quote(stay: Stay, today: string): QuoteResult {
  const issue = stayIssue(stay, today);
  if (issue) return { ok: false, issue };
  const home = stay.unit === null ? undefined : unit(stay.unit);
  if (!home || stay.checkIn === null || stay.checkOut === null) {
    return { ok: false, issue: { problem: 'incomplete', message: 'Pick a place to stay, a check-in date and a check-out date to see the price.' } };
  }
  return { ok: true, quote: priceStay(home, stay.checkIn, stay.checkOut) };
}

/* ---------- The address: share a stay as a link ---------- */

const usableGuests = (guests: number): boolean => Number.isInteger(guests) && guests >= 1 && guests <= MAX_GUESTS;

/**
 * "u=almond&in=2027-01-12&out=2027-01-16&g=2". Empty for an empty stay. Only
 * a unit from the list, real dates and a usable guest count are ever written,
 * so the query is always lower case letters, digits, "-", "=" and "&".
 */
export function stayQuery(stay: Stay): string {
  const parts: string[] = [];
  const home = stay.unit === null ? undefined : unit(stay.unit);
  if (home) parts.push(`u=${home.id}`);
  const checkIn = stay.checkIn !== null && parseIso(stay.checkIn) !== null ? stay.checkIn : null;
  if (checkIn) parts.push(`in=${checkIn}`);
  if (checkIn && stay.checkOut !== null && parseIso(stay.checkOut) !== null) parts.push(`out=${stay.checkOut}`);
  if (usableGuests(stay.guests) && (parts.length || stay.guests !== DEFAULT_GUESTS)) parts.push(`g=${stay.guests}`);
  return parts.join('&');
}

/**
 * The only names that are carried along when the planner rewrites the page
 * address: campaign tags (utm_source, utm_campaign and the rest of that
 * family), the Google and Facebook click ids, and ref. Lower case only, the
 * way they are written in practice. The same list the salon sample keeps.
 */
const KEPT_KEY = /^(?:utm_[a-z0-9_]+|gclid|fbclid|ref)$/;

/**
 * The query part of the page address for a stay ("?u=almond&utm_source=flyer",
 * or "" when there is nothing to write). The stay's own names (u, in, out, g)
 * are rewritten. Campaign tags already in the address (see KEPT_KEY) are kept
 * after the stay exactly as they were written. Every other name is left out,
 * so a shared link never carries along something the site did not put there
 * or cannot vouch for.
 */
export function staySearch(stay: Stay, currentSearch: string): string {
  const kept = currentSearch
    .replace(/^\?/, '')
    .split('&')
    .filter((part) => {
      if (!part) return false;
      const rawKey = part.split('=')[0] ?? '';
      let key = rawKey;
      try {
        key = decodeURIComponent(rawKey.replace(/\+/g, ' '));
      } catch {
        // A broken escape cannot spell a name on the list, so the part is left out below.
      }
      return KEPT_KEY.test(key);
    });
  const query = [stayQuery(stay), ...kept].filter(Boolean).join('&');
  return query ? `?${query}` : '';
}

/** A stay read from a page address, and everything that had to be left out of it or changed, in plain words. */
export interface Restored {
  /** Always a stay with nothing wrong with it. */
  stay: Stay;
  /** One entry for each part of the address that could not be used. Empty when it all could. */
  issues: Issue[];
}

/**
 * Reads a stay from a page address. The address is never trusted: only a
 * unit from the list, real dates that can still be booked and a guest count
 * the unit takes come through, and nothing from the address is ever repeated
 * in a message.
 *
 * Nothing is dropped quietly. Each part that could not be used gets an issue
 * the page can show and read out, so a shared link that has gone stale (its
 * dates have passed, or a night in them is now booked) opens on the same unit
 * and guests, with no dates and the reason why.
 */
export function parseStay(search: string, today: string): Restored {
  const params = new URLSearchParams(search);
  const issues: Issue[] = [];

  const rawUnit = params.get('u') ?? '';
  const home = unit(rawUnit);
  if (rawUnit && !home) issues.push({ problem: 'unit', message: 'That link is for a place to stay we do not have. Pick one from the list.' });

  let guests = DEFAULT_GUESTS;
  const rawGuests = params.get('g') ?? '';
  if (rawGuests) {
    const asked = /^[1-9]\d{0,2}$/.test(rawGuests) ? Number(rawGuests) : null;
    if (asked !== null && asked <= (home ? home.sleeps : MAX_GUESTS)) {
      guests = asked;
    } else if (asked !== null && home) {
      guests = home.sleeps;
      issues.push({ problem: 'guests', message: `${home.name} sleeps up to ${home.sleeps}, so the guests are set to ${home.sleeps}.` });
    } else if (asked !== null) {
      // A number that could be read, but more than any place takes.
      guests = MAX_GUESTS;
      issues.push({ problem: 'guests', message: `Our biggest place sleeps ${MAX_GUESTS}, so the guests are set to ${MAX_GUESTS}.` });
    } else {
      issues.push({ problem: 'guests', message: `The number of guests in that link could not be read, so it is set to ${DEFAULT_GUESTS}.` });
    }
  }

  const base: Stay = { unit: home ? home.id : null, checkIn: null, checkOut: null, guests };
  const rawIn = params.get('in') ?? '';
  const rawOut = params.get('out') ?? '';
  if (!rawIn && !rawOut) return { stay: base, issues };
  if (parseIso(rawIn) === null || (rawOut !== '' && parseIso(rawOut) === null)) {
    issues.push({ problem: 'dates', message: 'The dates in that link could not be read. Pick your dates again.' });
    return { stay: base, issues };
  }
  const withDates: Stay = { ...base, checkIn: rawIn, checkOut: rawOut || null };
  // The unit and the guests are already known to be fine, so anything wrong now is wrong with the dates.
  const wrong = stayIssue(withDates, today);
  if (wrong) {
    issues.push(wrong);
    return { stay: base, issues };
  }
  return { stay: withDates, issues };
}
