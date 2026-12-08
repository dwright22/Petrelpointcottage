import { describe, expect, it } from 'vitest';
import {
  BOOK_AHEAD_DAYS,
  CLEANING_NOTE,
  DEFAULT_GUESTS,
  DIRECT_LABEL,
  DIRECT_PERCENT,
  EMPTY,
  MAX_GUESTS,
  MAX_NIGHTS,
  MIN_NIGHTS,
  PRICE_LABEL,
  SEASONS,
  TAX_LABEL,
  TAX_PERCENT,
  UNITS,
  type Stay,
  type Unit,
  addDays,
  checkOuts,
  dateLabel,
  datesIssue,
  dayFor,
  isBooked,
  moneyLabel,
  nightsBetween,
  parseIso,
  parseStay,
  priceStay,
  quote,
  rateFor,
  seasonFor,
  stayIssue,
  stayQuery,
  staySearch,
  unit,
} from './booking';

// A Monday, eight days before high season starts.
const TODAY = '2026-12-07';

const place = (id: string): Unit => {
  const found = unit(id);
  if (!found) throw new Error(id);
  return found;
};
const almond = place('almond');

/** The first date after today where two nights are free and the third is booked. */
const beforeBooking = (home: Unit, today = TODAY): string => {
  for (let offset = 1; offset < 300; offset += 1) {
    const iso = addDays(today, offset);
    if (!isBooked(home, iso) && !isBooked(home, addDays(iso, 1)) && isBooked(home, addDays(iso, 2))) return iso;
  }
  throw new Error(`No booking to run into for ${home.id}`);
};

/** The first date after today that follows a booked night and has two free nights. */
const afterBooking = (home: Unit, today = TODAY): string => {
  for (let offset = 1; offset < 300; offset += 1) {
    const iso = addDays(today, offset);
    if (isBooked(home, addDays(iso, -1)) && !isBooked(home, iso) && !isBooked(home, addDays(iso, 1))) return iso;
  }
  throw new Error(`No booking to follow for ${home.id}`);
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

describe('the places to stay', () => {
  it('lists the six units with who they sleep and the example nightly rates from the plan', () => {
    expect(UNITS.map((home) => [home.id, home.name, home.sleeps, home.rate.low, home.rate.high])).toEqual([
      ['garden-1', 'Garden Room 1', 2, 9_500, 12_500],
      ['garden-2', 'Garden Room 2', 2, 9_500, 12_500],
      ['studio-1', 'Sea View Studio 1', 2, 13_500, 17_500],
      ['studio-2', 'Sea View Studio 2', 2, 13_500, 17_500],
      ['almond', 'Almond Cottage', 3, 16_500, 21_500],
      ['petrel-house', 'Petrel House', 5, 26_000, 34_000],
    ]);
    expect(new Set(UNITS.map((home) => home.id)).size).toBe(UNITS.length);
    for (const home of UNITS) expect(home.id).toMatch(/^[a-z0-9-]+$/);
    expect(MAX_GUESTS).toBe(5);
  });

  it('charges one cleaning fee per stay, bigger for a bigger place, in whole cents', () => {
    expect(UNITS.map((home) => home.cleaning)).toEqual([3_500, 3_500, 4_500, 4_500, 6_000, 9_500]);
    for (const home of UNITS) {
      for (const cents of [home.rate.low, home.rate.high, home.cleaning]) expect(Number.isInteger(cents) && cents > 0).toBe(true);
      expect(home.rate.high).toBeGreaterThan(home.rate.low);
    }
    expect(CLEANING_NOTE).toContain('once per stay');
  });

  it('finds a unit by id and nothing else', () => {
    expect(unit('almond')?.name).toBe('Almond Cottage');
    for (const bad of ['', 'Almond', 'almond ', 'penthouse', '__proto__', 'constructor', '<script>']) expect(unit(bad), bad).toBeUndefined();
  });

  it('labels prices as example prices and the tax as a sample', () => {
    expect(PRICE_LABEL).toBe('Example price');
    expect(TAX_LABEL).toBe('Sample tax (10%)');
    expect(DIRECT_LABEL).toBe('Book direct: 10% off');
    expect(TAX_PERCENT).toBe(10);
    expect(DIRECT_PERCENT).toBe(10);
    expect(MIN_NIGHTS).toBe(2);
  });
});

describe('dates', () => {
  it('reads only real ISO dates, and never rolls a wrong one over', () => {
    expect(parseIso('2027-01-12')).not.toBeNull();
    expect(parseIso('2028-02-29')).not.toBeNull(); // a leap year
    const bad = ['', '2027-02-30', '2027-02-29', '2026-02-31', '2027-04-31', '2027-13-01', '2027-00-10', '2027-01-00', '12/01/2027', '2027-1-2', '2027-01-12T10:00', ' 2027-01-12', '2027-01-12 ', '<b>', '0050-01-01', '٢٠٢٧-٠١-١٢'];
    for (const value of bad) expect(parseIso(value), value).toBeNull();
  });

  it('adds days, counts nights and names a day in full', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2028-02-28', 2)).toBe('2028-03-01');
    expect(addDays('2027-03-01', -1)).toBe('2027-02-28');
    expect(nightsBetween('2027-01-12', '2027-01-16')).toBe(4);
    expect(nightsBetween('2026-12-30', '2027-01-02')).toBe(3);
    expect(nightsBetween('2027-01-16', '2027-01-12')).toBe(-4);
    expect(nightsBetween('2027-02-27', '2027-02-30')).toBeNull();
    expect(dateLabel('2027-01-12')).toBe('Tuesday 12 January 2027');
    expect(dateLabel(TODAY)).toBe('Monday 7 December 2026');
    expect(() => addDays('2027-02-30', 1)).toThrow();
    expect(() => dateLabel('soon')).toThrow();
  });
});

