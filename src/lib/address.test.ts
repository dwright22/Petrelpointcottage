import { describe, expect, it } from 'vitest';
import { ADDRESS_WARNING, type AddressPage, addressFor, addressTried, writeAddress } from './address';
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

  it('never writes a path a browser would read as another site: one that starts with two slashes', () => {
    const three: Stay = { ...blank, guests: 3 };
    expect(addressFor(three, TODAY, at('', '#book', '//evil.example/stay/almond/'))).toBe('/evil.example/stay/almond/?u=almond&g=3#book');
    expect(addressFor(three, TODAY, at('', '', '///evil.example/'))).toBe('/evil.example/?u=almond&g=3');
    // A browser reads a backslash there as a slash.
    expect(addressFor(three, TODAY, at('', '', '/\\evil.example/'))).toBe('/evil.example/?u=almond&g=3');
    expect(addressFor(three, TODAY, at('', '', '\\\\evil.example/'))).toBe('/evil.example/?u=almond&g=3');
    // A path with no slash in front is given one, so it is always read as a path on this site.
    expect(addressFor(three, TODAY, at('', '', 'evil.example/'))).toBe('/evil.example/?u=almond&g=3');
    expect(addressFor(three, TODAY, at('', '', ''))).toBe('/?u=almond&g=3');
    // A slash further in is part of the path and is left alone.
    expect(addressFor(three, TODAY, at('', '', '/stay//almond/'))).toBe('/stay//almond/?u=almond&g=3');
  });

  it('leaves out a campaign tag that is too long', () => {
    const long = `utm_source=${'a'.repeat(300)}`;
    expect(addressFor({ ...blank, guests: 3 }, TODAY, at(`?${long}&utm_medium=email`))).toBe('/stay/almond/?u=almond&g=3&utm_medium=email');
    expect(addressFor(blank, TODAY, at(`?${long}`))).toBe('/stay/almond/');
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

describe('writing the address', () => {
  /** A page that remembers what was written to its address, and can be told to refuse. */
  function fakePage(search = '', refuse = false, pathname = '/stay/almond/') {
    const written: { data: unknown; url: string }[] = [];
    const warned: { message: string; error: unknown }[] = [];
    const page: AddressPage = {
      location: { pathname, search, hash: '#book' },
      history: {
        replaceState(data, _unused, url) {
          if (refuse) throw new Error('SecurityError: too many calls');
          written.push({ data, url });
        },
      },
      warn: (message, error) => warned.push({ message, error }),
    };
    return { page, written, warned };
  }
  const three: Stay = { ...blank, guests: 3 };

  it('writes the stay over the address in place, adding no step to the history, and says the link is up to date', () => {
    const { page, written, warned } = fakePage();
    expect(writeAddress(three, TODAY, page, false)).toEqual({ refused: false, warn: false, upToDate: true });
    expect(written).toEqual([{ data: null, url: '/stay/almond/?u=almond&g=3#book' }]);
    expect(warned).toEqual([]);
  });

  it('does nothing, and has nothing to report, when the address already says the stay', () => {
    const { page, written } = fakePage('?u=almond&g=3');
    expect(writeAddress(three, TODAY, page, false)).toBeNull();
    expect(written).toEqual([]);
    // Nothing to report even after a refusal: the page only hears about a try that was made.
    expect(writeAddress(three, TODAY, page, true)).toBeNull();
  });

  it('carries on when the browser refuses: it warns once, with the browser reason, and says the link is behind', () => {
    const { page, written, warned } = fakePage('', true);
    const first = writeAddress(three, TODAY, page, false);
    expect(first).toEqual({ refused: true, warn: true, upToDate: false });
    expect(written).toEqual([]);
    expect(warned).toHaveLength(1);
    expect(warned[0]?.message).toBe(ADDRESS_WARNING);
    expect(String(warned[0]?.error)).toContain('too many calls');
    // The next refusal in a row is not put in the console again.
    expect(writeAddress({ ...blank, guests: 4 }, TODAY, page, true)).toEqual({ refused: true, warn: false, upToDate: false });
    expect(warned).toHaveLength(1);
  });

  it('says the link is up to date again on the next write that goes through', () => {
    const { page, written } = fakePage();
    expect(writeAddress(three, TODAY, page, true)).toEqual({ refused: false, warn: false, upToDate: true });
    expect(written).toHaveLength(1);
  });

  it('never hands the browser an address that starts with two slashes, which it would read as another site', () => {
    const { page, written, warned } = fakePage('', false, '//evil.example/stay/almond/');
    expect(writeAddress(three, TODAY, page, false)).toEqual({ refused: false, warn: false, upToDate: true });
    expect(written.map((each) => each.url)).toEqual(['/evil.example/stay/almond/?u=almond&g=3#book']);
    expect(warned).toEqual([]);
  });

  it('never writes dates that do not pass, or anything from the address that is not a campaign tag', () => {
    const { page, written } = fakePage('?evil=%3Cscript%3E&utm_source=flyer');
    writeAddress({ ...blank, checkIn: '<script>', checkOut: null, guests: 3 }, TODAY, page, false);
    expect(written.map((each) => each.url)).toEqual(['/stay/almond/?u=almond&g=3&utm_source=flyer#book']);
  });
});
