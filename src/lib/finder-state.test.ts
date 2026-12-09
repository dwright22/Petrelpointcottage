import { describe, expect, it } from 'vitest';
import { BOOK_AHEAD_DAYS, MAX_GUESTS, MIN_NIGHTS, UNITS, addDays, dateLabel } from './booking';
import { type FinderAction, type FinderState, finderReduce, finderStart, finderView } from './finder-state';
import { findStays, finderLine } from './planner';

// A Monday, eight days before high season starts. The same day the booking and planner tests use.
const TODAY = '2026-12-07';
const IN = '2027-02-08';
const OUT = '2027-02-12';
const EMPTY_LINE = 'Pick a check-in and a check-out date to see which places are free.';

const run = (state: FinderState, ...actions: FinderAction[]): FinderState => actions.reduce(finderReduce, state);
const dates = (checkIn: string, checkOut: string): FinderAction => ({ type: 'dates', checkIn, checkOut });
/** The line for the stay, as the planner words it. */
const lineFor = (state: FinderState): string => finderLine(findStays(state.stay, state.today), state.stay);

describe('"Check your dates" when the page opens', () => {
  it('starts with no dates and two guests, and says what to do', () => {
    const state = finderStart('', TODAY);
    expect(state.today).toBe(TODAY);
    expect(state.stay).toEqual({ unit: null, checkIn: null, checkOut: null, guests: 2 });
    expect(state.spoken).toEqual({ text: EMPTY_LINE, turn: 1 });
  });

  it('opens a shared link on its dates and guests, and says how many places are free', () => {
    const state = finderStart(`?in=${IN}&out=${OUT}&g=3`, TODAY);
    expect(state.stay).toEqual({ unit: null, checkIn: IN, checkOut: OUT, guests: 3 });
    expect(state.spoken.text).toMatch(new RegExp(`^(\\d of 6 places (is|are) free|No place is free) for 4 nights from ${dateLabel(IN)}, for 3 guests`));
    expect(state.spoken.text).toBe(lineFor(state));
  });

  it('is for every place, so a place named in the address is not part of it', () => {
    // Almond Cottage sleeps three. Named in the link, it would bring five guests down to three.
    const state = finderStart('?u=almond&g=5', TODAY);
    expect(state.stay).toEqual({ unit: null, checkIn: null, checkOut: null, guests: 5 });
    expect(state.spoken.text).toBe(EMPTY_LINE);
    // A place that is not on the list is not complained about here either.
    expect(finderStart('?u=penthouse', TODAY).spoken.text).toBe(EMPTY_LINE);
    expect(finderStart('?u=%3Cscript%3E', TODAY).stay.unit).toBeNull();
  });

  it('says why a stale link lost its dates, then what to do', () => {
    const state = finderStart('?in=2026-11-02&out=2026-11-06&g=3', TODAY);
    expect(state.stay).toEqual({ unit: null, checkIn: null, checkOut: null, guests: 3 });
    expect(state.spoken.text).toBe(`${dateLabel('2026-11-02')} has already passed. Pick new dates. ${EMPTY_LINE}`);
  });

  it('says every reason when a link has more than one thing wrong, and repeats nothing from the address', () => {
    const state = finderStart('?in=%3Cb%3E&g=zz', TODAY);
    expect(state.stay).toEqual({ unit: null, checkIn: null, checkOut: null, guests: 2 });
    expect(state.spoken.text).toBe(
      `The number of guests in that link could not be read, so it is set to 2. The dates in that link could not be read. Pick your dates again. ${EMPTY_LINE}`,
    );
    expect(state.spoken.text).not.toMatch(/[<>]|zz/);
  });

  it('brings a number of guests no place takes down to the most, and says so', () => {
    const state = finderStart('?g=9', TODAY);
    expect(state.stay.guests).toBe(MAX_GUESTS);
    expect(state.spoken.text).toBe(`Our biggest place sleeps 5, so the guests are set to 5. ${EMPTY_LINE}`);
  });
});