describe('seasons', () => {
  it('runs high season from 15 December to 14 April, by the night', () => {
    expect(seasonFor('2026-12-14')).toBe('low');
    expect(seasonFor('2026-12-15')).toBe('high');
    expect(seasonFor('2026-12-31')).toBe('high');
    expect(seasonFor('2027-01-01')).toBe('high');
    expect(seasonFor('2027-02-28')).toBe('high');
    expect(seasonFor('2027-04-14')).toBe('high');
    expect(seasonFor('2027-04-15')).toBe('low');
    expect(seasonFor('2027-07-04')).toBe('low');
    expect(seasonFor('2027-12-14')).toBe('low');
    expect(seasonFor('2027-12-15')).toBe('high');
  });

  it('says the same thing in the table the rates page shows', () => {
    expect(SEASONS.map((row) => [row.id, row.name, row.dates])).toEqual([
      ['low', 'Low season', '15 April to 14 December'],
      ['high', 'High season', '15 December to 14 April'],
    ]);
  });

  it('gives each night the rate of its own season', () => {
    expect(rateFor(almond, '2026-12-14')).toBe(16_500);
    expect(rateFor(almond, '2026-12-15')).toBe(21_500);
    expect(rateFor(place('petrel-house'), '2027-04-14')).toBe(34_000);
    expect(rateFor(place('petrel-house'), '2027-04-15')).toBe(26_000);
  });
});

describe('the price of a stay', () => {
  it('prices each night by its season across the start of high season', () => {
    const price = priceStay(almond, '2026-12-13', '2026-12-17');
    expect(price.nights).toBe(4);
    expect(price.lines).toEqual([
      { date: '2026-12-13', season: 'low', cents: 16_500 },
      { date: '2026-12-14', season: 'low', cents: 16_500 },
      { date: '2026-12-15', season: 'high', cents: 21_500 },
      { date: '2026-12-16', season: 'high', cents: 21_500 },
    ]);
    expect(price.seasons).toEqual([
      { season: 'low', nights: 2, rateCents: 16_500, cents: 33_000 },
      { season: 'high', nights: 2, rateCents: 21_500, cents: 43_000 },
    ]);
    expect(price.nightsCents).toBe(76_000);
    expect(price.discountCents).toBe(7_600);
    expect(price.cleaningCents).toBe(6_000);
    // Tax is on the nights after the saving, plus cleaning: 68,400 + 6,000.
    expect(price.taxCents).toBe(7_440);
    expect(price.totalCents).toBe(81_840);
  });

  it('prices each night by its season across the end of high season', () => {
    const price = priceStay(place('garden-1'), '2027-04-13', '2027-04-16');
    expect(price.lines.map((line) => line.season)).toEqual(['high', 'high', 'low']);
    expect(price.seasons).toEqual([
      { season: 'high', nights: 2, rateCents: 12_500, cents: 25_000 },
      { season: 'low', nights: 1, rateCents: 9_500, cents: 9_500 },
    ]);
    expect(price.nightsCents).toBe(34_500);
    expect(price.discountCents).toBe(3_450);
    expect(price.cleaningCents).toBe(3_500);
    expect(price.taxCents).toBe(3_455);
    expect(price.totalCents).toBe(38_005);
  });

  it('has one season line when the whole stay is in one season, and charges cleaning once', () => {
    const short = priceStay(place('studio-2'), '2027-06-01', '2027-06-03');
    const long = priceStay(place('studio-2'), '2027-06-01', '2027-06-11');
    expect(short.seasons).toEqual([{ season: 'low', nights: 2, rateCents: 13_500, cents: 27_000 }]);
    expect(long.seasons).toEqual([{ season: 'low', nights: 10, rateCents: 13_500, cents: 135_000 }]);
    expect(short.cleaningCents).toBe(4_500);
    expect(long.cleaningCents).toBe(4_500);
  });

  it('always adds up, in whole cents, for every unit and length of stay', () => {
    for (const home of UNITS) {
      for (const start of ['2026-12-10', '2027-04-10', '2027-08-01']) {
        for (let nights = 1; nights <= MAX_NIGHTS; nights += 1) {
          const price = priceStay(home, start, addDays(start, nights));
          const parts = [price.nightsCents, price.discountCents, price.cleaningCents, price.taxCents, price.totalCents];
          for (const cents of parts) expect(Number.isInteger(cents) && cents >= 0).toBe(true);
          expect(price.lines).toHaveLength(nights);
          expect(price.lines.reduce((sum, line) => sum + line.cents, 0)).toBe(price.nightsCents);
          expect(price.seasons.reduce((sum, line) => sum + line.cents, 0)).toBe(price.nightsCents);
          expect(price.seasons.reduce((sum, line) => sum + line.nights, 0)).toBe(nights);
          expect(price.discountCents).toBe(Math.round(price.nightsCents / 10));
          expect(price.taxCents).toBe(Math.round((price.nightsCents - price.discountCents + price.cleaningCents) / 10));
          expect(price.totalCents).toBe(price.nightsCents - price.discountCents + price.cleaningCents + price.taxCents);
        }
      }
    }
  });

  it('will not price dates that are not dates, a stay with no nights or a stay with no end in sight', () => {
    expect(() => priceStay(almond, '2027-02-27', '2027-02-30')).toThrow();
    expect(() => priceStay(almond, '2027-01-12', '2027-01-12')).toThrow();
    expect(() => priceStay(almond, '2027-01-16', '2027-01-12')).toThrow();
    expect(() => priceStay(almond, '2027-01-12', '9999-01-12')).toThrow();
  });

  it('writes money in dollars, with cents only when there are some', () => {
    expect(moneyLabel(9_500)).toBe('$95');
    expect(moneyLabel(81_840)).toBe('$818.40');
    expect(moneyLabel(38_005)).toBe('$380.05');
    expect(moneyLabel(123_456_700)).toBe('$1,234,567');
    expect(moneyLabel(100_000)).toBe('$1,000');
    expect(moneyLabel(0)).toBe('$0');
  });

  it('will not write an amount that is not a number', () => {
    for (const bad of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) expect(() => moneyLabel(bad), String(bad)).toThrow('Not an amount');
  });
});

