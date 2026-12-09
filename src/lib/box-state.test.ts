import { describe, expect, it } from 'vitest';
import { type Stay, type Unit, addDays, checkOuts, dateLabel, dayFor, isBooked, moneyLabel, priceStay, unit } from './booking';
import { type BoxAction, type BoxState, type DayView, barTarget, boxReduce, boxStart, boxView, keyTarget } from './box-state';
import { MAX_EMAIL_LENGTH, MAX_NAME_LENGTH, breakdown, confirmation } from './planner';

// A Monday, eight days before high season starts. The same day the booking and planner tests use.
const TODAY = '2026-12-07';

const place = (id: string): Unit => {
  const found = unit(id);
  if (!found) throw new Error(id);
  return found;
};
const almond = place('almond');

/** The first date after `from` a stay can start on. */
const firstStart = (home: Unit, from = TODAY): string => {
  for (let offset = 1; offset < 300; offset += 1) {
    const iso = addDays(from, offset);
    if (dayFor(home, iso, TODAY).checkIn) return iso;
  }
  throw new Error(`Nowhere to start for ${home.id}`);
};

const firstBooked = (home: Unit): string => {
  for (let offset = 1; offset < 300; offset += 1) {
    const iso = addDays(TODAY, offset);
    if (isBooked(home, iso)) return iso;
  }
  throw new Error(`Nothing booked for ${home.id}`);
};

/** The first date after today where two nights are free and the third is booked. */
const beforeBooking = (home: Unit): string => {
  for (let offset = 1; offset < 300; offset += 1) {
    const iso = addDays(TODAY, offset);
    if (!isBooked(home, iso) && !isBooked(home, addDays(iso, 1)) && isBooked(home, addDays(iso, 2))) return iso;
  }
  throw new Error(`No booking to run into for ${home.id}`);
};

const START = firstStart(almond);
const END = checkOuts(almond, START, TODAY)[0] ?? '';
const BOOKED = firstBooked(almond);

const open = (search = '', id = 'almond', today = TODAY): BoxState => {
  const state = boxStart(id, search, today);
  if (!state) throw new Error(`The box did not start for ${id}`);
  return state;
};
const run = (state: BoxState, ...actions: BoxAction[]): BoxState => actions.reduce(boxReduce, state);
const day = (iso: string): BoxAction => ({ type: 'day', iso });
const type = (name: string, email: string): BoxAction[] => [
  { type: 'field', field: 'name', value: name },
  { type: 'field', field: 'email', value: email },
];
/** A stay with both dates picked. */
const picked = (search = ''): BoxState => run(open(search), day(START), day(END));
/** A sample request made by Ada. */
const made = (): BoxState => run(picked(), ...type('Ada', 'ada@example.com'), { type: 'submit' });
const days = (state: BoxState): DayView[] => boxView(state).weeks.flatMap((week) => week.flatMap((cell) => cell ?? []));
const dayAt = (state: BoxState, iso: string): DayView => {
  const found = days(state).find((cell) => cell.iso === iso);
  if (!found) throw new Error(`${iso} is not in the month on show`);
  return found;
};

describe('the booking box when the page opens', () => {
  it('starts empty on this month, with nothing said and nothing asked of the focus', () => {
    const state = open();
    expect(state.stay).toEqual({ unit: 'almond', checkIn: null, checkOut: null, guests: 2 });
    expect(state).toMatchObject({ unit: 'almond', today: TODAY, month: '2026-12', focusIso: null, refusal: '', notice: '', finished: false, shareable: true });
    expect(state).toMatchObject({ name: '', email: '', nameError: '', emailError: '', formError: '', doneText: '' });
    expect(state.spoken).toEqual({ text: '', turn: 0 });
    expect(state.ask).toBeNull();
  });

  it('does not start for a place that is not on the list, so the plain box stays on show', () => {
    expect(boxStart('penthouse', '', TODAY)).toBeNull();
    expect(boxStart('', `?u=almond&in=${START}&out=${END}`, TODAY)).toBeNull();
    expect(boxStart('<script>', '', TODAY)).toBeNull();
  });

  it('opens a shared link on its dates, in the month the stay starts', () => {
    const far = firstStart(almond, '2027-03-01');
    const out = checkOuts(almond, far, TODAY)[0] ?? '';
    const state = open(`?u=almond&in=${far}&out=${out}&g=3`);
    expect(state.stay).toEqual({ unit: 'almond', checkIn: far, checkOut: out, guests: 3 });
    expect(state.month).toBe(far.slice(0, 7));
    expect(state.notice).toBe('');
    expect(state.spoken.turn).toBe(0);
  });

  it('shows and reads out a link that has gone stale, keeping the guests and letting go of the dates', () => {
    const state = open('?u=almond&in=2026-11-02&out=2026-11-06&g=3');
    const said = `${dateLabel('2026-11-02')} has already passed. Pick new dates.`;
    expect(state.stay).toEqual({ unit: 'almond', checkIn: null, checkOut: null, guests: 3 });
    expect(state.notice).toBe(said);
    expect(state.spoken).toEqual({ text: said, turn: 1 });
    expect(state.month).toBe('2026-12');
  });

  it('says every reason in one notice when a link has more than one thing wrong', () => {
    const state = open(`?u=garden-1&in=${BOOKED}&out=${addDays(BOOKED, 2)}&g=2`);
    expect(state.notice.startsWith('That link was made for Garden Room 1. This page is Almond Cottage, so the dates were checked again here. ')).toBe(true);
    expect(state.notice).toContain(`Almond Cottage is already booked on the night of ${dateLabel(BOOKED)}.`);
    expect(state.spoken.text).toBe(state.notice);
  });

  it('never repeats anything from the address in what it says', () => {
    const state = open('?u=%3Cscript%3E&in=%3Cimg%3E&g=zz');
    expect(state.notice).not.toMatch(/[<>]|script|img|zz/);
    expect(state.stay).toEqual({ unit: 'almond', checkIn: null, checkOut: null, guests: 2 });
  });
});