describe('the two date fields', () => {
  it('with check-in only, asks for check-out', () => {
    const state = run(finderStart('', TODAY), dates(IN, ''));
    expect(state.stay).toEqual({ unit: null, checkIn: IN, checkOut: null, guests: 2 });
    expect(state.spoken).toEqual({ text: 'Now pick a check-out date.', turn: 2 });
  });

  it('with both dates, says how many places are free', () => {
    const state = run(finderStart('', TODAY), dates(IN, OUT));
    expect(state.stay).toEqual({ unit: null, checkIn: IN, checkOut: OUT, guests: 2 });
    expect(state.spoken.text).toBe(lineFor(state));
    expect(state.spoken.text).toContain(`for 4 nights from ${dateLabel(IN)}, for 2 guests`);
  });

  it('treats a field that is empty or half typed as no date', () => {
    const state = run(finderStart(`?in=${IN}&out=${OUT}`, TODAY), dates('', ''));
    expect(state.stay).toMatchObject({ checkIn: null, checkOut: null });
    expect(state.spoken.text).toBe(EMPTY_LINE);
    // Check-out on its own is not a stay yet, and is not an error either.
    const outOnly = run(finderStart('', TODAY), dates('', OUT));
    expect(outOnly.stay).toMatchObject({ checkIn: null, checkOut: OUT });
    expect(outOnly.spoken.text).toBe(EMPTY_LINE);
  });

  it('says what is wrong with the dates, and leaves what was typed in the fields', () => {
    const wrongWay = run(finderStart('', TODAY), dates(OUT, IN));
    expect(wrongWay.stay).toMatchObject({ checkIn: OUT, checkOut: IN });
    expect(wrongWay.spoken.text).toBe('Check-out has to be after check-in.');
    expect(finderView(wrongWay)).toMatchObject({ checkIn: OUT, checkOut: IN });

    const tooShort = run(finderStart('', TODAY), dates(IN, addDays(IN, 1)));
    expect(tooShort.spoken.text).toBe('The shortest stay is 2 nights.');

    // A date the calendar cannot take is said once its field is left (see "a date that is still being typed").
    const passed = run(finderStart('', TODAY), dates('2026-12-01', '2026-12-05'), { type: 'left' });
    expect(passed.spoken.text).toBe(`${dateLabel('2026-12-01')} has already passed. Pick new dates.`);

    const unread = run(finderStart('', TODAY), dates('20270-01-01', ''), { type: 'left' });
    expect(unread.spoken.text).toBe('Those dates could not be read. Pick your dates again.');
  });

  it('reads the line out again when the same dates are put in again', () => {
    const once = run(finderStart('', TODAY), dates(IN, OUT));
    const twice = run(once, dates(IN, OUT));
    expect(twice.spoken).toEqual({ text: once.spoken.text, turn: once.spoken.turn + 1 });
  });

  it('keeps the guests when the dates change', () => {
    const state = run(finderStart('?g=4', TODAY), dates(IN, OUT));
    expect(state.stay.guests).toBe(4);
  });
});