describe('the sample calendar', () => {
  it('is the same every time it is asked for', () => {
    for (const home of UNITS) {
      const once = Array.from({ length: 120 }, (_, offset) => isBooked(home, addDays(TODAY, offset)));
      const twice = Array.from({ length: 120 }, (_, offset) => isBooked(home, addDays(TODAY, offset)));
      expect(once).toEqual(twice);
    }
    // Pinned, so a change to the hash or the blocks cannot slip by unnoticed.
    const picture = (home: Unit) => Array.from({ length: 45 }, (_, offset) => (isBooked(home, addDays(TODAY, offset)) ? 'x' : '.')).join('');
    expect(UNITS.map(picture)).toEqual([
      '..........xxx.......xx............xxx........',
      '.....xx....................xxx......xxx......',
      '..xxx.......xx.......xxxxx.xxx..........xxxx.',
      'xxxxx...xx.......xxxxx.........xx..xxxxx..xxx',
      'xxx.......xxxxx.......xx....xxxxx...xxxxx.xxx',
      '..............xx.....xxx..........xxx........',
    ]);
  });

  it('gives every unit its own calendar, part booked and part free', () => {
    const year = (home: Unit) => Array.from({ length: 365 }, (_, offset) => (isBooked(home, addDays(TODAY, offset)) ? 'x' : '.')).join('');
    const calendars = UNITS.map(year);
    expect(new Set(calendars).size).toBe(UNITS.length);
    for (const calendar of calendars) {
      const booked = calendar.split('x').length - 1;
      expect(booked / 365).toBeGreaterThan(0.15);
      expect(booked / 365).toBeLessThan(0.55);
      // Bookings come as stays, not as loose single nights.
      expect(calendar).not.toMatch(/\.x\./);
    }
  });

  it('has room for a short stay in every unit in the next two months', () => {
    for (const home of UNITS) {
      const open = Array.from({ length: 60 }, (_, offset) => addDays(TODAY, offset)).filter((iso) => dayFor(home, iso, TODAY).checkIn);
      expect(open.length, home.id).toBeGreaterThan(5);
    }
  });

  it('marks each night as past, booked, free or not open yet, and whether a stay can start there', () => {
    expect(dayFor(almond, '2026-12-06', TODAY)).toEqual({ iso: '2026-12-06', label: 'Sunday 6 December 2026', status: 'past', checkIn: false });
    expect(dayFor(almond, addDays(TODAY, BOOK_AHEAD_DAYS), TODAY).status).toBe('closed');
    expect(dayFor(almond, addDays(TODAY, BOOK_AHEAD_DAYS + 40), TODAY)).toMatchObject({ status: 'closed', checkIn: false });
    for (const home of UNITS) {
      for (let offset = 0; offset < BOOK_AHEAD_DAYS; offset += 1) {
        const iso = addDays(TODAY, offset);
        const day = dayFor(home, iso, TODAY);
        expect(day.status).toBe(isBooked(home, iso) ? 'booked' : 'free');
        expect(day.checkIn).toBe(checkOuts(home, iso, TODAY).length > 0);
        if (day.status === 'booked') expect(day.checkIn).toBe(false);
      }
    }
    expect(() => dayFor(almond, 'soon', TODAY)).toThrow();
  });
});

