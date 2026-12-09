/**
 * Petrel Point Cottages: everything the booking box on a place's page holds,
 * and what each press, key and change of day does to it.
 *
 * The rules of a stay are in ./booking and what one press does to a stay is
 * in ./planner. This file is the rest of what the page has to remember: the
 * month on show, the day with the focus, why the last press did nothing, the
 * notice, the form and its errors, and the sample confirmation. boxReduce
 * takes the box and one thing that happened and returns the box after it.
 * boxView turns the box into what the page shows.
 *
 * Everything here is a pure function with no browser in it. Nothing reads the
 * clock or the page address: the caller passes today's date and the address
 * in. The two things only a page can do, read a line out and move the focus,
 * are left in the box as requests (spoken and ask) for the page to carry out.
 */
import { MIN_NIGHTS, type Stay, type Unit, dateLabel, quote, unit } from './booking';
import {
  MAX_EMAIL_LENGTH,
  MAX_NAME_LENGTH,
  type Action,
  type Cell,
  type Role,
  type Row,
  addMonths,
  barFor,
  breakdown,
  carryOver,
  clampMonth,
  clip,
  confirmation,
  emailOk,
  monthCells,
  monthLabel,
  monthOf,
  monthRange,
  moveDay,
  reduce,
  restore,
  tabStop,
} from './planner';

/* ---------- Requests to the page ---------- */

/**
 * A line to read out. The turn goes up every time something is said, so the
 * same words twice in a row (the same press turned down again) are read out
 * both times. Empty words empty the line.
 */
export interface Spoken {
  text: string;
  turn: number;
}

/** Where the focus should go. */
export type Focus =
  /** One day of the calendar. */
  | { to: 'day'; iso: string }
  /** The day that holds the Tab stop in the month on show. */
  | { to: 'stop' }
  /** The name field. With scroll, bring it to the middle of the window first (the phone bar does). */
  | { to: 'name'; scroll: boolean }
  | { to: 'email' }
  /** The title of the sample confirmation. */
  | { to: 'done'; scroll: boolean };

/** A request to move the focus. The turn goes up with every request, so the same one twice is carried out twice. */
export interface Ask {
  focus: Focus;
  turn: number;
}

/* ---------- The box ---------- */

export interface BoxState {
  /** The place this page is for. Always one on the list. */
  unit: string;
  today: string;
  stay: Stay;
  /** The month on show ("2027-01"). It can be looked at before anything is picked in it. */
  month: string;
  /** The day that last had the focus, so it keeps the Tab stop when the month is drawn again. */
  focusIso: string | null;
  /** Why the last press did nothing. On show under the month until the next press that does something. */
  refusal: string;
  /** Something the page has to tell the visitor about their stay, shown above the dates. Empty when there is nothing. */
  notice: string;
  name: string;
  email: string;
  nameError: string;
  emailError: string;
  formError: string;
  /** The sample confirmation is on show. */
  finished: boolean;
  doneText: string;
  /** The page address says the stay on show, so the page may say the link can be shared. */
  shareable: boolean;
  spoken: Spoken;
  ask: Ask | null;
}

export type BoxAction =
  /** A press on a day of the calendar. */
  | { type: 'day'; iso: string }
  /** A key pressed on a day. `from` is that day, or empty when the key was pressed somewhere else. */
  | { type: 'key'; from: string; key: string; modified?: boolean }
  /** The earlier (-1) or later (1) month button. */
  | { type: 'month'; by: -1 | 1 }
  /** The fewer (-1) or more (1) guests button. */
  | { type: 'guests'; by: -1 | 1 }
  | { type: 'clear' }
  /** Something typed in the name or the email field. */
  | { type: 'field'; field: 'name' | 'email'; value: string }
  /** The button on the phone bar. */
  | { type: 'bar' }
  | { type: 'submit' }
  /** "Plan another stay". */
  | { type: 'again' }
  /**
   * The page came back into view: today's date, read again. focusInCalendar says the focus was on a day when it did.
   * On a new day that day may be drawn as plain text, which drops the focus, so the box asks for it back on the Tab stop.
   */
  | { type: 'today'; today: string; focusInCalendar?: boolean }
  /** A try at writing the page address went through, or was refused. */
  | { type: 'address'; upToDate: boolean };

