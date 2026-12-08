/**
 * Petrel Point Cottages: everything the "check your dates" block on the home
 * page and the Stay page holds, and what each change does to it.
 *
 * The block takes two dates and the guests and says which places are free.
 * It is for every place, so the stay it holds never has a place in it.
 * finderReduce takes the block and one thing that happened and returns the
 * block after it. finderView turns the block into what the page shows.
 *
 * Pure functions, no browser. Nothing reads the clock or the page address:
 * the caller passes today's date and the address in. The line to read out is
 * left in the block (spoken) for the page to carry out. The page keeps the
 * address up to date with addressFor in ./address, as the booking box does.
 */
import { BOOK_AHEAD_DAYS, MAX_GUESTS, MIN_NIGHTS, type Stay, addDays, parseStay } from './booking';
import { type GuestsView, type Spoken, guestsView } from './box-state';
import { type Found, findStays, finderLine, reduce } from './planner';

export interface FinderState {
  today: string;
  /** The dates as they were typed, and the guests. Never a place. */
  stay: Stay;
  /** The line under the fields. It is on show and it is read out. */
  spoken: Spoken;
}

export type FinderAction =
  /** One of the two date fields changed. Each is the field's value: a date, or empty when it is empty or half typed. */
  | { type: 'dates'; checkIn: string; checkOut: string }
  /** The fewer (-1) or more (1) guests button. */
  | { type: 'guests'; by: -1 | 1 }
  /** The page came back into view: today's date, read again, and whether the page was restored from history. */
  | { type: 'return'; today: string; restored: boolean };

/** Says the line for the stay again, with anything that has to be said before it. */
function say(state: FinderState, lead = ''): FinderState {
  const line = finderLine(findStays(state.stay, state.today), state.stay);
  return { ...state, spoken: { text: [lead, line].filter(Boolean).join(' '), turn: state.spoken.turn + 1 } };
}

/**
 * The block as the page opens: the dates and guests from the page address. A
 * place named in the address is not part of it. Whatever could not be used
 * from the address is said first, then the line about the places.
 */
export function finderStart(search: string, today: string): FinderState {
  const params = new URLSearchParams(search);
  params.delete('u');
  const restored = parseStay(`?${params.toString()}`, today);
  const start: FinderState = { today, stay: { ...restored.stay, unit: null }, spoken: { text: '', turn: 0 } };
  return say(start, restored.issues.map((issue) => issue.message).join(' '));
}

/** The block after one thing that happened. It never changes the block it was handed. */
export function finderReduce(state: FinderState, action: FinderAction): FinderState {
  switch (action.type) {
    case 'dates':
      // A date field that is empty or half typed has no value. The planner's own checks do the rest.
      return say({ ...state, stay: { ...state.stay, checkIn: action.checkIn || null, checkOut: action.checkOut || null } });
    case 'guests': {
      const step = reduce(state.stay, { type: 'guests', guests: state.stay.guests + action.by }, state.today);
      // The new number, or why it did not change, is said before the line about the places.
      return say({ ...state, stay: step.stay }, step.say);
    }
    case 'return': {
      // A page left open overnight comes back on a later day: the fields' limits move, and the dates are checked again.
      // One restored from history is checked again too.
      const moved = action.today !== state.today;
      if (!moved && !action.restored) return state;
      return say(moved ? { ...state, today: action.today } : state);
    }
  }
}

export interface FinderView {
  /** What the check-in field holds: a date, or empty. */
  checkIn: string;
  checkOut: string;
  /** The first and last days the two date fields take, counted from today. */
  inMin: string;
  inMax: string;
  outMin: string;
  outMax: string;
  /** Every place: its state, the words beside its name, and its link. */
  rows: Found[];
  guests: GuestsView;
  /** The line under the fields. */
  line: string;
}

/** Everything the block shows, worked out from what it holds. */
export function finderView(state: FinderState): FinderView {
  const { stay, today } = state;
  const found = findStays(stay, today);
  return {
    checkIn: stay.checkIn ?? '',
    checkOut: stay.checkOut ?? '',
    inMin: today,
    inMax: addDays(today, BOOK_AHEAD_DAYS - MIN_NIGHTS),
    // Check-out starts the shortest stay after check-in, or after today when check-in is not in or is not right.
    outMin: addDays(stay.checkIn !== null && !found.issue ? stay.checkIn : today, MIN_NIGHTS),
    outMax: addDays(today, BOOK_AHEAD_DAYS),
    rows: found.rows,
    guests: guestsView(stay.guests, MAX_GUESTS),
    line: state.spoken.text,
  };
}