describe('checking a stay', () => {
  const stay = (over: Partial<Stay>): Stay => ({ ...EMPTY, ...over });

  it('has nothing to say about a stay that is still being picked', () => {
    expect(EMPTY).toEqual({ unit: null, checkIn: null, checkOut: null, guests: DEFAULT_GUESTS });
    expect(DEFAULT_GUESTS).toBe(2);
    expect(stayIssue(EMPTY, TODAY)).toBeNull();
    expect(stayIssue(stay({ unit: 'almond' }), TODAY)).toBeNull();
    expect(stayIssue(stay({ unit: 'almond', guests: 3 }), TODAY)).toBeNull();
    const start = beforeBooking(almond);
    expect(stayIssue(stay({ unit: 'almond', checkIn: start }), TODAY)).toBeNull();
    expect(stayIssue(stay({ checkIn: start, checkOut: addDays(start, 2) }), TODAY)).toBeNull();
  });

  it('a check-in with no check-out after it is turned down: one free night and then a booked one', () => {
    // The first free night after today whose next night is booked.
    let start = '';
    for (let offset = 1; offset < 300 && !start; offset += 1) {
      const iso = addDays(TODAY, offset);
      if (!isBooked(almond, iso) && isBooked(almond, addDays(iso, 1))) start = iso;
    }
    expect(checkOuts(almond, start, TODAY)).toEqual([]);
    const said = { problem: 'booked', message: `A stay cannot start on ${dateLabel(start)}. The shortest stay is 2 nights and the next night is booked.` };
    expect(stayIssue(stay({ unit: 'almond', checkIn: start }), TODAY)).toEqual(said);
    // A link with only that check-in in it is announced, not restored as a check-in nothing can follow.
    expect(parseStay(`?u=almond&in=${start}&g=3`, TODAY)).toEqual({ stay: { ...EMPTY, unit: 'almond', guests: 3 }, issues: [said] });
    // With no place picked there is no calendar to check it against.
    expect(stayIssue(stay({ checkIn: start }), TODAY)).toBeNull();
    // Every check-in that passes has somewhere to check out, for every place.
    for (const home of UNITS) {
      for (let offset = 0; offset < BOOK_AHEAD_DAYS; offset += 1) {
        const iso = addDays(TODAY, offset);
        if (stayIssue(stay({ unit: home.id, checkIn: iso }), TODAY) === null) expect(checkOuts(home, iso, TODAY).length, `${home.id} ${iso}`).toBeGreaterThan(0);
      }
    }
  });

  it('a range cannot cross a booked night', () => {
    const start = beforeBooking(almond);
    const booked = addDays(start, 2);
    expect(isBooked(almond, booked)).toBe(true);
    const crossing = stay({ unit: 'almond', checkIn: start, checkOut: addDays(start, 3) });
    expect(stayIssue(crossing, TODAY)).toEqual({
      problem: 'booked',
      message: `Almond Cottage is already booked on the night of ${dateLabel(booked)}. Pick dates that do not cross it.`,
    });
    expect(stayIssue(stay({ unit: 'almond', checkIn: addDays(start, 1), checkOut: addDays(start, 3) }), TODAY)?.problem).toBe('booked');
    // Starting on a booked night is the same problem, with or without a check-out date.
    expect(stayIssue(stay({ unit: 'almond', checkIn: booked, checkOut: addDays(booked, 2) }), TODAY)?.problem).toBe('booked');
    expect(stayIssue(stay({ unit: 'almond', checkIn: booked }), TODAY)?.problem).toBe('booked');
    expect(quote(crossing, TODAY)).toEqual({ ok: false, issue: stayIssue(crossing, TODAY) });
    // The same dates with no unit picked yet have nothing to cross.
    expect(stayIssue({ ...crossing, unit: null }, TODAY)).toBeNull();
  });

  it('checking out on the day the next guest arrives is allowed', () => {
    for (const home of UNITS) {
      const start = beforeBooking(home);
      const turnover = addDays(start, 2);
      expect(isBooked(home, turnover)).toBe(true);
      const leaving = stay({ unit: home.id, checkIn: start, checkOut: turnover });
      expect(stayIssue(leaving, TODAY), home.id).toBeNull();
      expect(quote(leaving, TODAY).ok).toBe(true);
      expect(checkOuts(home, start, TODAY)).toEqual([turnover]);
    }
  });

  it('checking in on the day the last guest leaves is allowed', () => {
    for (const home of UNITS) {
      const start = afterBooking(home);
      expect(isBooked(home, addDays(start, -1))).toBe(true);
      expect(stayIssue(stay({ unit: home.id, checkIn: start, checkOut: addDays(start, 2) }), TODAY), home.id).toBeNull();
      expect(dayFor(home, start, TODAY).checkIn).toBe(true);
    }
  });

  it('asks for at least two nights and at most four weeks', () => {
    const start = beforeBooking(almond);
    expect(stayIssue(stay({ unit: 'almond', checkIn: start, checkOut: addDays(start, 1) }), TODAY)).toEqual({
      problem: 'min-nights',
      message: 'The shortest stay is 2 nights.',
    });
    expect(datesIssue('2027-01-12', '2027-01-13', TODAY)?.problem).toBe('min-nights');
    expect(datesIssue('2027-01-12', '2027-01-14', TODAY)).toBeNull();
    expect(datesIssue('2027-01-12', addDays('2027-01-12', MAX_NIGHTS), TODAY)).toBeNull();
    expect(datesIssue('2027-01-12', addDays('2027-01-12', MAX_NIGHTS + 1), TODAY)).toEqual({
      problem: 'max-nights',
      message: 'The longest stay you can book here is 28 nights.',
    });
    expect(datesIssue('2027-01-12', '9999-12-31', TODAY)?.problem).toBe('max-nights');
  });

  it('wants check-out after check-in', () => {
    const order = { problem: 'order', message: 'Check-out has to be after check-in.' };
    expect(datesIssue('2027-01-12', '2027-01-12', TODAY)).toEqual(order);
    expect(datesIssue('2027-01-16', '2027-01-12', TODAY)).toEqual(order);
    expect(stayIssue(stay({ checkOut: '2027-01-16' }), TODAY)?.problem).toBe('dates');
  });

  it('rejects dates in the past', () => {
    expect(datesIssue('2026-12-01', '2026-12-05', TODAY)).toEqual({
      problem: 'past',
      message: 'Tuesday 1 December 2026 has already passed. Pick new dates.',
    });
    expect(datesIssue('2026-12-06', '2026-12-09', TODAY)?.problem).toBe('past');
    expect(datesIssue('2020-01-01', '2020-01-05', TODAY)?.problem).toBe('past');
    expect(stayIssue(stay({ unit: 'almond', checkIn: '2026-12-06' }), TODAY)?.problem).toBe('past');
    // Tonight is not in the past.
    expect(datesIssue(TODAY, '2026-12-09', TODAY)).toBeNull();
    expect(quote(stay({ unit: 'almond', checkIn: '2026-12-01', checkOut: '2026-12-05' }), TODAY)).toMatchObject({ ok: false, issue: { problem: 'past' } });
  });

  it('rejects dates more than a year ahead', () => {
    const last = addDays(TODAY, BOOK_AHEAD_DAYS);
    expect(last).toBe('2027-12-07');
    expect(datesIssue('2027-12-05', last, TODAY)).toBeNull();
    expect(datesIssue('2027-12-06', '2027-12-08', TODAY)).toEqual({
      problem: 'too-far',
      message: 'Bookings are open up to Tuesday 7 December 2027. Pick earlier dates.',
    });
    expect(stayIssue(stay({ checkIn: '2027-12-06' }), TODAY)?.problem).toBe('too-far');
    expect(stayIssue(stay({ checkIn: '2030-01-01' }), TODAY)?.problem).toBe('too-far');
  });

  it('rejects dates that do not exist, and never rolls them over into real ones', () => {
    const unread = { problem: 'dates', message: 'Those dates could not be read. Pick your dates again.' };
    expect(datesIssue('2027-02-27', '2027-02-30', TODAY)).toEqual(unread);
    expect(datesIssue('2027-02-30', '2027-03-04', TODAY)).toEqual(unread);
    expect(datesIssue('soon', 'later', TODAY)).toEqual(unread);
    expect(stayIssue(stay({ unit: 'almond', checkIn: '2027-02-30' }), TODAY)).toEqual(unread);
    const wrong = stay({ unit: 'almond', checkIn: '2027-02-27', checkOut: '2027-02-30' });
    expect(stayIssue(wrong, TODAY)).toEqual(unread);
    expect(quote(wrong, TODAY)).toEqual({ ok: false, issue: unread });
  });

  it('rejects more guests than the unit sleeps', () => {
    expect(stayIssue(stay({ unit: 'garden-1', guests: 2 }), TODAY)).toBeNull();
    expect(stayIssue(stay({ unit: 'garden-1', guests: 3 }), TODAY)).toEqual({ problem: 'guests', message: 'Garden Room 1 sleeps up to 2.' });
    expect(stayIssue(stay({ unit: 'almond', guests: 4 }), TODAY)).toEqual({ problem: 'guests', message: 'Almond Cottage sleeps up to 3.' });
    expect(stayIssue(stay({ unit: 'petrel-house', guests: 5 }), TODAY)).toBeNull();
    expect(stayIssue(stay({ unit: 'petrel-house', guests: 6 }), TODAY)?.problem).toBe('guests');
    expect(stayIssue(stay({ guests: 5 }), TODAY)).toBeNull();
    expect(stayIssue(stay({ guests: 6 }), TODAY)).toEqual({ problem: 'guests', message: 'Our biggest place sleeps 5.' });
    for (const guests of [0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, 1e21]) {
      expect(stayIssue(stay({ unit: 'almond', guests }), TODAY)?.problem, String(guests)).toBe('guests');
    }
    expect(stayIssue(stay({ unit: 'almond', guests: 0 }), TODAY)?.message).toBe('Pick at least 1 guest.');
    const start = beforeBooking(place('garden-1'));
    expect(quote(stay({ unit: 'garden-1', checkIn: start, checkOut: addDays(start, 2), guests: 3 }), TODAY)).toMatchObject({ ok: false, issue: { problem: 'guests' } });
  });

  it('rejects a unit that is not on the list', () => {
    expect(stayIssue(stay({ unit: 'penthouse' }), TODAY)).toEqual({ problem: 'unit', message: 'That place to stay is not on our list. Pick one to start.' });
    expect(stayIssue(stay({ unit: '<script>alert(1)</script>' }), TODAY)?.message).not.toContain('<');
  });

  it('quotes a stay that passes, and asks for what is missing when it is not all picked', () => {
    const start = beforeBooking(almond);
    const good = stay({ unit: 'almond', checkIn: start, checkOut: addDays(start, 2), guests: 3 });
    const result = quote(good, TODAY);
    if (!result.ok) throw new Error(result.issue.message);
    expect(result.quote).toEqual(priceStay(almond, start, addDays(start, 2)));
    expect(result.quote.unit).toBe(almond);
    const missing = { ok: false, issue: { problem: 'incomplete', message: 'Pick a place to stay, a check-in date and a check-out date to see the price.' } };
    expect(quote(EMPTY, TODAY)).toEqual(missing);
    expect(quote({ ...good, unit: null }, TODAY)).toEqual(missing);
    expect(quote({ ...good, checkOut: null }, TODAY)).toEqual(missing);
  });

  it('offers only check-out dates that make a stay that passes', () => {
    for (const home of UNITS) {
      for (let offset = 0; offset < 120; offset += 1) {
        const checkIn = addDays(TODAY, offset);
        const offered = checkOuts(home, checkIn, TODAY);
        expect(offered.length).toBeLessThanOrEqual(MAX_NIGHTS - MIN_NIGHTS + 1);
        for (let nights = 1; nights <= MAX_NIGHTS + 1; nights += 1) {
          const checkOut = addDays(checkIn, nights);
          const passes = stayIssue({ unit: home.id, checkIn, checkOut, guests: 1 }, TODAY) === null;
          expect(offered.includes(checkOut), `${home.id} ${checkIn} ${checkOut}`).toBe(passes);
        }
      }
    }
    expect(checkOuts(almond, '2026-12-01', TODAY)).toEqual([]);
    expect(checkOuts(almond, 'soon', TODAY)).toEqual([]);
    expect(checkOuts(almond, addDays(TODAY, BOOK_AHEAD_DAYS - 1), TODAY)).toEqual([]);
  });
});