describe('a date that is still being typed', () => {
  // Typing the year 2027 over a date goes through the years 2, 20 and 202 on the way. The field has a whole date each time.
  const before = run(finderStart('', TODAY), dates(IN, ''));
  const typing = run(before, dates(`0002${IN.slice(4)}`, ''), dates(`0020${IN.slice(4)}`, ''), dates(`0202${IN.slice(4)}`, ''));

  it('is not read out while it is a date the calendar cannot take: the field keeps it, and the line waits', () => {
    expect(typing.stay.checkIn).toBe(`0202${IN.slice(4)}`);
    expect(finderView(typing).checkIn).toBe(`0202${IN.slice(4)}`);
    expect(typing.spoken).toEqual(before.spoken);
    // The same for check-out, for a date past the end of the calendar, and for one that cannot be read.
    for (const odd of ['0202-02-12', addDays(TODAY, BOOK_AHEAD_DAYS + 1), '20270-02-12']) {
      expect(run(before, dates(IN, odd)).spoken, odd).toEqual(before.spoken);
    }
  });

  it('is read out as soon as it is a date the calendar can take, once', () => {
    const whole = run(typing, dates(IN, ''));
    expect(whole.spoken).toEqual({ text: 'Now pick a check-out date.', turn: before.spoken.turn + 1 });
    // The first and the last day of the calendar are taken straight away.
    expect(run(before, dates(TODAY, '')).spoken.turn).toBe(before.spoken.turn + 1);
    expect(run(before, dates(IN, addDays(TODAY, BOOK_AHEAD_DAYS))).spoken.turn).toBe(before.spoken.turn + 1);
  });

  it('is read out, with what is wrong with it, when the field is left with it still in', () => {
    const left = run(typing, { type: 'left' });
    expect(left.stay).toEqual(typing.stay);
    expect(left.spoken).toEqual({ text: lineFor(typing), turn: before.spoken.turn + 1 });
    expect(left.spoken.text).toBe(`${dateLabel(`0202${IN.slice(4)}`)} has already passed. Pick new dates.`);
    // Leaving the field again says nothing more.
    expect(run(left, { type: 'left' })).toBe(left);
  });

  it('says nothing when a field is left and the line is already up to date', () => {
    expect(run(before, { type: 'left' })).toBe(before);
    const fresh = finderStart('', TODAY);
    expect(run(fresh, { type: 'left' })).toBe(fresh);
    const whole = run(typing, dates(IN, OUT));
    expect(run(whole, { type: 'left' })).toBe(whole);
  });

  it('is said with the guests when they change first, and not again when the field is left', () => {
    const guests = run(typing, { type: 'guests', by: 1 });
    expect(guests.spoken.text).toBe(`3 guests. ${lineFor(guests)}`);
    expect(run(guests, { type: 'left' })).toBe(guests);
  });

  it('is said when the other field takes a date the calendar can take', () => {
    const other = run(typing, dates(`0202${IN.slice(4)}`, OUT));
    expect(other.spoken).toEqual({ text: lineFor(other), turn: before.spoken.turn + 1 });
    expect(run(other, { type: 'left' })).toBe(other);
  });

  it('still empties the line of a date when the field is emptied', () => {
    const emptied = run(before, dates('', ''));
    expect(emptied.spoken).toEqual({ text: EMPTY_LINE, turn: before.spoken.turn + 1 });
  });
});

describe('the guests stepper in "Check your dates"', () => {
  it('says the new number before the line about the places', () => {
    const state = run(finderStart('', TODAY), { type: 'guests', by: 1 });
    expect(state.stay.guests).toBe(3);
    expect(state.spoken).toEqual({ text: `3 guests. ${EMPTY_LINE}`, turn: 2 });
  });

  it('checks the places again for the new number', () => {
    const before = run(finderStart('', TODAY), dates(IN, OUT));
    const state = run(before, { type: 'guests', by: 1 }, { type: 'guests', by: 1 });
    expect(state.stay).toEqual({ unit: null, checkIn: IN, checkOut: OUT, guests: 4 });
    expect(state.spoken.text).toBe(`4 guests. ${lineFor(state)}`);
    // Only Petrel House sleeps four.
    expect(finderView(state).rows.filter((row) => row.state === 'small').map((row) => row.unit.id)).toEqual(['garden-1', 'garden-2', 'studio-1', 'studio-2', 'almond']);
  });

  it('goes up to the most any place sleeps, and a press on the button that is off says why', () => {
    const full = finderStart('?g=5', TODAY);
    expect(finderView(full).guests).toEqual({ count: 5, fewerOff: false, moreOff: true });
    expect(finderView(finderStart('?g=4', TODAY)).guests).toEqual({ count: 4, fewerOff: false, moreOff: false });
    const over = run(full, { type: 'guests', by: 1 });
    expect(over.stay.guests).toBe(5);
    expect(over.spoken).toEqual({ text: `Our biggest place sleeps 5. ${EMPTY_LINE}`, turn: 2 });
  });

  it('stops at one guest', () => {
    const one = run(finderStart('', TODAY), { type: 'guests', by: -1 });
    expect(finderView(one).guests).toEqual({ count: 1, fewerOff: true, moreOff: false });
    expect(one.spoken.text).toBe(`1 guest. ${EMPTY_LINE}`);
    const under = run(one, { type: 'guests', by: -1 });
    expect(under.stay.guests).toBe(1);
    expect(under.spoken.text).toBe(`Pick at least 1 guest. ${EMPTY_LINE}`);
  });

  it('can change while the dates are wrong, and still says what is wrong with them', () => {
    const state = run(finderStart('', TODAY), dates(OUT, IN), { type: 'guests', by: 1 });
    expect(state.stay).toEqual({ unit: null, checkIn: OUT, checkOut: IN, guests: 3 });
    expect(state.spoken.text).toBe('3 guests. Check-out has to be after check-in.');
  });
});