describe('a press on a day', () => {
  it('the first press is check-in: it is said, and the day that was pressed keeps the focus', () => {
    const state = run(open(), day(START));
    expect(state.stay).toEqual({ unit: 'almond', checkIn: START, checkOut: null, guests: 2 });
    expect(state.spoken).toEqual({ text: `Check-in ${dateLabel(START)}. Now pick your check-out date.`, turn: 1 });
    expect(state.focusIso).toBe(START);
    expect(state.ask).toEqual({ focus: { to: 'day', iso: START }, turn: 1 });
    expect(state.refusal).toBe('');
  });

  it('the second press is check-out, and the nights and the total are said', () => {
    const state = picked();
    const total = moneyLabel(priceStay(almond, START, END).totalCents);
    expect(state.stay).toEqual({ unit: 'almond', checkIn: START, checkOut: END, guests: 2 });
    expect(state.spoken).toEqual({ text: `Check-out ${dateLabel(END)}. 2 nights in Almond Cottage, 2 guests. Total ${total}, example price.`, turn: 2 });
    expect(state.ask).toEqual({ focus: { to: 'day', iso: END }, turn: 2 });
  });

  it('a press that is turned down changes nothing, says why, and leaves the reason on show under the month', () => {
    const state = run(open(), day(BOOKED));
    const why = `Almond Cottage is already booked on the night of ${dateLabel(BOOKED)}. Pick dates that do not cross it.`;
    expect(state.stay).toEqual(open().stay);
    expect(state.refusal).toBe(why);
    expect(state.spoken).toEqual({ text: why, turn: 1 });
    // The day that was pressed still keeps the focus, so the visitor is not thrown back to the start of the month.
    expect(state.focusIso).toBe(BOOKED);
    expect(state.ask).toEqual({ focus: { to: 'day', iso: BOOKED }, turn: 1 });
    expect(boxView(state)).toMatchObject({ hint: why, hintRefused: true });
  });

  it('the same press turned down twice is read out both times', () => {
    const once = run(open(), day(BOOKED));
    const twice = run(once, day(BOOKED));
    expect(twice.spoken.text).toBe(once.spoken.text);
    expect(twice.spoken.turn).toBe(once.spoken.turn + 1);
  });

  it('the next press that does something takes the reason away', () => {
    const state = run(open(), day(BOOKED), day(START));
    expect(state.refusal).toBe('');
    expect(boxView(state).hintRefused).toBe(false);
  });

  it('a press that crosses a booked night keeps check-in and says so', () => {
    const start = beforeBooking(almond);
    const state = run(open(), day(start), day(addDays(start, 4)));
    expect(state.stay).toMatchObject({ checkIn: start, checkOut: null });
    expect(state.refusal).toContain(`Check-in is still ${dateLabel(start)}.`);
  });

  it('pressing check-in again lets go of it', () => {
    const state = run(open(), day(START), day(START));
    expect(state.stay).toMatchObject({ checkIn: null, checkOut: null });
    expect(state.spoken.text).toBe('Check-in cleared. Pick your check-in date.');
  });

  it('a press with both dates picked starts a new stay', () => {
    const again = firstStart(almond, END);
    const state = run(picked(), day(again));
    expect(state.stay).toMatchObject({ checkIn: again, checkOut: null });
  });

  it('any press puts the notice away and takes the form error down, and leaves the field errors', () => {
    const stale = open('?u=almond&in=2026-11-02&out=2026-11-06&g=3');
    expect(stale.notice).not.toBe('');
    expect(run(stale, day(START)).notice).toBe('');
    expect(run(stale, day(BOOKED)).notice).toBe('');

    const failed = run(picked(), { type: 'submit' });
    expect(failed).toMatchObject({ formError: 'Check your name and email.', nameError: 'Add your name so we know who is coming.' });
    const after = run(failed, { type: 'guests', by: 1 });
    expect(after.formError).toBe('');
    expect(after.nameError).toBe('Add your name so we know who is coming.');
  });

  it('does not turn the page of the calendar: the month on show stays', () => {
    const next = run(open(), { type: 'month', by: 1 });
    const start = firstStart(almond, '2027-01-01');
    expect(run(next, day(start)).month).toBe('2027-01');
  });

  it('a date that is not one is turned down in plain words', () => {
    const state = run(open(), day('<b>'));
    expect(state.stay).toEqual(open().stay);
    expect(state.refusal).toBe('That date could not be read. Pick a day on the calendar.');
  });
});

describe('the guests stepper in the box', () => {
  it('goes up one at a time and says the new number', () => {
    const state = run(open(), { type: 'guests', by: 1 });
    expect(state.stay.guests).toBe(3);
    expect(state.spoken).toEqual({ text: '3 guests.', turn: 1 });
    expect(state.refusal).toBe('');
    expect(state.ask).toBeNull();
  });

  it('says the new total when the dates are picked', () => {
    const state = run(picked(), { type: 'guests', by: -1 });
    const total = moneyLabel(priceStay(almond, START, END).totalCents);
    expect(state.stay).toMatchObject({ checkIn: START, checkOut: END, guests: 1 });
    expect(state.spoken.text).toBe(`1 guest. 2 nights in Almond Cottage, 1 guest. Total ${total}, example price.`);
  });

  it('stops at what the place sleeps, and a press on the button that is off says why', () => {
    const full = run(open(), { type: 'guests', by: 1 });
    expect(boxView(full).guests).toEqual({ count: 3, fewerOff: false, moreOff: true });
    const over = run(full, { type: 'guests', by: 1 });
    expect(over.stay.guests).toBe(3);
    expect(over.refusal).toBe('Almond Cottage sleeps up to 3.');
    expect(over.spoken).toEqual({ text: 'Almond Cottage sleeps up to 3.', turn: 2 });
  });

  it('stops at one guest', () => {
    const one = run(open(), { type: 'guests', by: -1 });
    expect(boxView(one).guests).toEqual({ count: 1, fewerOff: true, moreOff: false });
    const under = run(one, { type: 'guests', by: -1 });
    expect(under.stay.guests).toBe(1);
    expect(under.refusal).toBe('Pick at least 1 guest.');
  });

  it('counts up to what each place sleeps, not to one number for all', () => {
    const house = run(open('', 'petrel-house'), { type: 'guests', by: 1 }, { type: 'guests', by: 1 }, { type: 'guests', by: 1 });
    expect(boxView(house).guests).toEqual({ count: 5, fewerOff: false, moreOff: true });
    expect(boxView(open('', 'garden-1')).guests).toEqual({ count: 2, fewerOff: false, moreOff: true });
  });
});

