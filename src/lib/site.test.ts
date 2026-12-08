import { describe, expect, it } from 'vitest';
import { DIRECT_LABEL, MIN_NIGHTS, UNITS, unit } from './booking';
import * as site from './site';
import { PHOTO_IDS } from './photos';
import {
  AIRPORT,
  BASE,
  BUSINESS,
  CHAPTERS,
  DIRECTIONS,
  EXAMPLE_STAY,
  FAQ,
  GOOD_TO_KNOW,
  HERO_LINE,
  HONESTY_LINE,
  NAV,
  NEARBY,
  PAGES,
  PHOTOS,
  POLICIES,
  REVIEWS,
  SALTWIND_HREF,
  STUDIO_URL,
  UNIT_INFO,
  exampleQuote,
  fromLabel,
  rateGroups,
  unitInfo,
  unitPath,
} from './site';

/** Every string anywhere inside a value: arrays, objects and all. */
function strings(value: unknown, found: string[] = []): string[] {
  if (typeof value === 'string') found.push(value);
  else if (Array.isArray(value)) for (const item of value) strings(item, found);
  else if (value && typeof value === 'object') for (const item of Object.values(value)) strings(item, found);
  return found;
}

describe('Petrel Point Cottages sample data', () => {
  it('uses a made-up phone number in the 555-01 range, and dials the same number it shows', () => {
    expect(BUSINESS.phone).toMatch(/^\(876\) 555-01\d\d$/);
    expect(BUSINESS.phoneHref).toBe(`tel:+1${BUSINESS.phone.replace(/\D/g, '')}`);
  });

  it('is in the same made-up town as the restaurant sample', () => {
    expect(BUSINESS.town).toBe('Port Maren');
    // The restaurant sample is on the studio's own site, so the link to it is a whole address.
    expect(SALTWIND_HREF).toBe('https://pacelinestudio.com/samples/saltwind-table/');
    expect(STUDIO_URL).toBe('https://pacelinestudio.com');
  });

  it('is its own site: every page sits at the root, with nothing under /samples', () => {
    expect(BASE).toBe('');
    expect(PAGES[0]).toBe('/');
    expect(PAGES).toEqual(expect.arrayContaining(['/stay/', '/stay/almond/', '/stay/petrel-house/', '/rates/', '/location/']));
    expect(unitPath('almond')).toBe('/stay/almond/');
    for (const path of PAGES) expect(path.startsWith('/samples'), path).toBe(false);
    for (const link of NAV) expect(link.href.startsWith('/samples'), link.label).toBe(false);
  });

  it('lists the ten pages, each inside the sample site and each only once', () => {
    expect(PAGES).toHaveLength(10);
    expect(new Set(PAGES).size).toBe(10);
    for (const path of PAGES) {
      expect(path.startsWith(`${BASE}/`), path).toBe(true);
      expect(path.endsWith('/'), path).toBe(true);
    }
    expect(PAGES).toContain(`${BASE}/`);
    for (const home of UNITS) expect(PAGES).toContain(unitPath(home.id));
  });

  it('keeps every menu link inside the sample site', () => {
    expect(new Set(NAV.map((link) => link.id)).size).toBe(NAV.length);
    for (const link of NAV) expect(PAGES, link.label).toContain(link.href);
  });

  it('describes every place to stay in the planner, and nothing the planner does not have', () => {
    expect(UNIT_INFO.map((info) => info.id).sort()).toEqual(UNITS.map((home) => home.id).sort());
    for (const home of UNITS) {
      const info = unitInfo(home.id);
      expect(info, home.id).toBeDefined();
      expect(info?.summary.length, home.id).toBeGreaterThan(30);
      expect(info?.about.length, home.id).toBeGreaterThan(0);
      expect(info?.facts.length, home.id).toBeGreaterThanOrEqual(5);
    }
    expect(unitInfo('penthouse')).toBeUndefined();
    expect(unitInfo('')).toBeUndefined();
  });

  it('never says a place sleeps more than the planner allows', () => {
    for (const info of UNIT_INFO) {
      const sleeps = info.facts.find((fact) => fact.label === 'Sleeps');
      expect(sleeps?.value, info.id).toBe(String(unit(info.id)?.sleeps));
    }
  });

  it('gives every place a gallery of at least three photos that exist, each named by the space it shows', () => {
    for (const info of UNIT_INFO) {
      expect(info.gallery.length, info.id).toBeGreaterThanOrEqual(3);
      expect(new Set(info.gallery.map((shot) => shot.photo)).size, info.id).toBe(info.gallery.length);
      for (const shot of info.gallery) {
        expect(PHOTOS[shot.photo], `${info.id} ${shot.photo}`).toBeDefined();
        expect(shot.space.length, `${info.id} ${shot.photo}`).toBeGreaterThan(2);
      }
    }
  });

  it('only calls a photo a bedroom when it is one of the bedroom photos', () => {
    // The photo set has one bedroom, shown on the garden rooms. No other place may caption a photo as a bedroom.
    const bedroomPhotos = new Set(['garden-bed', 'garden-bedside']);
    for (const info of UNIT_INFO) {
      for (const shot of info.gallery) {
        if (/\bbed(room|side)?\b/i.test(shot.space)) expect(bedroomPhotos.has(shot.photo), `${info.id}: ${shot.space}`).toBe(true);
      }
    }
    for (const [id, photo] of Object.entries(PHOTOS)) {
      if (/\bbed\b|\bbedroom\b/i.test(photo.alt)) expect(bedroomPhotos.has(id), id).toBe(true);
    }
  });

  it('describes every photo in words and credits its Pexels page', () => {
    const pages = new Set<string>();
    for (const [id, photo] of Object.entries(PHOTOS)) {
      expect(photo.alt.length, id).toBeGreaterThan(25);
      expect(photo.alt.endsWith('.'), id).toBe(true);
      expect(photo.pexels, id).toMatch(/^https:\/\/www\.pexels\.com\/photo\/[a-z0-9-]*\d{7}\/$/);
      pages.add(photo.pexels);
    }
    expect(Object.keys(PHOTOS)).toHaveLength(21);
    expect(pages.size).toBe(21);
  });

  it('lists exactly the photos that were ported (L2)', () => {
    expect(Object.keys(PHOTOS).sort()).toEqual([...PHOTO_IDS].sort());
  });

  it('has the two sea photos of the design round, and not the one with a sign that can be read', () => {
    expect(PHOTOS.sea.pexels).toBe('https://www.pexels.com/photo/8680937/');
    expect(PHOTOS.way.pexels).toBe('https://www.pexels.com/photo/8680941/');
    expect(Object.values(PHOTOS).some((photo) => photo.pexels.includes('8680940'))).toBe(false);
  });

  it('tells the home page in three photo chapters: the pool, the sea, the way in', () => {
    expect(CHAPTERS.map((chapter) => chapter.title)).toEqual(['The pool', 'The sea', 'The way in']);
    expect(CHAPTERS.map((chapter) => chapter.photo)).toEqual(['table', 'sea', 'way']);
    expect(new Set(CHAPTERS.map((chapter) => chapter.id)).size).toBe(3);
    for (const chapter of CHAPTERS) {
      expect(PHOTOS[chapter.photo], chapter.id).toBeDefined();
      // Short and plain: two sentences at most, each one ending in a full stop.
      expect(chapter.text.length, chapter.id).toBeLessThanOrEqual(130);
      expect(chapter.text.endsWith('.'), chapter.id).toBe(true);
      expect(chapter.text.split('. ').length, chapter.id).toBeLessThanOrEqual(2);
    }
  });

  it('keeps the line under the name at the top of the home page to one short sentence', () => {
    expect(HERO_LINE.length).toBeLessThanOrEqual(45);
    expect(HERO_LINE.endsWith('.')).toBe(true);
    expect(HERO_LINE.split('. ')).toHaveLength(1);
  });

  it('says the same thing in "Good to know" as the policies and the rules of a stay do', () => {
    expect(GOOD_TO_KNOW.length).toBeGreaterThanOrEqual(3);
    expect(GOOD_TO_KNOW.length).toBeLessThanOrEqual(5);
    const policies = POLICIES.map((policy) => policy.text).join(' ');
    expect(GOOD_TO_KNOW).toContain(`The shortest stay is ${MIN_NIGHTS} nights.`);
    expect(GOOD_TO_KNOW).toContain(`Check-in is from ${BUSINESS.checkIn}. Check-out is by ${BUSINESS.checkOut}.`);
    // The deposit and the cancellation lines are lifted from the policies word for word.
    expect(GOOD_TO_KNOW.filter((line) => policies.includes(line)).length).toBeGreaterThanOrEqual(2);
  });

  it('labels the reviews as samples and gives each one a name and a place', () => {
    expect(site.REVIEWS_LABEL).toBe('Sample reviews');
    expect(REVIEWS.length).toBeGreaterThanOrEqual(3);
    const names = UNITS.map((home) => home.name);
    for (const review of REVIEWS) {
      expect(review.quote.length).toBeGreaterThan(30);
      expect(review.name).toMatch(/^[A-Z][a-z]+ [A-Z]\.$/);
      expect(names.some((name) => review.stayed.includes(name)), review.stayed).toBe(true);
    }
  });

  it('says the booking is a sample and that no cards are handled', () => {
    expect(HONESTY_LINE).toBe('Sample booking. On your site this connects to the booking engine you choose. We never handle cards.');
  });

  it('gets guests from the made-up airport in 35 minutes, and to dinner on foot', () => {
    expect(AIRPORT.name).toBe('Maren Bay International');
    expect(AIRPORT.minutes).toBe(35);
    expect(DIRECTIONS.length).toBeGreaterThanOrEqual(3);
    const dinner = NEARBY.find((place) => place.href === SALTWIND_HREF);
    expect(dinner?.name).toBe('Saltwind Table');
    expect(dinner?.away).toBe("10 minutes' walk");
  });

  it('answers the common questions and sets out the sample policies', () => {
    expect(FAQ.length).toBeGreaterThanOrEqual(6);
    expect(new Set(FAQ.map((item) => item.question)).size).toBe(FAQ.length);
    for (const item of FAQ) {
      expect(item.question.endsWith('?'), item.question).toBe(true);
      expect(item.answer.length, item.question).toBeGreaterThan(20);
    }
    expect(POLICIES.map((policy) => policy.title)).toEqual(expect.arrayContaining(['Deposit', 'Cancellation']));
  });

  it('has no em dashes, en dashes or banned words anywhere in its words', () => {
    const banned = ['leverage', 'synergy', 'seamless', 'elevate', 'unlock', 'empower', 'robust', 'delve', 'supercharge'];
    const all = strings(Object.values(site));
    expect(all.length).toBeGreaterThan(100);
    for (const text of all) {
      expect(/[–—]/.test(text), text).toBe(false);
      for (const word of banned) expect(text.toLowerCase().includes(word), `${word}: ${text}`).toBe(false);
    }
  });

  it('copies nothing from the big rental sites: no superhost, no star scores', () => {
    for (const text of strings(Object.values(site))) {
      expect(/superhost|airbnb|tripadvisor|guest favou?rite|\b[45]\.\d+ stars?\b/i.test(text), text).toBe(false);
    }
  });
});