describe('the stay in the page address', () => {
  const start = beforeBooking(almond);
  const end = addDays(start, 2);
  const full: Stay = { unit: 'almond', checkIn: start, checkOut: end, guests: 3 };

  it('writes a short query and reads the same stay back', () => {
    expect(stayQuery(EMPTY)).toBe('');
    expect(stayQuery(full)).toBe(`u=almond&in=${start}&out=${end}&g=3`);
    expect(stayQuery({ ...EMPTY, unit: 'almond' })).toBe('u=almond&g=2');
    expect(stayQuery({ ...EMPTY, guests: 4 })).toBe('g=4');
    expect(stayQuery({ ...EMPTY, checkIn: start })).toBe(`in=${start}&g=2`);
    expect(parseStay(`?${stayQuery(full)}`, TODAY)).toEqual({ stay: full, issues: [] });
    expect(parseStay(stayQuery(full), TODAY)).toEqual({ stay: full, issues: [] });
    expect(parseStay('', TODAY)).toEqual({ stay: EMPTY, issues: [] });
    expect(parseStay('?utm_source=flyer', TODAY)).toEqual({ stay: EMPTY, issues: [] });
    expect(parseStay(`?in=${start}&out=${end}`, TODAY)).toEqual({ stay: { ...EMPTY, checkIn: start, checkOut: end }, issues: [] });
    expect(parseStay(`?u=almond&in=${start}`, TODAY)).toEqual({ stay: { ...EMPTY, unit: 'almond', checkIn: start }, issues: [] });
  });

  it('never writes anything it would not read back', () => {
    const odd: Stay = { unit: '"><script>', checkIn: '2027-02-30', checkOut: 'javascript:alert(1)', guests: Number.NaN };
    expect(stayQuery(odd)).toBe('');
    expect(stayQuery({ ...full, checkIn: null })).toBe('u=almond&g=3');
    expect(stayQuery({ ...full, guests: 99 })).toBe(`u=almond&in=${start}&out=${end}`);
  });

  it('drops a unit that is not on the list and says so, without repeating it', () => {
    for (const bad of ['penthouse', 'ALMOND', '<script>alert(1)</script>', '../../etc/passwd', '__proto__', 'almond%00', 'x'.repeat(5_000)]) {
      const read = parseStay(`?u=${encodeURIComponent(bad)}&g=2`, TODAY);
      expect(read.stay, bad.slice(0, 20)).toEqual(EMPTY);
      expect(read.issues).toEqual([{ problem: 'unit', message: 'That link is for a place to stay we do not have. Pick one from the list.' }]);
    }
    // An empty value is the same as no value.
    expect(parseStay('?u=&in=&out=&g=', TODAY)).toEqual({ stay: EMPTY, issues: [] });
  });

  it('drops dates it cannot read and says so, and never rolls a wrong date over', () => {
    const unread = [{ problem: 'dates', message: 'The dates in that link could not be read. Pick your dates again.' }];
    const kept: Stay = { ...EMPTY, unit: 'almond' };
    const pairs: [string, string][] = [
      ['2027-02-27', '2027-02-30'],
      ['2027-02-30', '2027-03-04'],
      ['tomorrow', 'friday'],
      ['<img src=x onerror=alert(1)>', '2027-01-16'],
      ["2027-01-12' OR 1=1 --", '2027-01-16'],
      ['2027-01-12T00:00:00Z', '2027-01-16'],
      ['20270112', '20270116'],
      ['1e3', '-1'],
      ['', '2027-01-16'],
    ];
    for (const [from, to] of pairs) {
      const read = parseStay(`?u=almond&in=${encodeURIComponent(from)}&out=${encodeURIComponent(to)}&g=2`, TODAY);
      expect(read, `${from} ${to}`).toEqual({ stay: kept, issues: unread });
    }
    expect(JSON.stringify(parseStay('?u=almond&in=2027-02-27&out=2027-02-30', TODAY))).not.toContain('2027-03');
  });

  it('will not take a guest count it cannot use, and says what it did instead', () => {
    const unread = [{ problem: 'guests', message: 'The number of guests in that link could not be read, so it is set to 2.' }];
    for (const bad of ['0', '-3', '2.5', '1e9', '99999999999999999999', 'lots', '<b>2</b>', ' 2', '0x2', '٣', '2,3']) {
      expect(parseStay(`?u=almond&g=${encodeURIComponent(bad)}`, TODAY), bad).toEqual({ stay: { ...EMPTY, unit: 'almond' }, issues: unread });
    }
    // A readable number that is too many for every place says so, and is brought down to the biggest place.
    const tooMany = [{ problem: 'guests', message: 'Our biggest place sleeps 5, so the guests are set to 5.' }];
    expect(parseStay('?g=7', TODAY)).toEqual({ stay: { ...EMPTY, guests: 5 }, issues: tooMany });
    expect(parseStay('?g=6&u=nowhere', TODAY).issues.map((issue) => issue.message)).toEqual([
      'That link is for a place to stay we do not have. Pick one from the list.',
      'Our biggest place sleeps 5, so the guests are set to 5.',
    ]);
    // A readable number that is too many for the unit is brought down to what the unit sleeps.
    expect(parseStay('?u=almond&g=4', TODAY)).toEqual({
      stay: { ...EMPTY, unit: 'almond', guests: 3 },
      issues: [{ problem: 'guests', message: 'Almond Cottage sleeps up to 3, so the guests are set to 3.' }],
    });
    expect(parseStay('?u=garden-2&g=400', TODAY).stay.guests).toBe(2);
    expect(parseStay('?u=petrel-house&g=5', TODAY)).toEqual({ stay: { ...EMPTY, unit: 'petrel-house', guests: 5 }, issues: [] });
    expect(parseStay('?g=5', TODAY)).toEqual({ stay: { ...EMPTY, guests: 5 }, issues: [] });
  });

  it('uses the first value when a name is repeated, and ignores names it does not know', () => {
    expect(parseStay(`?u=almond&u=penthouse&in=${start}&out=${end}&g=3&g=900&admin=1&price=0`, TODAY)).toEqual({ stay: full, issues: [] });
  });

  it('a link whose dates have passed keeps the unit and guests and says the dates have passed', () => {
    const later = addDays(start, 1);
    const read = parseStay(`?${stayQuery(full)}`, later);
    expect(read.stay).toEqual({ ...full, checkIn: null, checkOut: null });
    expect(read.issues).toEqual([{ problem: 'past', message: `${dateLabel(start)} has already passed. Pick new dates.` }]);
    // Months later it is still the same clear reason.
    expect(parseStay(`?${stayQuery(full)}`, '2028-06-01').issues.map((issue) => issue.problem)).toEqual(['past']);
    // With no unit in the link, the dates alone are still called out.
    expect(parseStay(`?in=${start}&out=${end}`, later)).toEqual({
      stay: EMPTY,
      issues: [{ problem: 'past', message: `${dateLabel(start)} has already passed. Pick new dates.` }],
    });
  });

  it('a link whose dates are no longer free keeps the unit and guests and names the booked night', () => {
    const booked = addDays(start, 2);
    const read = parseStay(`?u=almond&in=${start}&out=${addDays(start, 3)}&g=3`, TODAY);
    expect(read.stay).toEqual({ ...full, checkIn: null, checkOut: null });
    expect(read.issues).toEqual([
      { problem: 'booked', message: `Almond Cottage is already booked on the night of ${dateLabel(booked)}. Pick dates that do not cross it.` },
    ]);
    expect(parseStay(`?u=almond&in=${booked}&g=3`, TODAY).issues.map((issue) => issue.problem)).toEqual(['booked']);
  });

  it('says why for every other kind of dates it will not restore', () => {
    const problems = (search: string) => parseStay(search, TODAY).issues.map((issue) => issue.problem);
    expect(problems(`?u=almond&in=${start}&out=${addDays(start, 1)}`)).toEqual(['min-nights']);
    expect(problems(`?u=almond&in=${end}&out=${start}`)).toEqual(['order']);
    expect(problems('?u=almond&in=2027-01-12&out=2027-06-12')).toEqual(['max-nights']);
    expect(problems('?u=almond&in=2029-01-12&out=2029-01-16')).toEqual(['too-far']);
    // Every problem at once: one line each, and a safe stay.
    const mess = parseStay('?u=nowhere&in=2020-01-01&out=2020-01-05&g=abc', TODAY);
    expect(mess.stay).toEqual(EMPTY);
    expect(mess.issues.map((issue) => issue.problem)).toEqual(['unit', 'guests', 'past']);
  });

  it('rewrites its own part of the address and keeps campaign tags as they came, and nothing else', () => {
    const query = stayQuery(full);
    expect(staySearch(full, '')).toBe(`?${query}`);
    expect(staySearch(full, '?u=garden-1&in=2027-01-01&out=2027-01-05&g=1')).toBe(`?${query}`);
    expect(staySearch(EMPTY, '')).toBe('');
    expect(staySearch(EMPTY, '?u=almond&g=3')).toBe('');
    expect(staySearch(full, '?utm_source=flyer&u=garden-1&utm_campaign=open%20day&g=1')).toBe(`?${query}&utm_source=flyer&utm_campaign=open%20day`);
    expect(staySearch(EMPTY, '?gclid=abc+123&ref')).toBe('?gclid=abc+123&ref');
    expect(staySearch(full, '?session=abc&utm_source=flyer&token=secret&next=//elsewhere.example&name=Sam')).toBe(`?${query}&utm_source=flyer`);
    for (const near of ['utm_=1', 'utm=1', 'UTM_source=1', 'gclid2=1', 'reference=1', 'Ref=1', 'utm_source[]=1', 'in%67=1']) {
      expect(staySearch(full, `?${near}`), near).toBe(`?${query}`);
    }
    // A stay key spelled with an escape is still the stay's, so it is not kept twice.
    expect(staySearch(full, '?%75=garden-1&%69n=2027-01-01&utm_medium=email')).toBe(`?${query}&utm_medium=email`);
    // A name with a broken escape cannot be on the list, so it goes.
    expect(staySearch(full, '?%E0%A4%A=1')).toBe(`?${query}`);
    expect(parseStay(staySearch(full, '?utm_source=flyer'), TODAY)).toEqual({ stay: full, issues: [] });
  });
});