describe('Clear dates', () => {
  it('lets go of both dates, says so, and sends the focus to the calendar because the button has been put away', () => {
    const state = run(picked(), { type: 'clear' });
    expect(state.stay).toEqual({ unit: 'almond', checkIn: null, checkOut: null, guests: 2 });
    expect(state.spoken.text).toBe('Dates cleared. Pick your check-in date.');
    expect(state.ask).toEqual({ focus: { to: 'stop' }, turn: 3 });
    expect(boxView(state).clearShown).toBe(false);
  });

  it('is on show as soon as check-in is picked', () => {
    expect(boxView(open()).clearShown).toBe(false);
    expect(boxView(run(open(), day(START))).clearShown).toBe(true);
    expect(boxView(picked()).clearShown).toBe(true);
  });

  it('with nothing to clear, says so and changes nothing', () => {
    const state = run(open(), { type: 'clear' });
    expect(state.stay).toEqual(open().stay);
    expect(state.refusal).toBe('There are no dates to clear.');
    expect(state.spoken).toEqual({ text: 'There are no dates to clear.', turn: 1 });
    expect(state.ask?.focus).toEqual({ to: 'stop' });
  });
});

describe('stepping through the months', () => {
  it('shows the next month and says which', () => {
    const state = run(open(), { type: 'month', by: 1 });
    expect(state.month).toBe('2027-01');
    expect(state.spoken).toEqual({ text: 'Showing January 2027.', turn: 1 });
    expect(boxView(state).monthTitle).toBe('January 2027');
    expect(state.ask).toBeNull();
  });

  it('goes back again, and forgets the day that had the focus', () => {
    const state = run(open(), day(START), { type: 'month', by: 1 });
    expect(state.focusIso).toBeNull();
    const back = run(state, { type: 'month', by: -1 });
    expect(back.month).toBe('2026-12');
    expect(back.spoken.text).toBe('Showing December 2026.');
    // With no day remembered, the Tab stop is check-in.
    expect(boxView(back).stop).toBe(START);
  });

  it('does not go before this month, and says so each time it is asked', () => {
    const state = run(open(), day(START), { type: 'month', by: -1 });
    expect(state.month).toBe('2026-12');
    expect(state.spoken).toEqual({ text: 'The calendar starts this month.', turn: 2 });
    expect(state.focusIso).toBe(START);
    expect(run(state, { type: 'month', by: -1 }).spoken).toEqual({ text: 'The calendar starts this month.', turn: 3 });
  });

  it('does not go past the month of the last check-out date, and says which month that is', () => {
    let state = open();
    for (let step = 0; step < 12; step += 1) state = run(state, { type: 'month', by: 1 });
    expect(state.month).toBe('2027-12');
    const stuck = run(state, { type: 'month', by: 1 });
    expect(stuck.month).toBe('2027-12');
    expect(stuck.spoken.text).toBe('The calendar ends in December 2027.');
  });

  it('marks the button off at each end of the calendar', () => {
    expect(boxView(open())).toMatchObject({ earlierOff: true, laterOff: false });
    const middle = run(open(), { type: 'month', by: 1 });
    expect(boxView(middle)).toMatchObject({ earlierOff: false, laterOff: false });
    let last = open();
    for (let step = 0; step < 12; step += 1) last = run(last, { type: 'month', by: 1 });
    expect(boxView(last)).toMatchObject({ earlierOff: false, laterOff: true });
  });

  it('leaves the stay, the notice and a reason on show as they were', () => {
    const stale = open('?u=almond&in=2026-11-02&out=2026-11-06&g=3');
    expect(run(stale, { type: 'month', by: 1 }).notice).toBe(stale.notice);
    const refused = run(open(), day(BOOKED));
    const stepped = run(refused, { type: 'month', by: 1 });
    expect(stepped.refusal).toBe(refused.refusal);
    expect(stepped.stay).toEqual(refused.stay);
  });
});

