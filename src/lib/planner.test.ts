import { describe, expect, it } from 'vitest';
import {
  BOOK_AHEAD_DAYS,
  DEFAULT_GUESTS,
  DIRECT_LABEL,
  EMPTY,
  MAX_GUESTS,
  MIN_NIGHTS,
  TAX_LABEL,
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
  quote,
  stayIssue,
  unit,
} from './booking';
import {
  MAX_EMAIL_LENGTH,
  MAX_NAME_LENGTH,
  MAX_TAG_LENGTH,
  type Action,
  type Cell,
  addMonths,
  barFor,
  breakdown,
  carryOver,
  clampMonth,
  clip,
  confirmation,
  emailOk,
  findStays,
  finderLine,
  monthCells,
  monthLabel,
  monthOf,
  monthRange,
  moveDay,
  planSearch,
  reduce,
  restore,
  stayLine,
  tabStop,
  unitPath,
} from './planner';
import { unitPath as sitePath } from './site';

// A Monday, eight days before high season starts. The same day the booking tests use.
const TODAY = '2026-12-07';

const place = (id: string): Unit => {
  const found = unit(id);
  if (!found) throw new Error(id);
  return found;
};
const almond = place('almond');
const blank = (home: Unit, guests = DEFAULT_GUESTS): Stay => ({ unit: home.id, checkIn: null, checkOut: null, guests });

/** The first date after `from` a stay can start on. */
const firstStart = (home: Unit, from = TODAY): string => {
  for (let offset = 1; offset < 300; offset += 1) {
    const iso = addDays(from, offset);
    if (dayFor(home, iso, TODAY).checkIn) return iso;
  }
  throw new Error(`Nowhere to start for ${home.id}`);
};

/** The first date after today where two nights are free and the third is booked. */
const beforeBooking = (home: Unit): string => {
  for (let offset = 1; offset < 300; offset += 1) {
    const iso = addDays(TODAY, offset);
    if (!isBooked(home, iso) && !isBooked(home, addDays(iso, 1)) && isBooked(home, addDays(iso, 2))) return iso;
  }
  throw new Error(`No booking to run into for ${home.id}`);
};

/** The first free night after today whose next night is booked: too short a gap to start a stay. */
const shortGap = (home: Unit): string => {
  for (let offset = 1; offset < 300; offset += 1) {
    const iso = addDays(TODAY, offset);
    if (!isBooked(home, iso) && isBooked(home, addDays(iso, 1))) return iso;
  }
  throw new Error(`No short gap for ${home.id}`);
};

const firstBooked = (home: Unit): string => {
  for (let offset = 1; offset < 300; offset += 1) {
    const iso = addDays(TODAY, offset);
    if (isBooked(home, iso)) return iso;
  }
  throw new Error(`Nothing booked for ${home.id}`);
};