describe('fuzz: whatever comes in, what comes out is safe', () => {
  const todays = [TODAY, '2027-02-27', '2027-04-13', '2027-12-30', '2028-02-28'];

  it('a stay that passes really is free, long enough, in the future, and prices to the cent', () => {
    const random = randomFrom(20261207);
    const pick = (count: number) => Math.floor(random() * count);
    let passed = 0;
    let failed = 0;
    for (let round = 0; round < 4_000; round += 1) {
      const today = todays[pick(todays.length)] ?? TODAY;
      const home = UNITS[pick(UNITS.length)] ?? almond;
      const checkIn = addDays(today, pick(120) - 10);
      const checkOut = addDays(checkIn, pick(14) - 2);
      const stay: Stay = { unit: home.id, checkIn, checkOut, guests: pick(7) };
      const issue = stayIssue(stay, today);
      const result = quote(stay, today);
      if (issue) {
        failed += 1;
        expect(result).toEqual({ ok: false, issue });
        expect(issue.message.length).toBeGreaterThan(10);
        continue;
      }
      passed += 1;
      const nights = nightsBetween(checkIn, checkOut) ?? 0;
      expect(nights).toBeGreaterThanOrEqual(MIN_NIGHTS);
      expect(nights).toBeLessThanOrEqual(MAX_NIGHTS);
      expect(checkIn >= today).toBe(true);
      expect(stay.guests).toBeGreaterThanOrEqual(1);
      expect(stay.guests).toBeLessThanOrEqual(home.sleeps);
      for (let night = 0; night < nights; night += 1) expect(isBooked(home, addDays(checkIn, night))).toBe(false);
      if (!result.ok) throw new Error('a stay that passes must have a price');
      const price = result.quote;
      expect(price.lines.map((line) => line.date)).toEqual(Array.from({ length: nights }, (_, night) => addDays(checkIn, night)));
      for (const line of price.lines) expect(line.cents).toBe(home.rate[seasonFor(line.date)]);
      expect(price.totalCents).toBe(price.nightsCents - price.discountCents + price.cleaningCents + price.taxCents);
      expect(Number.isInteger(price.totalCents)).toBe(true);
      // The link for it reads back as the same stay with nothing to say.
      expect(parseStay(staySearch(stay, '?utm_source=fuzz'), today)).toEqual({ stay, issues: [] });
    }
    expect(passed).toBeGreaterThan(300);
    expect(failed).toBeGreaterThan(300);
  });

  it('a page address made of junk never throws and always reads as a stay that passes', () => {
    const random = randomFrom(4174);
    const pick = (count: number) => Math.floor(random() * count);
    const junk = [
      'almond', 'garden-1', 'petrel-house', 'penthouse', '', '2', '3', '5', '6', '0', '-1', '999999999999999999999', '1e5', 'NaN',
      '2026-12-20', '2026-12-22', '2027-01-12', '2027-01-16', '2027-02-30', '2027-13-45', '2019-05-05', '9999-12-31', '0000-00-00',
      '<script>alert(1)</script>', '"><img src=x onerror=alert(1)>', 'javascript:alert(1)', "' OR 1=1 --", '%00', '%E0%A4%A', '%', '&&&', '===',
      '../..', '__proto__', 'constructor', '‮2027-01-12', '２０２７-０１-１２', '🏝️', 'x'.repeat(3_000),
    ];
    const names = ['u', 'u', 'in', 'in', 'in', 'out', 'out', 'g', 'g', 'U', 'IN', 'utm_source', 'u[]', '__proto__', ''];
    // Dates that are real and still ahead for at least one of the days above, so some stays get through.
    const dates = ['2026-12-20', '2026-12-22', '2027-03-05', '2027-03-08', '2027-06-01', '2027-06-04', '2028-01-10', '2028-03-03', '2028-03-06'];
    const safe = /^(?:[a-z0-9-]+=[a-z0-9-]+(?:&|$))*$/;
    let withIssues = 0;
    let withDates = 0;
    let withStays = 0;
    for (let round = 0; round < 3_000; round += 1) {
      const today = todays[pick(todays.length)] ?? TODAY;
      const parts: string[] = [];
      for (let i = pick(7); i > 0; i -= 1) {
        const raw = (pick(3) ? junk[pick(junk.length)] : dates[pick(dates.length)]) ?? '';
        parts.push(`${names[pick(names.length)]}=${pick(2) ? raw : encodeURIComponent(raw)}`);
      }
      // One round in four also carries a pair of dates that belong together, somewhere among the junk.
      if (round % 4 === 0) {
        const from = dates[pick(dates.length)] ?? TODAY;
        parts.splice(pick(parts.length + 1), 0, `in=${from}&out=${addDays(from, pick(6))}`);
      }
      const search = `${pick(2) ? '?' : ''}${parts.join('&')}`;
      const read = parseStay(search, today);
      // What comes back is one of our units or none, real dates or none, and a guest count we can use.
      expect(read.stay.unit === null || unit(read.stay.unit) !== undefined).toBe(true);
      for (const date of [read.stay.checkIn, read.stay.checkOut]) expect(date === null || parseIso(date) !== null).toBe(true);
      expect(Number.isInteger(read.stay.guests) && read.stay.guests >= 1 && read.stay.guests <= MAX_GUESTS).toBe(true);
      expect(stayIssue(read.stay, today), search.slice(0, 200)).toBeNull();
      // Nothing from the address is repeated in what the page will say.
      for (const issue of read.issues) {
        expect(issue.message).toMatch(/^[A-Za-z0-9 ,.-]+$/);
        expect(issue.message.length).toBeLessThan(160);
      }
      // What we write back is plain, and reads as the same stay with nothing left to say.
      const query = stayQuery(read.stay);
      expect(query).toMatch(safe);
      expect(parseStay(query, today)).toEqual({ stay: read.stay, issues: [] });
      if (read.issues.length) withIssues += 1;
      if (read.stay.checkIn) withDates += 1;
      if (read.stay.checkIn && read.stay.checkOut) withStays += 1;
    }
    expect(withIssues).toBeGreaterThan(500);
    expect(withDates).toBeGreaterThan(20);
    expect(withStays).toBeGreaterThan(5);
  });
});