describe('the arrow keys in the calendar', () => {
  const at = (iso: string): BoxState => ({ ...open(), focusIso: iso });

  it('moves the focus by a day or a week without saying anything or changing the stay', () => {
    const from = '2026-12-10';
    const moves: [string, string][] = [
      ['ArrowRight', '2026-12-11'],
      ['ArrowLeft', '2026-12-09'],
      ['ArrowDown', '2026-12-17'],
      ['ArrowUp', TODAY],
      ['Home', TODAY],
      ['End', '2026-12-12'],
    ];
    for (const [key, to] of moves) {
      const state = run(at(from), { type: 'key', from, key });
      expect(state.focusIso, key).toBe(to);
      expect(state.ask, key).toEqual({ focus: { to: 'day', iso: to }, turn: 1 });
      expect(state.spoken.turn, key).toBe(0);
      expect(state.stay, key).toEqual(open().stay);
      expect(boxView(state).stop, key).toBe(to);
    }
  });

  it('turns the page when a key leaves the month on show', () => {
    const state = run(at('2026-12-31'), { type: 'key', from: '2026-12-31', key: 'ArrowRight' });
    expect(state).toMatchObject({ focusIso: '2027-01-01', month: '2027-01' });
    const back = run(state, { type: 'key', from: '2027-01-01', key: 'ArrowLeft' });
    expect(back).toMatchObject({ focusIso: '2026-12-31', month: '2026-12' });
    const paged = run(at('2026-12-31'), { type: 'key', from: '2026-12-31', key: 'PageDown' });
    expect(paged).toMatchObject({ focusIso: '2027-01-31', month: '2027-01' });
    expect(run(paged, { type: 'key', from: '2027-01-31', key: 'PageUp' })).toMatchObject({ focusIso: '2026-12-31', month: '2026-12' });
  });

  it('never leaves the calendar: it stops at today and at the last check-out date', () => {
    const first = run(at(TODAY), { type: 'key', from: TODAY, key: 'ArrowLeft' });
    expect(first).toMatchObject({ focusIso: TODAY, month: '2026-12' });
    expect(first.ask?.focus).toEqual({ to: 'day', iso: TODAY });
    const lastDay = addDays(TODAY, 365);
    const end = run({ ...at(lastDay), month: '2027-12' }, { type: 'key', from: lastDay, key: 'ArrowDown' });
    expect(end).toMatchObject({ focusIso: lastDay, month: '2027-12' });
  });

  it('keeps one Tab stop, on the day the key went to', () => {
    const state = run(at('2026-12-10'), { type: 'key', from: '2026-12-10', key: 'ArrowRight' });
    const stops = days(state).filter((cell) => cell.tabStop);
    expect(stops.map((cell) => cell.iso)).toEqual(['2026-12-11']);
  });

  it('leaves a key held with Alt, Ctrl or Cmd to the browser', () => {
    const state = at('2026-12-10');
    expect(keyTarget(state, '2026-12-10', 'ArrowLeft', true)).toBeNull();
    expect(run(state, { type: 'key', from: '2026-12-10', key: 'ArrowLeft', modified: true })).toBe(state);
  });

  it('leaves every other key alone, and a key pressed anywhere that is not a day', () => {
    const state = at('2026-12-10');
    for (const key of ['Enter', ' ', 'Tab', 'a', 'Escape', '']) {
      expect(keyTarget(state, '2026-12-10', key, false), key).toBeNull();
      expect(run(state, { type: 'key', from: '2026-12-10', key }), key).toBe(state);
    }
    expect(keyTarget(state, '', 'ArrowLeft', false)).toBeNull();
    expect(run(state, { type: 'key', from: '', key: 'ArrowLeft' })).toBe(state);
    expect(run(state, { type: 'key', from: '2026-02-30', key: 'ArrowLeft' })).toBe(state);
  });

  it('tells the page where the key goes, so it knows when to stop the page scrolling', () => {
    expect(keyTarget(at('2026-12-10'), '2026-12-10', 'ArrowDown', false)).toBe('2026-12-17');
  });

  it('leaves a reason on show and the notice where they were', () => {
    const refused = run(open(), day(BOOKED));
    const moved = run(refused, { type: 'key', from: BOOKED, key: 'ArrowRight' });
    expect(moved.refusal).toBe(refused.refusal);
    expect(moved.spoken).toEqual(refused.spoken);
  });
});

describe('the name and email form', () => {
  it('keeps what is typed, and typing changes nothing else', () => {
    const before = picked();
    const state = run(before, ...type(' Ada ', 'ada@example.com'));
    expect(state).toMatchObject({ name: ' Ada ', email: 'ada@example.com' });
    expect({ ...state, name: '', email: '' }).toEqual(before);
  });

  it('with no dates, asks for both and sends the focus to the calendar', () => {
    const state = run(open(), ...type('Ada', 'ada@example.com'), { type: 'submit' });
    expect(state.formError).toBe('Pick your check-in and check-out dates first.');
    expect(state.spoken).toEqual({ text: 'Pick your check-in and check-out dates first.', turn: 1 });
    expect(state.ask).toEqual({ focus: { to: 'stop' }, turn: 1 });
    expect(state.finished).toBe(false);
  });

  it('with check-in only, asks for check-out', () => {
    const state = run(open(), day(START), { type: 'submit' });
    expect(state.formError).toBe('Pick your check-out date first.');
    expect(state.spoken.text).toBe('Pick your check-out date first.');
    expect(state.ask?.focus).toEqual({ to: 'stop' });
  });

  it('with dates that no longer pass, says what is wrong with them', () => {
    // The page keeps a stay that passes. This is the guard for one that does not, set by hand.
    const stay: Stay = { unit: 'almond', checkIn: BOOKED, checkOut: addDays(BOOKED, 2), guests: 2 };
    const state = run({ ...open(), stay }, ...type('Ada', 'ada@example.com'), { type: 'submit' });
    const why = `Almond Cottage is already booked on the night of ${dateLabel(BOOKED)}. Pick dates that do not cross it.`;
    expect(state.formError).toBe(why);
    expect(state.spoken.text).toBe(why);
    expect(state.finished).toBe(false);
  });

  it('checks the dates before the name and email, and takes old field errors down first', () => {
    const failed = run(picked(), { type: 'submit' });
    expect(failed.nameError).not.toBe('');
    const state = run(failed, { type: 'clear' }, { type: 'submit' });
    expect(state).toMatchObject({ nameError: '', emailError: '', formError: 'Pick your check-in and check-out dates first.' });
  });

  it('with no name and no email, marks both and puts the focus on the name', () => {
    const state = run(picked(), { type: 'submit' });
    expect(state).toMatchObject({
      nameError: 'Add your name so we know who is coming.',
      emailError: 'Add an email address, like name@example.com.',
      formError: 'Check your name and email.',
      finished: false,
    });
    expect(state.spoken).toEqual({ text: 'Check your name and email.', turn: 3 });
    expect(state.ask).toEqual({ focus: { to: 'name', scroll: false }, turn: 3 });
  });

  it('with a name and a bad email, marks the email only and puts the focus on it', () => {
    for (const email of ['', 'ada', 'ada@example', 'ada @example.com', '@example.com']) {
      const state = run(picked(), ...type('Ada', email), { type: 'submit' });
      expect(state, email).toMatchObject({ nameError: '', emailError: 'Add an email address, like name@example.com.', formError: 'Check your name and email.' });
      expect(state.ask?.focus, email).toEqual({ to: 'email' });
    }
  });

  it('with an email and no name, marks the name only. Spaces are not a name', () => {
    for (const name of ['', '   ', '\t']) {
      const state = run(picked(), ...type(name, 'ada@example.com'), { type: 'submit' });
      expect(state, JSON.stringify(name)).toMatchObject({ nameError: 'Add your name so we know who is coming.', emailError: '' });
      expect(state.ask?.focus).toEqual({ to: 'name', scroll: false });
    }
  });

  it('reads the same error out again when the same form is sent twice', () => {
    const once = run(picked(), { type: 'submit' });
    const twice = run(once, { type: 'submit' });
    expect(twice.spoken).toEqual({ text: once.spoken.text, turn: once.spoken.turn + 1 });
  });

  it('takes a field error down once that field is right', () => {
    const state = run(picked(), { type: 'submit' }, ...type('Ada', 'nope'), { type: 'submit' });
    expect(state).toMatchObject({ nameError: '', emailError: 'Add an email address, like name@example.com.' });
  });
});