/** The next turn: one more than anything said or asked so far. */
const nextTurn = (state: BoxState): number => Math.max(state.spoken.turn, state.ask?.turn ?? 0) + 1;

const home = (state: BoxState): Unit => {
  const found = unit(state.unit);
  if (!found) throw new Error(`The booking box is for a place that is not on the list: ${state.unit}`);
  return found;
};

/**
 * The box as the page opens: the stay from the page address, on the month it
 * starts in. A link that has gone stale (its dates have passed, or a night in
 * them is now booked) is shown and read out, with the place and the guests it
 * could keep. Null for a place that is not on the list: the box does not
 * start, and the plain rates stay on show.
 */
export function boxStart(unitId: string, search: string, today: string): BoxState | null {
  const place = unit(unitId);
  if (!place) return null;
  const restored = restore(search, place.id, today);
  const notice = restored.issues.map((issue) => issue.message).join(' ');
  return {
    unit: place.id,
    today,
    stay: restored.stay,
    month: clampMonth(monthOf(restored.stay.checkIn ?? today), today),
    focusIso: null,
    refusal: '',
    notice,
    name: '',
    email: '',
    nameError: '',
    emailError: '',
    formError: '',
    finished: false,
    doneText: '',
    shareable: true,
    spoken: { text: notice, turn: notice ? 1 : 0 },
    ask: null,
  };
}

/**
 * Where a key takes the focus from a day, or null when the key is not the
 * calendar's: any key held with Alt, Ctrl or Cmd, any key that is not an
 * arrow, Home, End, Page Up or Page Down, and a key pressed somewhere that is
 * not a day. The page asks this first, so it only stops the browser's own
 * handling of a key the calendar takes.
 */
export function keyTarget(state: BoxState, from: string, key: string, modified: boolean): string | null {
  if (modified || !from) return null;
  return moveDay(from, key, state.today);
}

/**
 * Where the button on the phone bar goes: the sample confirmation once it is
 * made, the name field once there is a price, and null before that, when the
 * link goes to the box as it does with no script.
 */
export function barTarget(state: BoxState): 'done' | 'name' | null {
  if (state.finished) return 'done';
  return quote(state.stay, state.today).ok ? 'name' : null;
}

/** One press that changes the stay: a day, the guests or Clear. */
function act(state: BoxState, action: Action, more: Partial<BoxState>, focus: Focus | null): BoxState {
  const step = reduce(state.stay, action, state.today);
  const turn = nextTurn(state);
  return {
    ...state,
    ...more,
    stay: step.stay,
    refusal: step.changed ? '' : step.say,
    notice: '',
    formError: '',
    spoken: { text: step.say, turn },
    ask: focus ? { focus, turn } : state.ask,
  };
}

function submit(state: BoxState): BoxState {
  const turn = nextTurn(state);
  const cleared: BoxState = { ...state, nameError: '', emailError: '' };
  const { stay } = state;
  const result = quote(stay, state.today);
  if (!result.ok) {
    const text =
      stay.checkIn === null ? 'Pick your check-in and check-out dates first.' : stay.checkOut === null ? 'Pick your check-out date first.' : result.issue.message;
    return { ...cleared, formError: text, spoken: { text, turn }, ask: { focus: { to: 'stop' }, turn } };
  }
  const name = state.name.trim();
  const email = state.email.trim();
  const mailOk = emailOk(email);
  if (!name || !mailOk) {
    const text = 'Check your name and email.';
    return {
      ...cleared,
      nameError: name ? '' : 'Add your name so we know who is coming.',
      emailError: mailOk ? '' : 'Add an email address, like name@example.com.',
      formError: text,
      spoken: { text, turn },
      ask: { focus: name ? { to: 'email' } : { to: 'name', scroll: false }, turn },
    };
  }
  // The sample confirmation. Nothing is sent: the name is shown back, and the email is not used at all.
  return {
    ...cleared,
    formError: '',
    doneText: confirmation(result.quote, stay.guests, name),
    finished: true,
    spoken: { text: '', turn },
    ask: { focus: { to: 'done', scroll: false }, turn },
  };
}