describe('"Check your dates" when the page comes back into view', () => {
  const tomorrow = addDays(TODAY, 1);

  it('does nothing on the same day when the page was not restored from history', () => {
    const state = run(finderStart('', TODAY), dates(IN, OUT));
    expect(run(state, { type: 'return', today: TODAY, restored: false })).toBe(state);
  });

  it('checks the dates again when the page was restored from history, on the same day', () => {
    const before = run(finderStart('', TODAY), dates(IN, OUT));
    const state = run(before, { type: 'return', today: TODAY, restored: true });
    expect(state.stay).toEqual(before.stay);
    expect(state.spoken).toEqual({ text: before.spoken.text, turn: before.spoken.turn + 1 });
  });

  it('on a later day, moves the limits of the fields and checks the dates again', () => {
    const before = run(finderStart('', TODAY), dates(IN, OUT));
    const state = run(before, { type: 'return', today: tomorrow, restored: false });
    expect(state.today).toBe(tomorrow);
    expect(state.stay).toEqual(before.stay);
    expect(state.spoken.turn).toBe(before.spoken.turn + 1);
    expect(state.spoken.text).toBe(lineFor(state));
    expect(finderView(state)).toMatchObject({ inMin: tomorrow, inMax: addDays(tomorrow, BOOK_AHEAD_DAYS - MIN_NIGHTS), outMax: addDays(tomorrow, BOOK_AHEAD_DAYS) });
  });

  it('says so when the dates have passed by the time the page is looked at again', () => {
    const first = addDays(TODAY, 1);
    const before = run(finderStart('', TODAY), dates(first, addDays(first, 3)));
    expect(before.spoken.text).toContain('for 3 nights from');
    const state = run(before, { type: 'return', today: addDays(first, 1), restored: false });
    // The fields keep what was typed. The line says why no place is offered for it.
    expect(state.stay).toMatchObject({ checkIn: first, checkOut: addDays(first, 3) });
    expect(state.spoken.text).toBe(`${dateLabel(first)} has already passed. Pick new dates.`);
    expect(finderView(state).rows.every((row) => row.state === 'open')).toBe(true);
  });

  it('never offers a place for dates that passed overnight: no link carries them', () => {
    const first = addDays(TODAY, 1);
    const state = run(finderStart('', TODAY), dates(first, addDays(first, 3)), { type: 'return', today: addDays(first, 1), restored: true });
    for (const row of finderView(state).rows) expect(row.href, row.unit.id).not.toContain('in=');
  });
});