describe('the sample confirmation', () => {
  it('writes the confirmation, puts the plan and the form away, and moves the focus to its title', () => {
    const state = run(picked(), ...type('  Ada  ', ' ada@example.com '), { type: 'submit' });
    expect(state.finished).toBe(true);
    expect(state.doneText).toBe(confirmation(priceStay(almond, START, END), 2, 'Ada'));
    expect(state.doneText.startsWith('Thanks, Ada. Almond Cottage, ')).toBe(true);
    expect(state).toMatchObject({ formError: '', nameError: '', emailError: '' });
    expect(state.ask).toEqual({ focus: { to: 'done', scroll: false }, turn: 3 });
    expect(boxView(state)).toMatchObject({ planShown: false, formShown: false, doneShown: true });
  });

  it('empties the line that is read out, so the title is what is heard', () => {
    const state = made();
    expect(state.spoken).toEqual({ text: '', turn: 3 });
  });

  it('says on the phone bar that it was a sample and nothing was sent', () => {
    expect(boxView(made()).bar).toEqual({ main: 'Sample request made', sub: 'Nothing was sent', action: 'See it' });
  });

  it('keeps the email out of everything the page shows', () => {
    const state = made();
    expect(state.doneText).not.toContain('ada@example.com');
    expect(JSON.stringify(boxView(state))).not.toContain('ada@example.com');
  });

  it('keeps no more of a name or an email address than the fields take, so pages of text are never held or shown back', () => {
    const state = run(picked(), ...type('N'.repeat(5_000), `${'e'.repeat(5_000)}@example.com`));
    expect(state.name).toBe('N'.repeat(MAX_NAME_LENGTH));
    expect(state.email).toBe('e'.repeat(MAX_EMAIL_LENGTH));
    const sent = run(picked(), ...type(`Ada ${'🌴'.repeat(5_000)}`, 'ada@example.com'), { type: 'submit' });
    expect(sent.finished).toBe(true);
    expect(sent.doneText.startsWith(`Thanks, Ada ${'🌴'.repeat(MAX_NAME_LENGTH - 4)}. Almond Cottage, `)).toBe(true);
    // A name of ordinary length is kept as it was typed.
    expect(run(picked(), ...type('Zoë Søren-Okonkwo', 'z@example.com')).name).toBe('Zoë Søren-Okonkwo');
  });

  it('counts the guests that were picked', () => {
    const state = run(picked(), { type: 'guests', by: 1 }, ...type('Ada', 'ada@example.com'), { type: 'submit' });
    expect(state.doneText).toContain('2 nights, 3 guests.');
  });
});

describe('Plan another stay', () => {
  it('starts a new, empty stay in the same place for the same guests', () => {
    const before = run(picked(), { type: 'guests', by: 1 }, { type: 'month', by: 1 }, ...type('Ada', 'ada@example.com'), { type: 'submit' });
    const state = run(before, { type: 'again' });
    expect(state.stay).toEqual({ unit: 'almond', checkIn: null, checkOut: null, guests: 3 });
    expect(state).toMatchObject({ finished: false, name: '', email: '', refusal: '', focusIso: null, month: '2026-12' });
    expect(state.spoken).toEqual({ text: 'Pick your check-in date.', turn: before.spoken.turn + 1 });
    expect(state.ask).toEqual({ focus: { to: 'stop' }, turn: before.spoken.turn + 1 });
    expect(boxView(state)).toMatchObject({ planShown: true, formShown: true, doneShown: false, hint: 'Pick your check-in date.', price: null });
    expect(boxView(state).bar.action).toBe('Pick dates');
  });

  it('takes down a reason that was still on show when the request was made', () => {
    // Both dates are picked, a booked day is pressed and turned down, and the request is made anyway.
    const refused = run(picked(), day(BOOKED));
    expect(refused.refusal).toContain('Your dates are unchanged.');
    const state = run(refused, ...type('Ada', 'ada@example.com'), { type: 'submit' }, { type: 'again' });
    expect(state.refusal).toBe('');
    expect(boxView(state)).toMatchObject({ hint: 'Pick your check-in date.', hintRefused: false });
  });

  it('leaves a notice that was on show before the request where it was', () => {
    // A link made for another place opens with its dates and a notice. Nothing has to be pressed before the request.
    const linked = open(`?u=garden-1&in=${START}&out=${END}&g=2`);
    expect(linked.stay).toMatchObject({ checkIn: START, checkOut: END });
    expect(linked.notice).not.toBe('');
    const state = run(linked, ...type('Ada', 'ada@example.com'), { type: 'submit' }, { type: 'again' });
    expect(state.notice).toBe(linked.notice);
  });

  it('starts from the new today when the confirmation was left open overnight', () => {
    const state = run(made(), { type: 'today', today: '2027-01-05' }, { type: 'again' });
    expect(state).toMatchObject({ today: '2027-01-05', month: '2027-01' });
    expect(days(state).find((cell) => cell.button)?.iso).toBe('2027-01-05');
  });
});