/** A page left open overnight: the calendar is drawn from the new today, and dates that have passed are let go of, out loud. */
function newDay(state: BoxState, today: string, focusInCalendar: boolean): BoxState {
  if (today === state.today) return state;
  // The sample confirmation is on show: it stays as it was written. "Plan another stay" starts from the new today.
  if (state.finished) return { ...state, today };
  const carried = carryOver(state.stay, today);
  const turn = nextTurn(state);
  const next: BoxState = {
    ...state,
    today,
    stay: carried.stay,
    refusal: '',
    month: clampMonth(state.month, today),
    focusIso: state.focusIso !== null && state.focusIso < today ? null : state.focusIso,
    // Drawing the month again can drop the focus from it, so it goes back on the day that holds the Tab stop.
    ask: focusInCalendar ? { focus: { to: 'stop' }, turn } : state.ask,
  };
  if (!carried.issues.length) return next;
  const text = carried.issues.map((issue) => issue.message).join(' ');
  return { ...next, notice: text, spoken: { text, turn } };
}

/** The box after one thing that happened. It never changes the box it was handed. */
export function boxReduce(state: BoxState, action: BoxAction): BoxState {
  switch (action.type) {
    case 'day':
      // A tap does not always give a button the focus (Safari). The day that was pressed keeps it.
      return act(state, { type: 'day', iso: action.iso }, { focusIso: action.iso }, { to: 'day', iso: action.iso });
    case 'key': {
      const next = keyTarget(state, action.from, action.key, action.modified ?? false);
      if (!next) return state;
      return { ...state, focusIso: next, month: monthOf(next), ask: { focus: { to: 'day', iso: next }, turn: nextTurn(state) } };
    }
    case 'month': {
      const turn = nextTurn(state);
      const next = clampMonth(addMonths(state.month, action.by), state.today);
      if (next === state.month) {
        const text = action.by < 0 ? 'The calendar starts this month.' : `The calendar ends in ${monthLabel(state.month)}.`;
        return { ...state, spoken: { text, turn } };
      }
      return { ...state, month: next, focusIso: null, spoken: { text: `Showing ${monthLabel(next)}.`, turn } };
    }
    case 'guests':
      return act(state, { type: 'guests', guests: state.stay.guests + action.by }, {}, null);
    case 'clear':
      // The button has just been put away, so the focus goes to the calendar.
      return act(state, { type: 'clear' }, {}, { to: 'stop' });
    case 'field':
      // The fields stop at the same lengths (maxLength). This holds for anything that gets past them.
      return action.field === 'name' ? { ...state, name: clip(action.value, MAX_NAME_LENGTH) } : { ...state, email: clip(action.value, MAX_EMAIL_LENGTH) };
    case 'bar': {
      const target = barTarget(state);
      if (!target) return state;
      return { ...state, ask: { focus: { to: target, scroll: true }, turn: nextTurn(state) } };
    }
    case 'submit':
      return submit(state);
    case 'again': {
      const turn = nextTurn(state);
      return {
        ...state,
        name: '',
        email: '',
        finished: false,
        // The visitor asked for a new, empty stay in the same place, for the same guests.
        stay: { unit: state.unit, checkIn: null, checkOut: null, guests: state.stay.guests },
        refusal: '',
        focusIso: null,
        month: clampMonth(monthOf(state.today), state.today),
        spoken: { text: 'Pick your check-in date.', turn },
        ask: { focus: { to: 'stop' }, turn },
      };
    }
    case 'today':
      return newDay(state, action.today, action.focusInCalendar ?? false);
    case 'address':
      return action.upToDate === state.shareable ? state : { ...state, shareable: action.upToDate };
  }
}

/* ---------- What the page shows ---------- */