describe('what "Check your dates" shows', () => {
  it('limits the fields to the days the calendar is open, counted from today', () => {
    const view = finderView(finderStart('', TODAY));
    expect(view).toMatchObject({
      checkIn: '',
      checkOut: '',
      inMin: TODAY,
      inMax: addDays(TODAY, BOOK_AHEAD_DAYS - MIN_NIGHTS),
      outMin: addDays(TODAY, MIN_NIGHTS),
      outMax: addDays(TODAY, BOOK_AHEAD_DAYS),
    });
    expect(view).toMatchObject({ inMax: '2027-12-05', outMin: '2026-12-09', outMax: '2027-12-07' });
  });

  it('starts check-out two nights after check-in once check-in is in', () => {
    expect(finderView(run(finderStart('', TODAY), dates(IN, ''))).outMin).toBe(addDays(IN, MIN_NIGHTS));
    expect(finderView(run(finderStart('', TODAY), dates(IN, OUT))).outMin).toBe(addDays(IN, MIN_NIGHTS));
  });

  it('counts check-out from today again when something is wrong with the dates', () => {
    expect(finderView(run(finderStart('', TODAY), dates('2026-12-01', ''))).outMin).toBe(addDays(TODAY, MIN_NIGHTS));
    expect(finderView(run(finderStart('', TODAY), dates(OUT, IN))).outMin).toBe(addDays(TODAY, MIN_NIGHTS));
    // A date that could not be read never reaches the sum: no throw, and the limit is counted from today.
    expect(finderView(run(finderStart('', TODAY), dates('20270-01-01', ''))).outMin).toBe(addDays(TODAY, MIN_NIGHTS));
    expect(finderView(run(finderStart('', TODAY), dates('', OUT))).outMin).toBe(addDays(TODAY, MIN_NIGHTS));
  });

  it('puts the dates in the fields as they were typed', () => {
    expect(finderView(run(finderStart('', TODAY), dates(IN, OUT)))).toMatchObject({ checkIn: IN, checkOut: OUT });
    expect(finderView(finderStart(`?in=${IN}&out=${OUT}`, TODAY))).toMatchObject({ checkIn: IN, checkOut: OUT });
  });

  it('lists every place with its lowest rate and a plain link until the dates are in', () => {
    const view = finderView(finderStart('', TODAY));
    expect(view.rows.map((row) => row.unit.id)).toEqual(UNITS.map((home) => home.id));
    expect(view.rows.map((row) => [row.state, row.href])).toEqual(UNITS.map((home) => ['open', `/stay/${home.id}/`]));
    expect(view.rows[0]?.text).toBe('From $95');
  });

  it('says for each place whether it is free, with the dates in the link when it is', () => {
    const state = run(finderStart('', TODAY), dates(IN, OUT));
    const view = finderView(state);
    expect(view.rows).toEqual(findStays(state.stay, TODAY).rows);
    expect(view.rows.some((row) => row.state === 'free' || row.state === 'booked')).toBe(true);
    for (const row of view.rows) {
      if (row.state === 'free') {
        expect(row.href).toBe(`/stay/${row.unit.id}/?u=${row.unit.id}&in=${IN}&out=${OUT}&g=2`);
        expect(row.text).toMatch(/^Free, \$[\d,.]+ in all$/);
      } else {
        expect(row.state).toBe('booked');
        expect(row.href).toBe(`/stay/${row.unit.id}/`);
        expect(row.text).toBe('Booked on those dates');
      }
    }
  });

  it('carries the guests to every place, even one too small for them', () => {
    const view = finderView(finderStart('?g=4', TODAY));
    for (const row of view.rows) expect(row.href).toBe(`/stay/${row.unit.id}/?u=${row.unit.id}&g=4`);
  });

  it('shows the line that was last read out', () => {
    const state = run(finderStart('', TODAY), { type: 'guests', by: 1 });
    expect(finderView(state).line).toBe(state.spoken.text);
  });
});

describe('"Check your dates" as a whole', () => {
  it('never changes the state it was handed', () => {
    const before = run(finderStart('', TODAY), dates(IN, OUT));
    const copy = JSON.parse(JSON.stringify(before)) as FinderState;
    const actions: FinderAction[] = [dates('', ''), { type: 'guests', by: 1 }, { type: 'return', today: addDays(TODAY, 1), restored: true }];
    for (const action of actions) finderReduce(before, action);
    expect(before).toEqual(copy);
  });

  it('never keeps a place in the stay, whatever is pressed', () => {
    const state = run(finderStart('?u=almond', TODAY), dates(IN, OUT), { type: 'guests', by: 1 }, { type: 'return', today: addDays(TODAY, 1), restored: true });
    expect(state.stay.unit).toBeNull();
  });

  it('can always be drawn, whatever is typed in the fields', () => {
    const typed = ['', 'x', '<script>', '2027-02-30', '0000-00-00', '99999-12-31', IN, OUT, '2026-12-01', '2028-06-01'];
    for (const checkIn of typed) {
      for (const checkOut of typed) {
        const state = run(finderStart('', TODAY), dates(checkIn, checkOut));
        const view = finderView(state);
        expect(view.rows, `${checkIn} to ${checkOut}`).toHaveLength(UNITS.length);
        expect(view.line.length, `${checkIn} to ${checkOut}`).toBeGreaterThan(0);
        expect(view.line, `${checkIn} to ${checkOut}`).not.toMatch(/[<>]|script|99999/);
        for (const row of view.rows) expect(row.href, `${checkIn} to ${checkOut}`).toMatch(/^\/stay\/[a-z0-9-]+\/(\?[a-z0-9=&-]+)?$/);
      }
    }
  });
});