describe('the phone bar', () => {
  it('shows the lowest rate and goes to the box, as it does with no script, until there is a price', () => {
    expect(boxView(open()).bar).toEqual({ main: 'From $165 a night', sub: 'Example price', action: 'Pick dates' });
    expect(barTarget(open())).toBeNull();
    expect(barTarget(run(open(), day(START)))).toBeNull();
    const state = open();
    expect(run(state, { type: 'bar' })).toBe(state);
  });

  it('shows the total once there is a price, and goes to the name field', () => {
    const state = picked();
    const total = moneyLabel(priceStay(almond, START, END).totalCents);
    expect(boxView(state).bar).toEqual({ main: `Total ${total}`, sub: '2 nights. Example price', action: 'Book these dates' });
    expect(barTarget(state)).toBe('name');
    const pressed = run(state, { type: 'bar' });
    expect(pressed.ask).toEqual({ focus: { to: 'name', scroll: true }, turn: 3 });
    expect(pressed.spoken).toEqual(state.spoken);
    expect(pressed.stay).toEqual(state.stay);
  });

  it('goes to the sample confirmation once it is made', () => {
    const state = made();
    expect(barTarget(state)).toBe('done');
    expect(run(state, { type: 'bar' }).ask).toEqual({ focus: { to: 'done', scroll: true }, turn: 4 });
  });

  it('asks again each time it is pressed, so a second press scrolls back', () => {
    const once = run(picked(), { type: 'bar' });
    const twice = run(once, { type: 'bar' });
    expect(twice.ask?.turn).toBe((once.ask?.turn ?? 0) + 1);
  });
});

describe('a page left open past midnight', () => {
  const tomorrow = addDays(TODAY, 1);

  it('does nothing while it is still the same day', () => {
    const state = picked();
    expect(run(state, { type: 'today', today: TODAY })).toBe(state);
  });

  it('keeps a stay that still passes, and says nothing', () => {
    const before = picked();
    const state = run(before, { type: 'today', today: tomorrow });
    expect(state.today).toBe(tomorrow);
    expect(state.stay).toEqual(before.stay);
    expect(state.spoken).toEqual(before.spoken);
    expect(state.notice).toBe('');
  });

  it('lets go of dates that have passed, out loud and in the notice, and keeps the place and the guests', () => {
    const later = addDays(START, 1);
    const state = run(picked(), { type: 'guests', by: 1 }, { type: 'today', today: later });
    const said = `${dateLabel(START)} has already passed. Pick new dates.`;
    expect(state.stay).toEqual({ unit: 'almond', checkIn: null, checkOut: null, guests: 3 });
    expect(state.notice).toBe(said);
    expect(state.spoken).toEqual({ text: said, turn: 4 });
  });

  it('lets go of a check-in on its own that has passed', () => {
    const state = run(open(), day(START), { type: 'today', today: addDays(START, 1) });
    expect(state.stay).toMatchObject({ checkIn: null, checkOut: null });
    expect(state.notice).toBe(`${dateLabel(START)} has already passed. Pick new dates.`);
  });

  it('draws the calendar from the new today: yesterday is no longer a day to press', () => {
    const before = open();
    expect(dayAt(before, TODAY).button).toBe(true);
    const after = run(before, { type: 'today', today: tomorrow });
    expect(dayAt(after, TODAY)).toMatchObject({ button: false, suffix: ', passed' });
    expect(dayAt(after, tomorrow).button).toBe(true);
  });

  it('turns the page forward when the month on show has passed', () => {
    const state = run(open(), { type: 'today', today: '2027-01-05' });
    expect(state.month).toBe('2027-01');
    expect(boxView(state)).toMatchObject({ earlierOff: true, monthTitle: 'January 2027' });
  });

  it('keeps a later month on show where it was', () => {
    const state = run(open(), { type: 'month', by: 1 }, { type: 'month', by: 1 }, { type: 'today', today: tomorrow });
    expect(state.month).toBe('2027-02');
  });

  it('forgets a focused day that has passed, and keeps one that has not', () => {
    const passed = run({ ...open(), focusIso: TODAY }, { type: 'today', today: tomorrow });
    expect(passed.focusIso).toBeNull();
    const kept = run({ ...open(), focusIso: tomorrow }, { type: 'today', today: tomorrow });
    expect(kept.focusIso).toBe(tomorrow);
  });

  it('takes a reason on show down, and leaves an earlier notice when there is nothing new to say', () => {
    const refused = run(open(), day(BOOKED));
    expect(run(refused, { type: 'today', today: tomorrow }).refusal).toBe('');
    const stale = open('?u=almond&in=2026-11-02&out=2026-11-06&g=3');
    expect(run(stale, { type: 'today', today: tomorrow }).notice).toBe(stale.notice);
  });

  it('leaves the sample confirmation as it was written', () => {
    const before = made();
    const state = run(before, { type: 'today', today: addDays(START, 1) });
    expect(state).toEqual({ ...before, today: addDays(START, 1) });
    expect(boxView(state)).toMatchObject({ doneShown: true, planShown: false });
  });

  it('asks for nothing when the focus was somewhere else on the page', () => {
    const before = picked();
    expect(run(before, { type: 'today', today: addDays(START, 1) }).ask).toEqual(before.ask);
    expect(run(before, { type: 'today', today: addDays(START, 1), focusInCalendar: false }).ask).toEqual(before.ask);
  });

  it('puts the focus back on the Tab stop when it was in the calendar: the day it was on may no longer be a button', () => {
    const before: BoxState = { ...open(), focusIso: TODAY };
    const state = run(before, { type: 'today', today: tomorrow, focusInCalendar: true });
    expect(state.ask).toEqual({ focus: { to: 'stop' }, turn: 1 });
    // The day that had the focus has passed, so the Tab stop is a day that can still be pressed.
    expect(dayAt(state, TODAY).button).toBe(false);
    expect(boxView(state).stop).not.toBeNull();
    expect(dayAt(state, boxView(state).stop ?? '')).toMatchObject({ button: true, tabStop: true });
  });

  it('asks again each time, with a turn later than anything said or asked before', () => {
    const before = picked();
    const earlier = Math.max(before.spoken.turn, before.ask?.turn ?? 0);
    const state = run(before, { type: 'today', today: tomorrow, focusInCalendar: true });
    expect(state.ask).toEqual({ focus: { to: 'stop' }, turn: earlier + 1 });
    const next = run(state, { type: 'today', today: addDays(tomorrow, 1), focusInCalendar: true });
    expect(next.ask).toEqual({ focus: { to: 'stop' }, turn: earlier + 2 });
  });

  it('says what it let go of and puts the focus back in the same turn', () => {
    const before = picked();
    const state = run(before, { type: 'today', today: addDays(START, 1), focusInCalendar: true });
    expect(state.spoken.text).toBe(`${dateLabel(START)} has already passed. Pick new dates.`);
    expect(state.ask).toEqual({ focus: { to: 'stop' }, turn: state.spoken.turn });
    expect(state.spoken.turn).toBeGreaterThan(Math.max(before.spoken.turn, before.ask?.turn ?? 0));
  });

  it('moves no focus on the same day, or while the sample confirmation is on show', () => {
    const same = open();
    expect(run(same, { type: 'today', today: TODAY, focusInCalendar: true })).toBe(same);
    const before = made();
    expect(run(before, { type: 'today', today: addDays(START, 1), focusInCalendar: true }).ask).toEqual(before.ask);
  });
});

