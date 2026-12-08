import { describe, expect, it } from 'vitest';
import { ADDRESS_WARNING, addressFor, addressTried } from './address';
import { type Stay } from './booking';

const TODAY = '2026-12-07';
const blank: Stay = { unit: 'almond', checkIn: null, checkOut: null, guests: 2 };
const at = (search = '', hash = '', pathname = '/stay/almond/') => ({ pathname, search, hash });

describe('keeping the stay in the page address', () => {
  it('writes nothing while nothing is picked', () => {
    expect(addressFor(blank, TODAY, at())).toBeNull();
  });

  it('writes the stay once something is picked, on the same page', () => {
    expect(addressFor({ ...blank, guests: 3 }, TODAY, at())).toBe('/stay/almond/?u=almond&g=3');
    expect(addressFor({ ...blank, unit: null, guests: 4 }, TODAY, at('', '', '/'))).toBe('/?g=4');
  });

  it('writes nothing when the address already says the same stay', () => {
    expect(addressFor({ ...blank, guests: 3 }, TODAY, at('?u=almond&g=3'))).toBeNull();
  });

  it('takes the stay out of the address when it is cleared', () => {
    expect(addressFor(blank, TODAY, at('?u=almond&g=3'))).toBe('/stay/almond/');
  });

  it('keeps campaign tags and the anchor, and drops any other name', () => {
    expect(addressFor({ ...blank, guests: 3 }, TODAY, at('?utm_source=flyer&evil=1', '#book'))).toBe('/stay/almond/?u=almond&g=3&utm_source=flyer#book');
    expect(addressFor(blank, TODAY, at('?evil=1', '#book'))).toBe('/stay/almond/#book');
  });

  it('never writes dates that do not pass', () => {
    expect(addressFor({ ...blank, checkIn: '2026-11-01', checkOut: '2026-11-05' }, TODAY, at())).toBeNull();
    expect(addressFor({ ...blank, checkIn: '<script>', checkOut: null, guests: 3 }, TODAY, at())).toBe('/stay/almond/?u=almond&g=3');
  });
});

describe('when the browser refuses to change the address', () => {
  it('a write that goes through leaves the link up to date', () => {
    expect(addressTried(false, false)).toEqual({ refused: false, warn: false, upToDate: true });
  });

  it('the first refusal is put in the console once, and the link is no longer up to date', () => {
    expect(addressTried(false, true)).toEqual({ refused: true, warn: true, upToDate: false });
  });

  it('a second refusal in a row is not put in the console again', () => {
    expect(addressTried(true, true)).toEqual({ refused: true, warn: false, upToDate: false });
  });

  it('the next write that goes through brings the link up to date, and a later refusal warns again', () => {
    const back = addressTried(true, false);
    expect(back).toEqual({ refused: false, warn: false, upToDate: true });
    expect(addressTried(back.refused, true).warn).toBe(true);
  });

  it('says what happened in plain words, with nothing from the address in them', () => {
    expect(ADDRESS_WARNING).toBe('[petrel] The page address could not be updated, so the link to share may be out of date.');
  });
});