/** Small fixed random numbers, so the fuzz tests run the same way every time. */
const randomFrom = (seed: number) => {
  let state = seed >>> 0;
  return (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
};

const press = (stay: Stay, ...days: string[]): Stay => days.reduce((now, iso) => reduce(now, { type: 'day', iso }, TODAY).stay, stay);
const flat = (weeks: (Cell | null)[][]): Cell[] => weeks.flatMap((week) => week.flatMap((cell) => cell ?? []));

describe('picking the dates', () => {
  it('the first press is check-in, and the page asks for check-out', () => {
    const start = firstStart(almond);
    const step = reduce(blank(almond), { type: 'day', iso: start }, TODAY);
    expect(step.changed).toBe(true);
    expect(step.stay).toEqual({ unit: 'almond', checkIn: start, checkOut: null, guests: 2 });
    expect(step.say).toBe(`Check-in ${dateLabel(start)}. Now pick your check-out date.`);
  });

  it('the second press is check-out, and the nights and the total are said', () => {
    const start = firstStart(almond);
    const end = checkOuts(almond, start, TODAY)[0] ?? '';
    const step = reduce(press(blank(almond), start), { type: 'day', iso: end }, TODAY);
    expect(step.changed).toBe(true);
    expect(step.stay).toEqual({ unit: 'almond', checkIn: start, checkOut: end, guests: 2 });
    const total = moneyLabel(priceStay(almond, start, end).totalCents);
    expect(step.say).toBe(`Check-out ${dateLabel(end)}. 2 nights in Almond Cottage, 2 guests. Total ${total}, example price.`);
  });

  it('checking out on the day the next guest arrives is allowed', () => {
    const start = beforeBooking(almond);
    const end = addDays(start, 2);
    expect(isBooked(almond, end)).toBe(true);
    const step = reduce(press(blank(almond), start), { type: 'day', iso: end }, TODAY);
    expect(step.changed).toBe(true);
    expect(step.stay.checkOut).toBe(end);
  });

  it('a stay cannot cross a booked night: the press is turned down, the reason is said and check-in is kept', () => {
    const start = beforeBooking(almond);
    const before = press(blank(almond), start);
    const step = reduce(before, { type: 'day', iso: addDays(start, 3) }, TODAY);
    expect(step.changed).toBe(false);
    expect(step.stay).toEqual(before);
    expect(step.say).toBe(
      `Almond Cottage is already booked on the night of ${dateLabel(addDays(start, 2))}. Pick dates that do not cross it. Check-in is still ${dateLabel(start)}.`,
    );
  });

  it('one night is too short', () => {
    const start = firstStart(almond);
    const before = press(blank(almond), start);
    const step = reduce(before, { type: 'day', iso: addDays(start, 1) }, TODAY);
    expect(step.changed).toBe(false);
    expect(step.stay).toEqual(before);
    expect(step.say).toBe(`The shortest stay is ${MIN_NIGHTS} nights. Check-in is still ${dateLabel(start)}.`);
  });

  it('pressing check-in again lets go of it', () => {
    const start = firstStart(almond);
    const step = reduce(press(blank(almond), start), { type: 'day', iso: start }, TODAY);
    expect(step.changed).toBe(true);
    expect(step.stay).toEqual(blank(almond));
    expect(step.say).toBe('Check-in cleared. Pick your check-in date.');
  });

  it('pressing an earlier day moves check-in there', () => {
    const start = firstStart(almond);
    const later = firstStart(almond, addDays(start, 12));
    const step = reduce(press(blank(almond), later), { type: 'day', iso: start }, TODAY);
    expect(step.stay).toEqual({ ...blank(almond), checkIn: start });
    expect(step.say).toContain(`Check-in ${dateLabel(start)}.`);
  });

  it('with both dates picked, the next press starts a new stay there', () => {
    const start = firstStart(almond);
    const end = checkOuts(almond, start, TODAY)[0] ?? '';
    const again = firstStart(almond, addDays(start, 20));
    const step = reduce(press(blank(almond), start, end), { type: 'day', iso: again }, TODAY);
    expect(step.changed).toBe(true);
    expect(step.stay).toEqual({ ...blank(almond), checkIn: again });
  });

  it('with both dates picked, a press on a night that cannot start a stay keeps the stay', () => {
    const start = firstStart(almond);
    const end = checkOuts(almond, start, TODAY)[0] ?? '';
    const whole = press(blank(almond), start, end);
    const step = reduce(whole, { type: 'day', iso: firstBooked(almond) }, TODAY);
    expect(step.changed).toBe(false);
    expect(step.stay).toEqual(whole);
    expect(step.say).toContain('already booked');
    expect(step.say).toContain('Your dates are unchanged.');
  });

  it('a booked night, a night that has passed and a night too far ahead cannot be check-in, and each says why', () => {
    const booked = firstBooked(almond);
    const none = blank(almond);
    expect(reduce(none, { type: 'day', iso: booked }, TODAY)).toEqual({
      stay: none,
      changed: false,
      say: `Almond Cottage is already booked on the night of ${dateLabel(booked)}. Pick dates that do not cross it.`,
    });
    const past = reduce(none, { type: 'day', iso: '2026-12-01' }, TODAY);
    expect(past.changed).toBe(false);
    expect(past.say).toBe(`${dateLabel('2026-12-01')} has already passed. Pick new dates.`);
    const far = reduce(none, { type: 'day', iso: addDays(TODAY, BOOK_AHEAD_DAYS) }, TODAY);
    expect(far.changed).toBe(false);
    expect(far.say).toContain('Bookings are open up to');
  });

  it('a free night with a booked night straight after it cannot start a stay, and the page says so', () => {
    const gap = shortGap(almond);
    const step = reduce(blank(almond), { type: 'day', iso: gap }, TODAY);
    expect(step.changed).toBe(false);
    expect(step.stay).toEqual(blank(almond));
    expect(step.say).toBe(`A stay cannot start on ${dateLabel(gap)}. The shortest stay is 2 nights and the next night is booked.`);
  });

  it('tonight can be check-in when it is free', () => {
    const home = UNITS.find((item) => dayFor(item, TODAY, TODAY).checkIn);
    if (!home) throw new Error('every unit is booked tonight');
    expect(reduce(blank(home), { type: 'day', iso: TODAY }, TODAY).stay.checkIn).toBe(TODAY);
  });

  it('a date that is not a date, and a stay with no place, change nothing', () => {
    for (const iso of ['2027-02-30', 'soon', '<b>', '']) {
      const step = reduce(blank(almond), { type: 'day', iso }, TODAY);
      expect(step.changed).toBe(false);
      expect(step.stay).toEqual(blank(almond));
      expect(step.say).not.toContain(iso || 'undefined');
    }
    const nowhere = reduce(EMPTY, { type: 'day', iso: firstStart(almond) }, TODAY);
    expect(nowhere).toEqual({ stay: EMPTY, changed: false, say: 'Pick a place to stay first.' });
    const lost = reduce({ ...EMPTY, unit: 'nope' }, { type: 'day', iso: firstStart(almond) }, TODAY);
    expect(lost.changed).toBe(false);
  });

  it('clearing the dates keeps the place and the guests', () => {
    const start = firstStart(almond);
    const end = checkOuts(almond, start, TODAY)[0] ?? '';
    const step = reduce(press(blank(almond, 3), start, end), { type: 'clear' }, TODAY);
    expect(step).toEqual({ stay: blank(almond, 3), changed: true, say: 'Dates cleared. Pick your check-in date.' });
    expect(reduce(blank(almond), { type: 'clear' }, TODAY).changed).toBe(false);
  });
});

describe('guests', () => {
  it('goes up to what the place sleeps and down to one, and says the number', () => {
    expect(reduce(blank(almond), { type: 'guests', guests: 3 }, TODAY)).toEqual({ stay: blank(almond, 3), changed: true, say: '3 guests.' });
    expect(reduce(blank(almond), { type: 'guests', guests: 1 }, TODAY)).toEqual({ stay: blank(almond, 1), changed: true, say: '1 guest.' });
  });

  it('will not go past what the place sleeps, or below one, and says why', () => {
    expect(reduce(blank(almond, 3), { type: 'guests', guests: 4 }, TODAY)).toEqual({
      stay: blank(almond, 3),
      changed: false,
      say: 'Almond Cottage sleeps up to 3.',
    });
    expect(reduce(blank(almond, 1), { type: 'guests', guests: 0 }, TODAY)).toEqual({ stay: blank(almond, 1), changed: false, say: 'Pick at least 1 guest.' });
    expect(reduce(blank(almond), { type: 'guests', guests: 1.5 }, TODAY).changed).toBe(false);
    expect(reduce(blank(almond), { type: 'guests', guests: Number.NaN }, TODAY).changed).toBe(false);
  });

  it('with no place picked, stops at the biggest place', () => {
    expect(reduce(EMPTY, { type: 'guests', guests: MAX_GUESTS }, TODAY).stay.guests).toBe(MAX_GUESTS);
    const over = reduce({ ...EMPTY, guests: MAX_GUESTS }, { type: 'guests', guests: MAX_GUESTS + 1 }, TODAY);
    expect(over.changed).toBe(false);
    expect(over.say).toBe(`Our biggest place sleeps ${MAX_GUESTS}.`);
  });

  it('changes the guests whatever dates are being typed on the Stay page, and keeps them', () => {
    const typing: Stay = { unit: null, checkIn: '2027-01-16', checkOut: '2027-01-12', guests: 2 };
    expect(reduce(typing, { type: 'guests', guests: 4 }, TODAY).stay).toEqual({ ...typing, guests: 4 });
  });

  it('says the total again when the dates are already picked', () => {
    const start = firstStart(almond);
    const end = checkOuts(almond, start, TODAY)[0] ?? '';
    const step = reduce(press(blank(almond), start, end), { type: 'guests', guests: 3 }, TODAY);
    expect(step.say).toBe(`3 guests. 2 nights in Almond Cottage, 3 guests. Total ${moneyLabel(priceStay(almond, start, end).totalCents)}, example price.`);
  });
});

describe('fuzz: whatever is pressed, the stay is one that passes', () => {
  it('holds for every unit over a few thousand presses', () => {
    const random = randomFrom(20261207);
    for (const home of UNITS) {
      let stay = blank(home);
      for (let turn = 0; turn < 600; turn += 1) {
        const roll = random();
        const action: Action =
          roll < 0.8
            ? { type: 'day', iso: addDays(TODAY, Math.floor(random() * 420) - 20) }
            : roll < 0.95
              ? { type: 'guests', guests: Math.floor(random() * 8) - 1 }
              : { type: 'clear' };
        const step = reduce(stay, action, TODAY);
        expect(stayIssue(step.stay, TODAY)).toBeNull();
        expect(step.stay.unit).toBe(home.id);
        if (step.stay.checkOut !== null) {
          expect(step.stay.checkIn).not.toBeNull();
          expect(quote(step.stay, TODAY).ok).toBe(true);
        }
        expect(step.changed).toBe(JSON.stringify(step.stay) !== JSON.stringify(stay));
        if (!step.changed) expect(step.say).not.toBe('');
        expect(step.say).not.toMatch(/[–—]/);
        stay = step.stay;
      }
    }
  });
});

describe('the calendar', () => {
  it('names and steps months', () => {
    expect(monthOf('2027-01-12')).toBe('2027-01');
    expect(addMonths('2026-12', 1)).toBe('2027-01');
    expect(addMonths('2027-01', -1)).toBe('2026-12');
    expect(addMonths('2026-12', 14)).toBe('2028-02');
    expect(addMonths('2027-06', 0)).toBe('2027-06');
    expect(monthLabel('2027-01')).toBe('January 2027');
  });

  it('opens from this month to the month of the last check-out date, and no further', () => {
    expect(monthRange(TODAY)).toEqual({ first: '2026-12', last: monthOf(addDays(TODAY, BOOK_AHEAD_DAYS)) });
    expect(clampMonth('2026-11', TODAY)).toBe('2026-12');
    expect(clampMonth('2031-01', TODAY)).toBe('2027-12');
    expect(clampMonth('2027-03', TODAY)).toBe('2027-03');
    expect(clampMonth('junk', TODAY)).toBe('2026-12');
  });

  it('lays a month out in weeks from Sunday, each day with its full spoken name', () => {
    const weeks = monthCells(almond, '2027-02', blank(almond), TODAY);
    expect(weeks.every((week) => week.length === 7)).toBe(true);
    const cells = flat(weeks);
    expect(cells).toHaveLength(28);
    // 1 February 2027 is a Monday.
    expect(weeks[0]?.[0]).toBeNull();
    expect(weeks[0]?.[1]?.iso).toBe('2027-02-01');
    expect(cells.map((cell) => cell.number)).toEqual(Array.from({ length: 28 }, (_, index) => index + 1));
    for (const cell of cells) {
      expect(cell.button).toBe(true);
      expect(cell.name.startsWith(`${dateLabel(cell.iso)}, `)).toBe(true);
    }
  });

  it('days that have passed are not buttons, and today is', () => {
    const cells = flat(monthCells(almond, '2026-12', blank(almond), TODAY));
    expect(cells.filter((cell) => !cell.button).map((cell) => cell.iso)).toEqual(['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06']);
    expect(cells.find((cell) => cell.iso === TODAY)?.button).toBe(true);
    expect(cells.find((cell) => cell.iso === '2026-12-01')?.name).toBe(`${dateLabel('2026-12-01')}, passed`);
  });

  it('the last day of the calendar is for checking out only, and nothing after it is a button', () => {
    const last = addDays(TODAY, BOOK_AHEAD_DAYS);
    const cells = flat(monthCells(almond, monthOf(last), blank(almond), TODAY));
    const end = cells.find((cell) => cell.iso === last);
    expect(end?.button).toBe(true);
    expect(end?.pick).toBe(false);
    expect(end?.name).toBe(`${dateLabel(last)}, check-out only`);
    expect(cells.filter((cell) => cell.iso > last).every((cell) => !cell.button)).toBe(true);
  });

  it('marks booked nights, and says which free nights cannot start a stay', () => {
    const booked = firstBooked(almond);
    const gap = shortGap(almond);
    const start = firstStart(almond);
    const find = (iso: string): Cell | undefined => flat(monthCells(almond, monthOf(iso), blank(almond), TODAY)).find((cell) => cell.iso === iso);
    expect(find(booked)).toMatchObject({ booked: true, pick: false, role: null, name: `${dateLabel(booked)}, booked` });
    expect(find(gap)).toMatchObject({ booked: false, pick: false, name: `${dateLabel(gap)}, free, but too short a gap for a 2 night stay` });
    expect(find(start)).toMatchObject({ booked: false, pick: true, name: `${dateLabel(start)}, free` });
  });

  it('with check-in picked, shows where the stay can end, the turnover day included', () => {
    const start = beforeBooking(almond);
    const stay = press(blank(almond), start);
    const cells = [...flat(monthCells(almond, monthOf(start), stay, TODAY)), ...flat(monthCells(almond, addMonths(monthOf(start), 1), stay, TODAY))];
    const find = (iso: string): Cell | undefined => cells.find((cell) => cell.iso === iso);
    expect(find(start)).toMatchObject({ role: 'in', pick: true, name: `${dateLabel(start)}, check-in` });
    expect(find(addDays(start, 1))).toMatchObject({ role: null, pick: false, name: `${dateLabel(addDays(start, 1))}, too soon to check out, the shortest stay is 2 nights` });
    const turnover = addDays(start, 2);
    expect(find(turnover)).toMatchObject({ booked: true, pick: true, role: null, name: `${dateLabel(turnover)}, check out here for 2 nights` });
    expect(find(addDays(start, 3))?.pick).toBe(false);
  });

  it('with both dates picked, marks check-in, the nights between and check-out', () => {
    const start = firstStart(almond);
    const outs = checkOuts(almond, start, TODAY);
    const end = outs[outs.length - 1] ?? '';
    const stay = press(blank(almond), start, end);
    const cells = [...flat(monthCells(almond, monthOf(start), stay, TODAY)), ...flat(monthCells(almond, addMonths(monthOf(start), 1), stay, TODAY))];
    const find = (iso: string): Cell | undefined => cells.find((cell) => cell.iso === iso);
    expect(find(start)).toMatchObject({ role: 'in', name: `${dateLabel(start)}, check-in` });
    expect(find(end)).toMatchObject({ role: 'out', name: `${dateLabel(end)}, check-out` });
    expect(find(addDays(start, 1))).toMatchObject({ role: 'between', name: `${dateLabel(addDays(start, 1))}, part of your stay` });
  });

  it('a day can be pressed exactly when pressing it changes the stay', () => {
    const start = firstStart(almond);
    const end = checkOuts(almond, start, TODAY)[0] ?? '';
    const stays = [blank(almond), press(blank(almond), start), press(blank(almond), start, end)];
    for (const stay of stays) {
      for (let month = '2026-12'; month <= '2027-12'; month = addMonths(month, 1)) {
        for (const cell of flat(monthCells(almond, month, stay, TODAY))) {
          const step = reduce(stay, { type: 'day', iso: cell.iso }, TODAY);
          expect(step.changed, `${cell.iso} ${cell.name}`).toBe(cell.pick);
          if (!cell.button) expect(cell.pick).toBe(false);
        }
      }
    }
  });

  it('moves the focus with the arrow keys, Home, End, Page Up and Page Down, and stays inside the calendar', () => {
    expect(moveDay('2027-01-12', 'ArrowRight', TODAY)).toBe('2027-01-13');
    expect(moveDay('2027-01-12', 'ArrowLeft', TODAY)).toBe('2027-01-11');
    expect(moveDay('2027-01-12', 'ArrowDown', TODAY)).toBe('2027-01-19');
    expect(moveDay('2027-01-12', 'ArrowUp', TODAY)).toBe('2027-01-05');
    expect(moveDay('2027-01-31', 'ArrowRight', TODAY)).toBe('2027-02-01');
    // 12 January 2027 is a Tuesday: the week runs from Sunday the 10th to Saturday the 16th.
    expect(moveDay('2027-01-12', 'Home', TODAY)).toBe('2027-01-10');
    expect(moveDay('2027-01-12', 'End', TODAY)).toBe('2027-01-16');
    expect(moveDay('2027-01-12', 'PageDown', TODAY)).toBe('2027-02-12');
    expect(moveDay('2027-01-31', 'PageDown', TODAY)).toBe('2027-02-28');
    expect(moveDay('2027-03-31', 'PageUp', TODAY)).toBe('2027-02-28');
    expect(moveDay(TODAY, 'ArrowLeft', TODAY)).toBe(TODAY);
    expect(moveDay(TODAY, 'ArrowUp', TODAY)).toBe(TODAY);
    expect(moveDay('2026-12-09', 'Home', TODAY)).toBe(TODAY);
    expect(moveDay('2026-12-20', 'PageUp', TODAY)).toBe(TODAY);
    const last = addDays(TODAY, BOOK_AHEAD_DAYS);
    expect(moveDay(last, 'ArrowRight', TODAY)).toBe(last);
    expect(moveDay(addDays(last, -3), 'ArrowDown', TODAY)).toBe(last);
    expect(moveDay('2027-01-12', 'Enter', TODAY)).toBeNull();
    expect(moveDay('2027-01-12', 'a', TODAY)).toBeNull();
    expect(moveDay('junk', 'ArrowRight', TODAY)).toBeNull();
  });

  it('gives one day in the month the Tab stop: the one asked for, or check-in, or the first that can be pressed', () => {
    const start = firstStart(almond, '2027-01-31');
    const month = monthOf(start);
    const empty = monthCells(almond, month, blank(almond), TODAY);
    const firstPick = flat(empty).find((cell) => cell.pick)?.iso;
    expect(tabStop(empty, null)).toBe(firstPick);
    expect(tabStop(empty, `${month}-20`)).toBe(`${month}-20`);
    expect(tabStop(empty, '2031-01-01')).toBe(firstPick);
    expect(tabStop(monthCells(almond, month, press(blank(almond), start), TODAY), null)).toBe(start);
    // December 2026: the first six days have passed, so they never take the Tab stop.
    expect(tabStop(monthCells(almond, '2026-12', blank(almond), TODAY), '2026-12-02')).not.toBe('2026-12-02');
  });
});

describe('the price rows', () => {
  it('lists the nights by season, the saving, cleaning, tax and the total', () => {
    const price = priceStay(almond, '2026-12-13', '2026-12-17');
    expect(breakdown(price)).toEqual([
      { kind: 'nights', label: '2 nights, low season, $165 a night', amount: '$330' },
      { kind: 'nights', label: '2 nights, high season, $215 a night', amount: '$430' },
      { kind: 'saving', label: DIRECT_LABEL, amount: `-${moneyLabel(price.discountCents)}` },
      { kind: 'fee', label: 'Cleaning fee, once per stay', amount: '$60' },
      { kind: 'tax', label: TAX_LABEL, amount: moneyLabel(price.taxCents) },
      { kind: 'total', label: 'Total', amount: moneyLabel(price.totalCents) },
    ]);
    expect(price.discountCents).toBe(7_600);
  });

  it('says one night as one night', () => {
    const price = priceStay(almond, '2026-12-14', '2026-12-16');
    expect(breakdown(price).slice(0, 2).map((row) => row.label)).toEqual(['1 night, low season, $165 a night', '1 night, high season, $215 a night']);
  });

  it('sums up the stay in one line', () => {
    const price = priceStay(almond, '2027-04-12', '2027-04-17');
    expect(stayLine(price, 1)).toBe(`5 nights in Almond Cottage, 1 guest. Total ${moneyLabel(price.totalCents)}, example price.`);
  });
});

describe('the phone bar', () => {
  it('shows the lowest rate until there is a price, then the total', () => {
    expect(barFor(almond, quote(blank(almond), TODAY))).toEqual({ main: 'From $165 a night', sub: 'Example price', action: 'Pick dates', priced: false });
    const start = firstStart(almond);
    const end = checkOuts(almond, start, TODAY)[0] ?? '';
    const stay = press(blank(almond), start, end);
    expect(barFor(almond, quote(stay, TODAY))).toEqual({
      main: `Total ${moneyLabel(priceStay(almond, start, end).totalCents)}`,
      sub: '2 nights. Example price',
      action: 'Book these dates',
      priced: true,
    });
  });
});

describe('the stay in the page address', () => {
  const start = firstStart(almond);
  const end = checkOuts(almond, start, TODAY)[0] ?? '';

  it('writes nothing until something is picked, and keeps campaign tags', () => {
    expect(planSearch(blank(almond), '', TODAY)).toBe('');
    expect(planSearch(blank(almond), '?utm_source=flyer&x=1', TODAY)).toBe('?utm_source=flyer');
    expect(planSearch(EMPTY, '?in=2020-01-01', TODAY)).toBe('');
  });

  it('writes the place, the dates and the guests once they are picked', () => {
    expect(planSearch(blank(almond, 3), '', TODAY)).toBe('?u=almond&g=3');
    expect(planSearch(press(blank(almond), start), '', TODAY)).toBe(`?u=almond&in=${start}&g=2`);
    expect(planSearch(press(blank(almond), start, end), '?gclid=abc&junk=1&ref=x&fbclid=f', TODAY)).toBe(`?u=almond&in=${start}&out=${end}&g=2&gclid=abc&ref=x&fbclid=f`);
    expect(planSearch({ unit: null, checkIn: start, checkOut: end, guests: 4 }, '', TODAY)).toBe(`?in=${start}&out=${end}&g=4`);
  });

  it('keeps a campaign tag up to the longest one it takes, and leaves a longer one out whole', () => {
    const fits = `utm_source=${'a'.repeat(MAX_TAG_LENGTH - 'utm_source='.length)}`;
    const long = `${fits}a`;
    expect(fits).toHaveLength(MAX_TAG_LENGTH);
    expect(planSearch(blank(almond, 3), `?${fits}`, TODAY)).toBe(`?u=almond&g=3&${fits}`);
    // Left out, never cut short: half a tag is a different tag. The ones beside it are kept.
    expect(planSearch(blank(almond, 3), `?${long}&utm_medium=email`, TODAY)).toBe('?u=almond&g=3&utm_medium=email');
    expect(planSearch(blank(almond, 3), `?gclid=1&${long}&fbclid=${'f'.repeat(MAX_TAG_LENGTH)}&ref=x`, TODAY)).toBe('?u=almond&g=3&gclid=1&ref=x');
    expect(planSearch(blank(almond), `?${long}`, TODAY)).toBe('');
    // Long enough for the click ids the ad platforms add.
    expect(MAX_TAG_LENGTH).toBeGreaterThanOrEqual(200);
  });

  it('never writes dates that do not pass', () => {
    expect(planSearch({ unit: null, checkIn: end, checkOut: start, guests: 2 }, '', TODAY)).toBe('');
    expect(planSearch({ unit: null, checkIn: '2026-12-01', checkOut: '2026-12-05', guests: 3 }, '', TODAY)).toBe('?g=3');
  });

  it('reads back exactly what it wrote', () => {
    const random = randomFrom(7);
    for (const home of UNITS) {
      let stay = blank(home);
      for (let turn = 0; turn < 200; turn += 1) {
        const action: Action = random() < 0.85 ? { type: 'day', iso: addDays(TODAY, Math.floor(random() * 380)) } : { type: 'guests', guests: 1 + Math.floor(random() * 5) };
        stay = reduce(stay, action, TODAY).stay;
        expect(restore(planSearch(stay, '', TODAY), home.id, TODAY)).toEqual({ stay, issues: [] });
      }
    }
  });

  it('a link with no place in it opens on the page it is on', () => {
    expect(restore(`?in=${start}&out=${end}&g=3`, 'almond', TODAY)).toEqual({ stay: { unit: 'almond', checkIn: start, checkOut: end, guests: 3 }, issues: [] });
    expect(restore('', 'almond', TODAY)).toEqual({ stay: blank(almond), issues: [] });
  });

  it('a link whose dates have passed keeps the place and the guests, and says the dates have passed', () => {
    const restored = restore('?u=almond&in=2026-11-02&out=2026-11-06&g=3', 'almond', TODAY);
    expect(restored.stay).toEqual(blank(almond, 3));
    expect(restored.issues).toEqual([{ problem: 'past', message: `${dateLabel('2026-11-02')} has already passed. Pick new dates.` }]);
  });

  it('a link whose dates are no longer free keeps the place and the guests, and names the booked night', () => {
    const from = beforeBooking(almond);
    const restored = restore(`?u=almond&in=${from}&out=${addDays(from, 4)}&g=2`, 'almond', TODAY);
    expect(restored.stay).toEqual(blank(almond));
    expect(restored.issues.map((issue) => issue.problem)).toEqual(['booked']);
    expect(restored.issues[0]?.message).toContain(dateLabel(addDays(from, 2)));
  });

  it('a link made for another place says so, and the dates are checked against this page', () => {
    const garden = place('garden-1');
    const restored = restore(`?u=garden-1&in=${start}&out=${end}&g=2`, 'almond', TODAY);
    expect(restored.stay).toEqual({ unit: 'almond', checkIn: start, checkOut: end, guests: 2 });
    expect(restored.issues).toEqual([{ problem: 'unit', message: `That link was made for ${garden.name}. This page is Almond Cottage, so the dates were checked again here.` }]);
    const unknown = restore('?u=%3Cscript%3E&g=2', 'almond', TODAY);
    expect(unknown.stay).toEqual(blank(almond));
    expect(unknown.issues).toEqual([{ problem: 'unit', message: 'That link was made for a place to stay we do not have. This page is Almond Cottage.' }]);
  });

  it('too many guests for this place are set to what it sleeps, and that is said', () => {
    const restored = restore('?u=almond&g=5', 'almond', TODAY);
    expect(restored.stay.guests).toBe(3);
    expect(restored.issues.map((issue) => issue.problem)).toEqual(['guests']);
  });

  it('junk in the address never throws, never comes back in a message and always reads as a stay that passes', () => {
    const random = randomFrom(99);
    const bits = ['<script>', '%', '%zz', '2027-02-30', '9999-99-99', '-1', '1e3', '—', 'almond', 'u', 'in', 'out', 'g', '=', '&', '?', start, end, '3', 'garden-1', ' '];
    for (let turn = 0; turn < 2_000; turn += 1) {
      let search = '?';
      for (let part = 0; part < 6; part += 1) search += bits[Math.floor(random() * bits.length)] ?? '';
      const restored = restore(search, 'almond', TODAY);
      expect(restored.stay.unit).toBe('almond');
      expect(stayIssue(restored.stay, TODAY)).toBeNull();
      const said = restored.issues.map((issue) => issue.message).join(' ');
      expect(said).not.toContain('<');
      expect(said).not.toContain('%');
      expect(said).not.toContain('—');
    }
  });

  it('a page for a place that is not on the list reads as an empty stay with a reason', () => {
    const restored = restore('?in=2027-01-12', 'nope', TODAY);
    expect(restored.stay.unit).toBeNull();
    expect(restored.issues.length).toBeGreaterThan(0);
  });
});

describe('which places are free for these dates', () => {
  const start = firstStart(almond);
  const end = addDays(start, 3);

  it('links to the same page address the site uses for each place', () => {
    for (const home of UNITS) expect(unitPath(home.id)).toBe(sitePath(home.id));
  });

  it('with no dates yet, lists every place with its lowest rate and a plain link', () => {
    const found = findStays(EMPTY, TODAY);
    expect(found.ready).toBe(false);
    expect(found.issue).toBeNull();
    expect(found.rows.map((row) => [row.unit.id, row.state, row.text, row.href])).toEqual(
      UNITS.map((home) => [home.id, 'open', `From ${moneyLabel(Math.min(home.rate.low, home.rate.high))}`, unitPath(home.id)]),
    );
    expect(finderLine(found, EMPTY)).toBe('Pick a check-in and a check-out date to see which places are free.');
    expect(finderLine(findStays({ ...EMPTY, checkIn: start }, TODAY), { ...EMPTY, checkIn: start })).toBe('Now pick a check-out date.');
  });

  it('with dates, says for each place whether it is free and what the whole stay costs, and links to it with the dates filled in', () => {
    const stay: Stay = { unit: null, checkIn: start, checkOut: end, guests: 2 };
    const found = findStays(stay, TODAY);
    expect(found.ready).toBe(true);
    for (const row of found.rows) {
      const result = quote({ ...stay, unit: row.unit.id }, TODAY);
      if (result.ok) {
        expect(row.state).toBe('free');
        expect(row.text).toBe(`Free, ${moneyLabel(result.quote.totalCents)} in all`);
        expect(row.href).toBe(`${unitPath(row.unit.id)}?u=${row.unit.id}&in=${start}&out=${end}&g=2`);
      } else {
        expect(row.state).toBe('booked');
        expect(row.text).toBe('Booked on those dates');
        expect(row.href).toBe(unitPath(row.unit.id));
      }
    }
    const free = found.rows.filter((row) => row.state === 'free').length;
    expect(free).toBeGreaterThan(0);
    expect(finderLine(found, stay)).toBe(`${free} of 6 places ${free === 1 ? 'is' : 'are'} free for 3 nights from ${dateLabel(start)}, for 2 guests.`);
  });

  it('a place that is too small says how many it sleeps, and keeps a plain link', () => {
    const stay: Stay = { unit: null, checkIn: start, checkOut: end, guests: 4 };
    const found = findStays(stay, TODAY);
    for (const row of found.rows) {
      // The link carries the guests that were asked for, so the place's page brings them down and says so.
      if (row.unit.sleeps < 4) expect(row).toMatchObject({ state: 'small', text: `Sleeps ${row.unit.sleeps}`, href: `${unitPath(row.unit.id)}?u=${row.unit.id}&g=4` });
      else expect(['free', 'booked']).toContain(row.state);
    }
    expect(found.rows.filter((row) => row.state === 'small')).toHaveLength(5);
  });

  it('every link carries the guests that were asked for, so the place page can say when it brings them down', () => {
    // Before the dates are in, and for a place that is too small: never quietly back to two.
    for (const stay of [{ ...EMPTY, guests: 4 }, { unit: null, checkIn: start, checkOut: null, guests: 4 }, { unit: null, checkIn: start, checkOut: end, guests: 4 }]) {
      for (const row of findStays(stay, TODAY).rows) {
        if (row.state !== 'free') expect(row.href, `${row.unit.id} ${row.state}`).toBe(`${unitPath(row.unit.id)}?u=${row.unit.id}&g=4`);
        const opened = restore(row.href.slice(row.href.indexOf('?')), row.unit.id, TODAY);
        if (row.unit.sleeps >= 4) {
          expect(opened.stay.guests).toBe(4);
          expect(opened.issues).toEqual([]);
        } else {
          expect(opened.stay.guests).toBe(row.unit.sleeps);
          expect(opened.issues).toEqual([{ problem: 'guests', message: `${row.unit.name} sleeps up to ${row.unit.sleeps}, so the guests are set to ${row.unit.sleeps}.` }]);
        }
      }
    }
  });

  it('a booked place carries the guests along when they are not the usual two', () => {
    const stay: Stay = { unit: null, checkIn: start, checkOut: end, guests: 1 };
    for (const row of findStays(stay, TODAY).rows) {
      if (row.state === 'booked') expect(row.href).toBe(`${unitPath(row.unit.id)}?u=${row.unit.id}&g=1`);
    }
  });

  it('dates that do not pass give the reason and no answer', () => {
    const wrong: Stay = { unit: null, checkIn: end, checkOut: start, guests: 2 };
    const found = findStays(wrong, TODAY);
    expect(found.ready).toBe(false);
    expect(found.issue?.problem).toBe('order');
    expect(found.rows.every((row) => row.state === 'open')).toBe(true);
    expect(finderLine(found, wrong)).toBe('Check-out has to be after check-in.');
    const short = findStays({ unit: null, checkIn: start, checkOut: addDays(start, 1), guests: 2 }, TODAY);
    expect(short.issue?.problem).toBe('min-nights');
    expect(findStays({ unit: null, checkIn: null, checkOut: end, guests: 2 }, TODAY).ready).toBe(false);
  });

  it('when nothing is free, says so', () => {
    const none = { ready: true, issue: null, rows: findStays(EMPTY, TODAY).rows.map((row) => ({ ...row, state: 'booked' as const })) };
    const stay: Stay = { unit: null, checkIn: start, checkOut: end, guests: 2 };
    expect(finderLine(none, stay)).toBe(`No place is free for 3 nights from ${dateLabel(start)}, for 2 guests. Try other dates.`);
  });
});

describe('when the day changes while the page is open', () => {
  const start = firstStart(almond);
  const end = checkOuts(almond, start, TODAY)[0] ?? '';
  const picked: Stay = { unit: 'almond', checkIn: start, checkOut: end, guests: 3 };

  it('keeps a stay that still passes and has nothing to say', () => {
    expect(carryOver(picked, addDays(TODAY, 1))).toEqual({ stay: picked, issues: [] });
    expect(carryOver(blank(almond, 3), addDays(TODAY, 1))).toEqual({ stay: blank(almond, 3), issues: [] });
    expect(carryOver({ ...EMPTY, checkIn: start, checkOut: end }, addDays(TODAY, 1))).toEqual({ stay: { ...EMPTY, checkIn: start, checkOut: end }, issues: [] });
  });

  it('lets go of dates that have passed, keeps the place and the guests, and says why', () => {
    const later = addDays(start, 1);
    const said = [{ problem: 'past', message: `${dateLabel(start)} has already passed. Pick new dates.` }];
    expect(carryOver(picked, later)).toEqual({ stay: blank(almond, 3), issues: said });
    expect(carryOver({ ...picked, checkOut: null }, later)).toEqual({ stay: blank(almond, 3), issues: said });
    expect(carryOver({ ...EMPTY, checkIn: start, checkOut: end }, later)).toEqual({ stay: EMPTY, issues: said });
    expect(stayIssue(carryOver(picked, later).stay, later)).toBeNull();
  });
});

describe('what is not a date or a month is turned down, never filled in', () => {
  it('a month that is not one has no name and no cells', () => {
    for (const bad of ['2027-13', '2027-1', 'soon', '']) {
      expect(() => monthLabel(bad), bad).toThrow('Not a month');
      expect(() => monthCells(almond, bad, blank(almond), TODAY), bad).toThrow('Not a month');
    }
  });

  it('the line about the places is never written for dates that are not dates', () => {
    const rows = findStays(EMPTY, TODAY).rows;
    const wrong: Stay = { unit: null, checkIn: '2027-02-30', checkOut: '2027-03-02', guests: 2 };
    expect(() => finderLine({ ready: true, issue: null, rows }, wrong)).toThrow('Not a stay');
  });
});

describe('the details and the sample confirmation', () => {
  it('takes an email address that looks like one', () => {
    for (const good of ['ada@example.com', ' ada.l@mail.example.org ', 'a+b@c.io']) expect(emailOk(good)).toBe(true);
    for (const bad of ['', 'ada', 'ada@', '@example.com', 'ada@example', 'ada @example.com', 'ada@exa mple.com', 'a@b@c.com']) expect(emailOk(bad)).toBe(false);
  });

  it('cuts text that is too long to its limit, and never cuts a character in half', () => {
    expect(clip('Ada', 100)).toBe('Ada');
    expect(clip('', 100)).toBe('');
    expect(clip('a'.repeat(101), 100)).toBe('a'.repeat(100));
    expect(clip('a'.repeat(100), 100)).toBe('a'.repeat(100));
    // A palm tree is one character that takes two places in a string.
    expect(clip('🌴🌴🌴', 2)).toBe('🌴🌴');
    expect(clip(`ab${'🌴'.repeat(5)}`, 3)).toBe('ab🌴');
    expect(MAX_NAME_LENGTH).toBe(100);
    expect(MAX_EMAIL_LENGTH).toBe(254);
  });

  it('writes the confirmation from the stay and the name', () => {
    const price = priceStay(almond, '2027-04-12', '2027-04-17');
    expect(confirmation(price, 2, '  Ada  ')).toBe(
      `Thanks, Ada. Almond Cottage, ${dateLabel('2027-04-12')} to ${dateLabel('2027-04-17')}, 5 nights, 2 guests. Total ${moneyLabel(price.totalCents)}, example price.`,
    );
  });
});

describe('the words', () => {
  it('has no dashes or banned words in anything the planner says', () => {
    const start = beforeBooking(almond);
    const end = addDays(start, 2);
    const whole = press(blank(almond), start, end);
    const said = [
      reduce(blank(almond), { type: 'day', iso: start }, TODAY).say,
      reduce(press(blank(almond), start), { type: 'day', iso: end }, TODAY).say,
      reduce(press(blank(almond), start), { type: 'day', iso: addDays(start, 3) }, TODAY).say,
      reduce(press(blank(almond), start), { type: 'day', iso: addDays(start, 1) }, TODAY).say,
      reduce(press(blank(almond), start), { type: 'day', iso: start }, TODAY).say,
      reduce(whole, { type: 'day', iso: firstBooked(almond) }, TODAY).say,
      reduce(whole, { type: 'clear' }, TODAY).say,
      reduce(blank(almond), { type: 'day', iso: shortGap(almond) }, TODAY).say,
      reduce(blank(almond), { type: 'guests', guests: 9 }, TODAY).say,
      flat(monthCells(almond, '2026-12', blank(almond), TODAY)).map((cell) => cell.name),
      flat(monthCells(almond, monthOf(start), press(blank(almond), start), TODAY)).map((cell) => cell.name),
      flat(monthCells(almond, monthOf(start), whole, TODAY)).map((cell) => cell.name),
      breakdown(priceStay(almond, start, end)),
      restore('?u=garden-1&in=x&g=9', 'almond', TODAY),
      restore('?u=zzz', 'almond', TODAY),
      findStays({ unit: null, checkIn: start, checkOut: end, guests: 4 }, TODAY).rows.map((row) => row.text),
      finderLine(findStays({ unit: null, checkIn: start, checkOut: end, guests: 2 }, TODAY), { unit: null, checkIn: start, checkOut: end, guests: 2 }),
      confirmation(priceStay(almond, start, end), 2, 'Ada'),
      barFor(almond, quote(whole, TODAY)),
    ];
    const text = JSON.stringify(said).toLowerCase();
    expect(text).not.toMatch(/[–—]/);
    for (const word of ['leverage', 'synergy', 'seamless', 'elevate', 'unlock', 'empower', 'robust', 'delve']) {
      expect(text).not.toContain(word);
    }
  });
});