describe('when the address cannot be written', () => {
  it('stops saying the link can be shared, and says it again once a write goes through', () => {
    const refused = run(picked(), { type: 'address', upToDate: false });
    expect(refused.shareable).toBe(false);
    expect(boxView(refused).shareShown).toBe(false);
    const back = run(refused, { type: 'address', upToDate: true });
    expect(back.shareable).toBe(true);
    expect(boxView(back).shareShown).toBe(true);
  });

  it('carries on: the stay, what was said and the focus are untouched', () => {
    const before = picked();
    const state = run(before, { type: 'address', upToDate: false });
    expect({ ...state, shareable: true }).toEqual(before);
    expect(run(state, day(firstStart(almond, END))).stay.checkIn).toBe(firstStart(almond, END));
  });

  it('hands back the same state when nothing changed', () => {
    const before = picked();
    expect(run(before, { type: 'address', upToDate: true })).toBe(before);
  });
});

describe('what the box shows', () => {
  it('says "Not picked yet" for each date until it is picked', () => {
    expect(boxView(open())).toMatchObject({ checkIn: 'Not picked yet', checkOut: 'Not picked yet' });
    expect(boxView(run(open(), day(START)))).toMatchObject({ checkIn: dateLabel(START), checkOut: 'Not picked yet' });
    expect(boxView(picked())).toMatchObject({ checkIn: dateLabel(START), checkOut: dateLabel(END) });
  });

  it('gives the hint under the month for each step of picking', () => {
    expect(boxView(open())).toMatchObject({ hint: 'Pick your check-in date.', hintRefused: false });
    expect(boxView(run(open(), day(START))).hint).toBe('Now pick your check-out date. The shortest stay is 2 nights.');
    expect(boxView(picked()).hint).toBe('Your dates are picked. Press another day to start again.');
  });

  it('shows no price until the stay has one, then every line of it', () => {
    expect(boxView(open()).price).toBeNull();
    expect(boxView(run(open(), day(START))).price).toBeNull();
    const rows = boxView(picked()).price;
    expect(rows).toEqual(breakdown(priceStay(almond, START, END)));
    expect(rows?.map((row) => row.kind)).toEqual(['nights', 'saving', 'fee', 'tax', 'total']);
  });

  it('lays the month out in weeks from Sunday, with gaps before the 1st and after the last day', () => {
    const view = boxView(open());
    expect(view.monthTitle).toBe('December 2026');
    expect(view.weeks.every((week) => week.length === 7)).toBe(true);
    // 1 December 2026 is a Tuesday.
    expect(view.weeks[0]?.slice(0, 3).map((cell) => cell?.number ?? null)).toEqual([null, null, 1]);
    expect(days(open())).toHaveLength(31);
  });

  it('shows days outside the calendar as plain text with the reason for anyone reading cell by cell', () => {
    const before = dayAt(open(), '2026-12-01');
    expect(before).toMatchObject({ button: false, number: 1, suffix: ', passed', tabStop: false });
    let last = open();
    for (let step = 0; step < 12; step += 1) last = run(last, { type: 'month', by: 1 });
    expect(dayAt(last, '2027-12-08')).toMatchObject({ button: false, suffix: ', not open for booking yet' });
    expect(dayAt(last, '2027-12-07').button).toBe(true);
  });

  it('names every day in full, and marks a day that cannot be pressed as off without taking it out of reach', () => {
    expect(dayAt(open(), START)).toMatchObject({ button: true, off: false, booked: false, role: null, name: `${dateLabel(START)}, free` });
    for (const cell of days(open())) {
      expect(cell.name.startsWith(`${dateLabel(cell.iso)}, `), cell.iso).toBe(true);
      // Only a day drawn as plain text shows its reason, and those names have one comma.
      if (!cell.button) expect(cell.suffix, cell.iso).toBe(cell.name.slice(dateLabel(cell.iso).length));
      // A day that is off is still a button: it stays in reach of the keys, and a press on it says why.
      if (cell.iso >= TODAY) expect(cell.button, cell.iso).toBe(true);
    }
    expect(days(open()).some((cell) => cell.button && cell.off)).toBe(true);
  });

  it('draws a booked night as booked, and off', () => {
    const state: BoxState = { ...open(), month: BOOKED.slice(0, 7) };
    expect(dayAt(state, BOOKED)).toMatchObject({ button: true, off: true, booked: true, name: `${dateLabel(BOOKED)}, booked` });
  });

  it('does not draw a booked night as booked when it can be the check-out day: the stay ends that morning', () => {
    const start = beforeBooking(almond);
    const out = addDays(start, 2);
    const state: BoxState = { ...run(open(), day(start)), month: out.slice(0, 7) };
    expect(isBooked(almond, out)).toBe(true);
    expect(dayAt(state, out)).toMatchObject({ off: false, booked: false, name: `${dateLabel(out)}, check out here for 2 nights` });
    // Once it is the check-out day, it carries that role and still is not drawn as booked.
    const done: BoxState = { ...run(state, day(out)), month: out.slice(0, 7) };
    expect(dayAt(done, out)).toMatchObject({ role: 'out', booked: false });
  });

  it('marks check-in, check-out and the nights between', () => {
    const start = firstStart(almond, '2027-02-01');
    const outs = checkOuts(almond, start, TODAY);
    const out = outs.find((iso) => iso === addDays(start, 3)) ?? outs[0] ?? '';
    expect(out).not.toBe('');
    const both = run(open(), day(start), day(out));
    // Each day is looked for in its own month, so every line here runs whichever months the stay falls in.
    const shown = (iso: string): DayView => dayAt({ ...both, month: iso.slice(0, 7) }, iso);
    expect(shown(start)).toMatchObject({ role: 'in', name: `${dateLabel(start)}, check-in` });
    expect(shown(out)).toMatchObject({ role: 'out', name: `${dateLabel(out)}, check-out` });
    expect(shown(addDays(start, 1))).toMatchObject({ role: 'between', name: `${dateLabel(addDays(start, 1))}, part of your stay` });
  });

  it('has exactly one Tab stop in any month with a day to press: the focused day, or check-in, or the first day to press', () => {
    const empty = open();
    expect(days(empty).filter((cell) => cell.tabStop)).toHaveLength(1);
    expect(boxView(empty).stop).toBe(days(empty).find((cell) => cell.button && !cell.off)?.iso);
    const withIn = run(open(), day(START), { type: 'month', by: 1 }, { type: 'month', by: -1 });
    expect(boxView(withIn).stop).toBe(START);
    const focused = run(open(), day(START), { type: 'key', from: START, key: 'ArrowRight' });
    expect(boxView(focused).stop).toBe(addDays(START, 1));
    expect(days(focused).filter((cell) => cell.tabStop).map((cell) => cell.iso)).toEqual([addDays(START, 1)]);
  });

  it('says the link can be shared from the start', () => {
    expect(boxView(open()).shareShown).toBe(true);
  });

  it('shows the plan and the form, not the confirmation, until a request is made', () => {
    expect(boxView(open())).toMatchObject({ planShown: true, formShown: true, doneShown: false });
  });

  it('shows the notice only while there is one', () => {
    expect(boxView(open()).notice).toBe('');
    const stale = open('?u=almond&in=2026-11-02&out=2026-11-06&g=3');
    expect(boxView(stale).notice).toBe(stale.notice);
  });
});