describe('Petrel Point Cottages helpers', () => {
  it('names the lowest example rate of a place', () => {
    const garden = unit('garden-1');
    const house = unit('petrel-house');
    if (!garden || !house) throw new Error('missing unit');
    expect(fromLabel(garden)).toBe('From $95 a night');
    expect(fromLabel(house)).toBe('From $260 a night');
    // The lowest rate, whichever season it is in.
    expect(fromLabel({ ...garden, rate: { low: 15_000, high: 12_000 } })).toBe('From $120 a night');
  });

  it('puts places with the same rates on one line of the rates table', () => {
    const groups = rateGroups();
    expect(groups.map((group) => group.label)).toEqual([
      'Garden Room 1 and 2',
      'Sea View Studio 1 and 2',
      'Almond Cottage',
      'Petrel House',
    ]);
    expect(groups.flatMap((group) => group.ids).sort()).toEqual(UNITS.map((home) => home.id).sort());
    const garden = groups[0];
    expect(garden).toMatchObject({ sleeps: 2, low: 9_500, high: 12_500, cleaning: 3_500 });
    expect(groups[3]).toMatchObject({ sleeps: 5, low: 26_000, high: 34_000, cleaning: 9_500 });
  });

  it('keeps places apart when the name matches but a price does not', () => {
    const [first, second] = UNITS;
    if (!first || !second) throw new Error('missing unit');
    const groups = rateGroups([first, { ...second, cleaning: second.cleaning + 500 }]);
    expect(groups.map((group) => group.label)).toEqual(['Garden Room 1', 'Garden Room 2']);
    expect(rateGroups([])).toEqual([]);
  });

  it('works the example stay out with the planner, across both seasons', () => {
    const quote = exampleQuote();
    expect(quote.unit.id).toBe(EXAMPLE_STAY.unit);
    expect(quote.nights).toBe(5);
    expect(quote.seasons.map((line) => [line.season, line.nights])).toEqual([
      ['high', 3],
      ['low', 2],
    ]);
    // 3 x $215 + 2 x $165 = $975. Direct saving 10% = $97.50. Cleaning $60. Tax 10% of $937.50 = $93.75.
    expect(quote.nightsCents).toBe(97_500);
    expect(quote.discountCents).toBe(9_750);
    expect(quote.cleaningCents).toBe(6_000);
    expect(quote.taxCents).toBe(9_375);
    expect(quote.totalCents).toBe(103_125);
    expect(DIRECT_LABEL).toBe('Book direct: 10% off');
  });
});