describe('the words', () => {
  it('has no dashes or banned words in anything the page will show', () => {
    const start = beforeBooking(almond);
    const said = [
      stayIssue({ ...EMPTY, unit: 'nope' }, TODAY),
      stayIssue({ ...EMPTY, checkIn: 'soon' }, TODAY),
      datesIssue('2027-01-16', '2027-01-12', TODAY),
      datesIssue('2026-12-01', '2026-12-05', TODAY),
      datesIssue('2029-01-12', '2029-01-16', TODAY),
      datesIssue('2027-01-12', '2027-01-13', TODAY),
      datesIssue('2027-01-12', '2027-06-13', TODAY),
      stayIssue({ ...EMPTY, unit: 'almond', checkIn: start, checkOut: addDays(start, 3) }, TODAY),
      stayIssue({ ...EMPTY, unit: 'almond', guests: 9 }, TODAY),
      stayIssue({ ...EMPTY, guests: 9 }, TODAY),
      stayIssue({ ...EMPTY, guests: 0 }, TODAY),
      quote(EMPTY, TODAY),
      parseStay('?u=nope&in=x&out=y&g=z', TODAY),
      parseStay('?u=almond&g=4', TODAY),
    ];
    expect(said.every((item) => item !== null)).toBe(true);
    const text = JSON.stringify([UNITS, SEASONS, PRICE_LABEL, TAX_LABEL, DIRECT_LABEL, CLEANING_NOTE, said]).toLowerCase();
    expect(text).not.toMatch(/[–—]/);
    for (const word of ['leverage', 'synergy', 'seamless', 'elevate', 'unlock', 'empower', 'robust', 'delve']) {
      expect(text).not.toContain(word);
    }
  });
});