describe('the box as a whole', () => {
  it('never changes the state it was handed', () => {
    const before = picked();
    const copy = JSON.parse(JSON.stringify(before)) as BoxState;
    const actions: BoxAction[] = [
      day(BOOKED),
      day(firstStart(almond, END)),
      { type: 'guests', by: 1 },
      { type: 'clear' },
      { type: 'month', by: 1 },
      { type: 'key', from: START, key: 'ArrowRight' },
      { type: 'field', field: 'name', value: 'Ada' },
      { type: 'bar' },
      { type: 'submit' },
      { type: 'again' },
      { type: 'today', today: addDays(START, 1) },
      { type: 'address', upToDate: false },
    ];
    for (const action of actions) boxReduce(before, action);
    expect(before).toEqual(copy);
  });

  it('gives the same answer for the same press, so it is safe to run twice', () => {
    const before = picked();
    expect(boxReduce(before, { type: 'submit' })).toEqual(boxReduce(before, { type: 'submit' }));
    expect(boxReduce(before, day(BOOKED))).toEqual(boxReduce(before, day(BOOKED)));
  });

  it('keeps a stay that passes through a long run of presses in any order', () => {
    let seed = 20261208;
    const random = (): number => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    let state = run(open(), ...type('Ada', 'ada@example.com'));
    let confirmed = 0;
    for (let step = 0; step < 600; step += 1) {
      const roll = random();
      const iso = addDays(TODAY, Math.floor(random() * 400) - 10);
      const action: BoxAction =
        roll < 0.5
          ? day(iso)
          : roll < 0.62
            ? { type: 'guests', by: random() < 0.5 ? -1 : 1 }
            : roll < 0.7
              ? { type: 'clear' }
              : roll < 0.82
                ? { type: 'month', by: random() < 0.5 ? -1 : 1 }
                : roll < 0.94
                  ? { type: 'key', from: iso, key: ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End'][Math.floor(random() * 8)] ?? '' }
                  : { type: 'submit' };
      state = boxReduce(state, action);
      // Whatever was pressed, the box can still be drawn, and what it holds is a stay that passes.
      const view = boxView(state);
      expect(view.monthTitle.length).toBeGreaterThan(0);
      expect(state.month >= '2026-12' && state.month <= '2027-12', state.month).toBe(true);
      expect(state.stay.guests >= 1 && state.stay.guests <= almond.sleeps).toBe(true);
      if (state.stay.checkIn !== null && state.stay.checkOut !== null) expect(view.price, `${state.stay.checkIn} to ${state.stay.checkOut}`).not.toBeNull();
      expect(days(state).filter((cell) => cell.tabStop).length).toBeLessThanOrEqual(1);
      if (state.finished) {
        confirmed += 1;
        state = run(state, { type: 'again' }, ...type('Ada', 'ada@example.com'));
        expect(state.stay).toMatchObject({ checkIn: null, checkOut: null });
      }
    }
    // The run is long enough to get all the way to a confirmation more than once.
    expect(confirmed).toBeGreaterThan(1);
  });
});