/** One day of the month on show, as the page draws it. */
export interface DayView {
  iso: string;
  /** The day of the month, 1 to 31. The only text on show in the day. */
  number: number;
  /** Inside the calendar: drawn as a button. Other days are plain text, with `suffix` for anyone reading cell by cell. */
  button: boolean;
  /** The one day in the month that Tab stops on. */
  tabStop: boolean;
  /** A press does nothing but say why. The button stays in the Tab order, marked aria-disabled, so the focus is never lost from it. */
  off: boolean;
  /** Drawn as a booked night. A booked night that can be the check-out day is not: the stay ends that morning. */
  booked: boolean;
  role: Role;
  /** The full spoken name: "Tuesday 12 January 2027, check-in". */
  name: string;
  /** The end of the name, from the comma: ", passed". */
  suffix: string;
}

export interface BoxView {
  /** The check-in date in words, or "Not picked yet". */
  checkIn: string;
  checkOut: string;
  /** The Clear dates button is on show. */
  clearShown: boolean;
  /** "January 2027" */
  monthTitle: string;
  /** The month as weeks from Sunday to Saturday. The gaps before the 1st and after the last day are null. */
  weeks: (DayView | null)[][];
  /** The day that holds the Tab stop, or null when the month has no day to stop on. */
  stop: string | null;
  /** The earlier month button has nothing to do. */
  earlierOff: boolean;
  laterOff: boolean;
  /** The line under the month: why the last press did nothing, or what to do next. */
  hint: string;
  hintRefused: boolean;
  guests: GuestsView;
  /** The price line by line, or null until the stay has one. */
  price: Row[] | null;
  /** The words on the phone bar. */
  bar: { main: string; sub: string; action: string };
  notice: string;
  planShown: boolean;
  formShown: boolean;
  doneShown: boolean;
  /** The line that says the link can be shared. */
  shareShown: boolean;
}

/** The guests stepper: the number, and its two buttons marked off at the ends. */
export interface GuestsView {
  count: number;
  fewerOff: boolean;
  moreOff: boolean;
}

export function guestsView(guests: number, most: number): GuestsView {
  return { count: guests, fewerOff: guests <= 1, moreOff: guests >= most };
}

function dayView(cell: Cell, stop: string | null): DayView {
  return {
    iso: cell.iso,
    number: cell.number,
    button: cell.button,
    tabStop: cell.button && cell.iso === stop,
    off: !cell.pick,
    booked: cell.booked && !cell.pick && cell.role === null,
    role: cell.role,
    name: cell.name,
    suffix: cell.name.slice(cell.name.lastIndexOf(', ')),
  };
}

/** Everything the box shows, worked out from what it holds. */
export function boxView(state: BoxState): BoxView {
  const place = home(state);
  const { stay, today, month } = state;
  const cells = monthCells(place, month, stay, today);
  const stop = tabStop(cells, state.focusIso);
  const range = monthRange(today);
  const result = quote(stay, today);
  const words = barFor(place, result);
  return {
    checkIn: stay.checkIn ? dateLabel(stay.checkIn) : 'Not picked yet',
    checkOut: stay.checkOut ? dateLabel(stay.checkOut) : 'Not picked yet',
    clearShown: stay.checkIn !== null,
    monthTitle: monthLabel(month),
    weeks: cells.map((week) => week.map((cell) => (cell ? dayView(cell, stop) : null))),
    stop,
    earlierOff: month <= range.first,
    laterOff: month >= range.last,
    hint:
      state.refusal ||
      (stay.checkIn === null
        ? 'Pick your check-in date.'
        : stay.checkOut === null
          ? `Now pick your check-out date. The shortest stay is ${MIN_NIGHTS} nights.`
          : 'Your dates are picked. Press another day to start again.'),
    hintRefused: state.refusal !== '',
    guests: guestsView(stay.guests, place.sleeps),
    price: result.ok ? breakdown(result.quote) : null,
    bar: state.finished
      ? { main: 'Sample request made', sub: 'Nothing was sent', action: 'See it' }
      : { main: words.main, sub: words.sub, action: words.action },
    notice: state.notice,
    planShown: !state.finished,
    formShown: !state.finished,
    doneShown: state.finished,
    shareShown: state.shareable,
  };
}
