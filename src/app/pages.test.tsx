import type { Metadata } from 'next';
import { describe, expect, it } from 'vitest';
import HomeLayout, { viewport as homeViewport } from './(home)/layout';
import HomePage, { metadata as homeMeta } from './(home)/page';
import SiteLayout, { viewport as siteViewportExport } from './(site)/layout';
import LocationPage, { metadata as locationMeta } from './(site)/location/page';
import RatesPage, { metadata as ratesMeta } from './(site)/rates/page';
import StayPage, { metadata as stayMeta } from './(site)/stay/page';
import UnitLayout, { viewport as unitViewport } from './(unit)/layout';
import UnitPage, { dynamicParams, generateMetadata, generateStaticParams } from './(unit)/stay/[unit]/page';
import NotFound, { metadata as notFoundMeta } from './global-not-found';
import { siteViewport } from './site-metadata';
import { UNITS } from '@/lib/booking';
import { photoSet } from '@/lib/photos';
import { HONESTY_LINE, PAGES, UNIT_INFO } from '@/lib/site';
import { count, html, splitText, tags, words } from '@/test/render';

const SAMPLE_LINE = 'A sample guesthouse site by Paceline Studio.';
const STRIP = 'Petrel Point Cottages is a made-up business.';
const FOOTER =
  'Petrel Point Cottages is a made-up business. The places to stay, prices, policies, reviews, address and phone number are samples, and no booking is taken here.';

const unitPage = async (unit: string): Promise<string> => html(await UnitPage({ params: Promise.resolve({ unit }) }));
const unitMeta = (unit: string): Promise<Metadata> => generateMetadata({ params: Promise.resolve({ unit }) });

/** What each section of a page is labelled by (an id, or the label itself), in page order. */
const labelled = (page: string): string[] =>
  tags(page, 'section').map((tag) => /aria-labelledby="([^"]*)"/.exec(tag)?.[1] ?? /aria-label="([^"]*)"/.exec(tag)?.[1] ?? '');

describe('the three root layouts', () => {
  it.each([
    ['home', HomeLayout, 'pp pp-overlay'],
    ['site', SiteLayout, 'pp'],
    ['unit', UnitLayout, 'pp pp-has-bar'],
  ] as const)('%s: an English document with its own body classes', (_name, Layout, bodyClass) => {
    const page = html(
      <Layout>
        <p>Hello</p>
      </Layout>,
    );
    expect(page.startsWith('<html lang="en"><head><link rel="preload" href="/fonts/')).toBe(true);
    expect(page).toContain(`<body class="${bodyClass}"><p>Hello</p></body></html>`);
    expect(count(page, 'rel="preload"')).toBe(2);
  });

  it('each gives the browser bar the page colour', () => {
    for (const viewport of [homeViewport, siteViewportExport, unitViewport]) expect(viewport).toBe(siteViewport);
  });
});

describe('every page', async () => {
  const pages: [string, string, Metadata][] = [
    ['/', html(<HomePage />), homeMeta],
    ['/stay/', html(<StayPage />), stayMeta],
    ['/rates/', html(<RatesPage />), ratesMeta],
    ['/location/', html(<LocationPage />), locationMeta],
  ];
  for (const home of UNITS) pages.push([`/stay/${home.id}/`, await unitPage(home.id), await unitMeta(home.id)]);

  it('is one of the ten pages of the site, and all ten are here', () => {
    expect(pages.map(([path]) => path).sort()).toEqual([...PAGES].sort());
  });

  it.each(pages)('%s has one h1, one main part and the skip link first', (_path, page) => {
    expect(count(page, '<h1')).toBe(1);
    expect(count(page, '<main id="main" tabindex="-1">')).toBe(1);
    expect(page.indexOf('<a href="#main" class="pp-skip">Skip to content</a>')).toBeGreaterThan(-1);
    expect(page.indexOf('<a href="#main" class="pp-skip">Skip to content</a>')).toBeLessThan(page.indexOf('<div class="pp-dock">'));
  });

  it.each(pages)('%s says it is a sample in the strip, the message note and the footer', (_path, page) => {
    expect(count(page, 'Sample site by <a href="https://pacelinestudio.com/#work">Paceline Studio</a>.')).toBe(1);
    expect(count(page, `<span class="sample-strip-more">${STRIP}</span>`)).toBe(1);
    expect(words(page)).toContain(FOOTER);
    expect(words(page)).toContain('Sample button. On a real site this opens WhatsApp');
  });

  it.each(pages)('%s has a title, a description that says it is a sample, and stays out of search engines', (_path, _page, meta) => {
    expect(String(meta.title)).toMatch(/Petrel Point Cottages/);
    expect(String(meta.description).endsWith(SAMPLE_LINE)).toBe(true);
    expect(meta.robots).toEqual({ index: false });
  });

  it('gives every page its own title and description', () => {
    expect(new Set(pages.map(([, , meta]) => meta.title)).size).toBe(10);
    expect(new Set(pages.map(([, , meta]) => meta.description)).size).toBe(10);
  });

  it.each(pages)('%s has no inline style, no script and no inline handler in its own markup', (_path, page) => {
    expect(page).not.toMatch(/<style|<script|\sstyle=|\son[a-z]+=|javascript:/i);
  });

  it.each(pages)('%s gives every id once, and every label and link in the page points at an id that is there', (_path, page) => {
    const ids = [...page.matchAll(/\sid="([^"]+)"/g)].map((found) => found[1] ?? '');
    expect(new Set(ids).size).toBe(ids.length);
    const wanted = [...page.matchAll(/\saria-(?:labelledby|describedby)="([^"]+)"/g)].flatMap((found) => (found[1] ?? '').split(' '));
    for (const id of [...wanted, 'main']) expect(ids, id).toContain(id);
    for (const target of [...page.matchAll(/\shref="#([^"]+)"/g)].map((found) => found[1] ?? '')) expect(ids, target).toContain(target);
    for (const label of [...page.matchAll(/<label for="([^"]+)"/g)].map((found) => found[1] ?? '')) expect(ids, label).toContain(label);
  });

  it.each(pages)('%s links only to pages of this site, its photos, the studio, the booking page and the phone', (_path, page) => {
    const hrefs = [...new Set(tags(page, 'a').map((tag) => /\shref="([^"]*)"/.exec(tag)?.[1] ?? ''))];
    for (const href of hrefs) {
      const known =
        PAGES.includes(href) ||
        href.startsWith('#') ||
        href === 'tel:+18765550167' ||
        href === 'https://pacelinestudio.com/#work' ||
        href === 'https://pacelinestudio.com/samples/saltwind-table/' ||
        href === 'https://cal.com/damion-wright-kwvict/30min' ||
        /^\/photos\/petrel-[a-z0-9-]+-\d+\.[0-9a-f]{8}\.webp$/.test(href);
      expect(known, href).toBe(true);
    }
  });

  it.each(pages)('%s gives every photo its size and words that describe it', (_path, page) => {
    for (const img of tags(page, 'img')) {
      expect(img).toMatch(/\swidth="\d+"/);
      expect(img).toMatch(/\sheight="\d+"/);
      expect(img).toMatch(/\salt="[^"]{20,}"/);
      expect(img).toMatch(/\ssrc="\/photos\/petrel-/);
    }
  });

  it.each(pages)('%s loads at most one photo straight away', (_path, page) => {
    expect(tags(page, 'img').filter((img) => img.includes('loading="eager"')).length).toBeLessThanOrEqual(1);
  });
});

describe('runs of words', async () => {
  // The Astro pages gave the browser each run of words as one piece of text. So do these, so the letters are drawn the same.
  const pages: [string, string[]][] = [
    ['/', splitText(<HomePage />)],
    ['/stay/', splitText(<StayPage />)],
    ['/rates/', splitText(<RatesPage />)],
    ['/location/', splitText(<LocationPage />)],
    ['the 404 page', splitText(<NotFound />)],
  ];
  for (const home of UNITS) pages.push([`/stay/${home.id}/`, splitText(await UnitPage({ params: Promise.resolve({ unit: home.id }) }))]);

  it.each(pages)('%s writes every run of words as one piece of text', (_path, split) => {
    expect(split).toEqual([]);
  });
});

describe('home', () => {
  const page = html(<HomePage />);

  it('is titled for the six places in Port Maren', () => {
    expect(homeMeta.title).toBe('Petrel Point Cottages | Six places to stay in Port Maren');
    expect(homeMeta.description).toBe(
      `Two garden rooms, two sea view studios, a cottage and a house on the point at Port Maren. See the whole price before you book. ${SAMPLE_LINE}`,
    );
  });

  it('tells the place in order: the name on a photo, a place to start, the pool, the sea, the places, the way in, the promises, reviews, book direct', () => {
    expect(labelled(page)).toEqual(['home-title', 'quick-title', 'pool-title', 'sea-title', 'stay-title', 'way-title', 'around-title', 'reviews-title', 'direct-title']);
    expect(tags(page, 'section').map((tag) => /class="([^"]*)"/.exec(tag)?.[1])).toEqual([
      'pp-hero on-dark',
      'pp-lap',
      'pp-section',
      'pp-chapter on-dark',
      'pp-section',
      'pp-chapter on-dark',
      'pp-section pp-band-mist',
      'pp-section',
      'pp-section-tight',
    ]);
  });

  it('opens with the name as the h1 on one photo: the villa on wide windows, the pool on a phone', () => {
    const wide = photoSet('hero', 1600);
    const tall = photoSet('pool', 800);
    expect(page).toContain('<h1 id="home-title" class="pp-hero-name">Petrel Point Cottages</h1>');
    expect(page).toContain(`<picture class="pp-hero-media"><source media="(min-width: 48rem)" srcSet="${wide.srcset}" sizes="100vw" width="1600" height="1067"/>`);
    expect(page).toContain(
      `<img class="pp-hero-img" src="${tall.src}" srcSet="${tall.srcset}" sizes="100vw" width="1000" height="1500" alt="The pool at Petrel Point Cottages, with loungers beside the water." loading="eager" fetchPriority="high" decoding="async"/></picture>`,
    );
    expect(page).toContain('<div class="pp-hero-stage"><div class="pp-hero-fade"><div class="pp-wrap"><h1');
  });

  it('has the one line, "Check dates" and the saving at the foot of the photo', () => {
    expect(page).toContain(
      '<div class="pp-hero-foot"><div class="pp-wrap"><p class="pp-hero-line">Six quiet places to stay around one pool.</p><p class="pp-hero-actions mt-2"><a class="pp-btn pp-btn-shell" href="/stay/">Check dates</a><span class="pp-sun">Book direct: 10% off</span></p></div></div>',
    );
  });

  it('has the list of places lapping the foot of the photo', () => {
    expect(page).toContain('<section class="pp-lap" aria-labelledby="quick-title"><div class="pp-wrap"><div class="pp-quick" data-plan="" data-stay-finder="">');
    expect(count(page, 'class="pp-quick-item"')).toBe(6);
  });

  it('tells the pool with two photos, the small one cut no wider than it is shown', () => {
    expect(page).toContain('<div class="pp-wrap pp-story"><div class="pp-story-photos"><div class="pp-story-main"><img class="pp-photo"');
    expect(page).toContain(`srcSet="${photoSet('table', 1200).srcset}" sizes="(min-width: 76rem) 40rem, (min-width: 60rem) 52vw, 100vw"`);
    expect(page).toContain(
      `<div class="pp-story-inset"><img class="pp-photo" src="${photoSet('lounge', 480).src}" srcSet="${photoSet('lounge', 480).srcset}" sizes="(min-width: 76rem) 17rem, 22vw"`,
    );
    expect(page).toContain(
      '<h2 id="pool-title" class="pp-title">The pool</h2><p class="pp-lead mt-2">The loungers, the long table and the garden sofas are for every guest. Nobody books them.</p>',
    );
  });

  it('tells the sea and the way in each on a photo across the whole window', () => {
    const full = '(min-width: 48rem) 100vw, 150vw';
    expect(page).toContain(`srcSet="${photoSet('sea', 1600).srcset}" sizes="${full}"`);
    expect(page).toContain(`srcSet="${photoSet('way', 1600).srcset}" sizes="${full}"`);
    expect(page).toContain(
      '<div class="pp-wrap pp-chapter-row"><div class="pp-chapter-card"><h2 id="sea-title" class="pp-title">The sea</h2><p class="mt-2">Open water on three sides of the point. Almond Bay is five minutes down the garden path.</p></div></div>',
    );
    expect(page).toContain('<div class="pp-wrap pp-chapter-row pp-chapter-end"><div class="pp-chapter-card"><h2 id="way-title" class="pp-title">The way in</h2>');
    expect(page).toContain('<p class="mt-1"><a class="pp-go" href="/location/">How to find us</a></p>');
  });

  it('has four cards for the six places, with example prices and a link to each place', () => {
    const cards = /<ul class="pp-cards">(.*?)<\/ul>/.exec(page)?.[1] ?? '';
    expect(count(cards, '<li class="pp-card">')).toBe(4);
    expect([...cards.matchAll(/<h3 class="pp-card-name">([^<]*)<\/h3>/g)].map((found) => found[1])).toEqual([
      'Garden Room 1 and 2',
      'Sea View Studio 1 and 2',
      'Almond Cottage',
      'Petrel House',
    ]);
    expect(count(cards, '<span class="pp-tag">Example prices</span>')).toBe(4);
    expect([...cards.matchAll(/<span class="pp-card-price">([^<]*)<\/span>/g)].map((found) => found[1])).toEqual([
      'From $95 a night',
      'From $135 a night',
      'From $165 a night',
      'From $260 a night',
    ]);
    expect(tags(cards, 'a')).toEqual(UNITS.map((home) => `<a class="pp-go" href="/stay/${home.id}/">`));
    expect(cards).toContain('<a class="pp-go" href="/stay/garden-1/">Garden Room 1</a><a class="pp-go" href="/stay/garden-2/">Garden Room 2</a>');
    expect(cards).toContain('<a class="pp-go" href="/stay/almond/">See Almond Cottage</a>');
    expect(cards).toContain('<p class="pp-card-facts mt-1"><span>Garden room</span><span>Sleeps 2</span></p>');
    expect(page).toContain('<a class="pp-go" href="/stay/">See all six</a>');
  });

  it('makes three promises', () => {
    expect(page).toContain('<h2 id="around-title" class="pp-title">One pool, one garden, six front doors</h2><ul class="pp-points pp-points-3 mt-5">');
    expect(count(page, '<li class="pp-point"><h3 class="pp-subtitle">')).toBe(3);
  });

  it('labels the reviews as samples', () => {
    expect(page).toContain(
      '<div class="pp-head"><h2 id="reviews-title" class="pp-title">What guests say</h2><span class="pp-tag">Sample reviews</span></div><ul class="pp-quotes">',
    );
    expect(count(page, '<li class="pp-quote"><figure><blockquote><p>')).toBe(3);
    expect(page).toContain('<figcaption><strong>Renee T.</strong><span class="pp-muted block">Sea View Studio 1, four nights</span></figcaption>');
  });

  it('ends on the book direct line, with the saving read from the planner and a link to Saltwind Table', () => {
    expect(page).toContain('<h2 id="direct-title" class="pp-title">Book direct: 10% off</h2>');
    expect(words(page)).toContain(
      "Book here and 10% comes off every night. You are 35 minutes from Maren Bay International, and dinner at Saltwind Table is 10 minutes' walk.",
    );
    expect(page).toContain('dinner at <a href="https://pacelinestudio.com/samples/saltwind-table/" class="pp-link-ink">Saltwind Table</a> is 10 minutes');
    expect(page).toContain(
      '<p class="pp-hero-actions"><a class="pp-btn pp-btn-ink" href="/stay/">Check dates</a><a class="pp-go pp-go-ink" href="/location/">How to find us</a></p>',
    );
  });

  it('marks no menu link as the current page', () => {
    expect(page).not.toContain('aria-current');
  });
});

describe('stay', () => {
  const page = html(<StayPage />);

  it('is titled "Places to stay"', () => {
    expect(stayMeta.title).toBe('Places to stay | Petrel Point Cottages');
    expect(stayMeta.description).toBe(
      `The six places to stay at Petrel Point Cottages: two garden rooms, two sea view studios, Almond Cottage and Petrel House. ${SAMPLE_LINE}`,
    );
    expect(page).toContain('<h1 id="stay-title" class="pp-display">Places to stay</h1>');
    expect(page).toContain('<p class="pp-lead mt-3">Six places, from a room for two to a house for five. The shortest stay is 2 nights.</p>');
    expect(page).toContain('<p class="pp-hero-actions mt-3"><span class="pp-sun">Book direct: 10% off</span><span class="pp-tag">Example prices</span></p>');
    expect(page).toContain('<a class="pp-go" href="/rates/">Rates and policies</a>');
  });

  it('has a page head and the six places', () => {
    expect(labelled(page)).toEqual(['stay-title', 'The six places']);
    expect(page).toContain('<section class="pp-pagehead" aria-labelledby="stay-title"><div class="pp-wrap"><div class="pp-head">');
    // The dates check stands above the list, in the page but put away whole until the planner is running.
    expect(page).toContain(
      '<section class="pp-section-tight" aria-label="The six places"><div class="pp-wrap"><div class="pp-finder-slot"><div class="pp-quick pp-quick-line" data-plan="" data-stay-finder="" data-enhanced-only=""><div><h2 id="finder-title" class="pp-title">',
    );
    expect(page).toContain('</ul></div></div><ul class="pp-stays">');
  });

  it('lists all six, each with a photo, its kind, a rate and a link', () => {
    expect(count(page, '<li class="pp-stay">')).toBe(6);
    expect([...page.matchAll(/<h2 class="pp-title mt-1">([^<]*)<\/h2>/g)].map((found) => found[1])).toEqual(UNITS.map((home) => home.name));
    expect([...page.matchAll(/<p class="pp-eyebrow">([^<]*)<\/p>/g)].map((found) => found[1])).toEqual(UNIT_INFO.map((info) => info.kind));
    expect(page).toContain('<p class="pp-stay-row mt-3"><span class="pp-card-price">From $165 a night</span><span class="pp-muted">Sleeps 3</span></p>');
    expect(page).toContain('<p class="mt-2"><a class="pp-btn pp-btn-line" href="/stay/almond/">See Almond Cottage</a></p>');
  });

  it('loads the first photo straight away and the rest when they are near', () => {
    const imgs = tags(/<ul class="pp-stays">(.*)<\/ul>/.exec(page)?.[1] ?? '', 'img');
    expect(imgs).toHaveLength(6);
    expect(imgs.map((img) => /loading="(\w+)"/.exec(img)?.[1])).toEqual(['eager', 'lazy', 'lazy', 'lazy', 'lazy', 'lazy']);
    for (const img of imgs) expect(img).toContain('sizes="(min-width: 76rem) 34rem, (min-width: 52rem) 50vw, 100vw"');
  });

  it('marks Stay as the current page', () => {
    expect(page).toContain('<a class="pp-nav-link" aria-current="page" href="/stay/">Stay</a>');
  });
});

describe('rates', () => {
  const page = html(<RatesPage />);

  it('is titled "Rates and policies"', () => {
    expect(ratesMeta.title).toBe('Rates and policies | Petrel Point Cottages');
    expect(ratesMeta.description).toBe(
      `Example nightly rates for every place at Petrel Point Cottages, by season, with the cleaning fee, the tax, the deposit and the cancellation policy. ${SAMPLE_LINE}`,
    );
    expect(page).toContain('<h1 id="rates-title" class="pp-display">Rates and policies</h1>');
    expect(page).toContain('<p class="pp-lead mt-3">Two seasons, one rate for each place in each season, and nothing added at the door.</p>');
    expect(page).toContain('</div><a class="pp-btn" href="/stay/">Check dates</a></div>');
  });

  it('goes: head, rates by season, how a stay adds up, policies, questions', () => {
    expect(labelled(page)).toEqual(['rates-title', 'Rates by season', 'sum-title', 'policy-title', 'faq-title']);
  });

  it('names the two seasons', () => {
    expect(page).toContain(
      '<div class="pp-seasons"><p class="pp-season"><strong class="pp-subtitle block">Low season</strong>15 April to 14 December</p><p class="pp-season pp-season-high"><strong class="pp-subtitle block">High season</strong>15 December to 14 April</p></div>',
    );
  });

  it('has every place in one table of example prices', () => {
    const table = /<table class="pp-table">(.*?)<\/table>/.exec(page)?.[1] ?? '';
    expect(table).toContain('<caption>Example prices in US dollars, for one night. The cleaning fee is once per stay.</caption>');
    expect(table).toContain('<th scope="col">Low<span class="pp-sr"> season</span></th><th scope="col">High<span class="pp-sr"> season</span></th>');
    expect([...table.matchAll(/<tr><th scope="row">(.*?)<\/th>(.*?)<\/tr>/g)].map((found) => words(`${found[1]} ${found[2]}`))).toEqual([
      'Garden Room 1 and 2 2 $95 $125 $35',
      'Sea View Studio 1 and 2 2 $135 $175 $45',
      'Almond Cottage 3 $165 $215 $60',
      'Petrel House 5 $260 $340 $95',
    ]);
    expect(table).toContain('<th scope="row"><a href="/stay/almond/">Almond Cottage</a></th>');
    expect(table).toContain('<th scope="row">Garden Room 1 and 2</th>');
  });

  it('says how a stay adds up, with the saving and the tax read from the planner', () => {
    const list = /<h2 id="sum-title" class="pp-title">How a stay adds up<\/h2><ul class="pp-bullets mt-3">(.*?)<\/ul>/.exec(page)?.[1] ?? '';
    expect([...list.matchAll(/<li>(.*?)<\/li>/g)].map((found) => found[1])).toEqual([
      'Each night is charged at the rate for its season.',
      'Booking direct takes 10% off the nights.',
      'The cleaning fee is charged once per stay, however long you stay.',
      'A sample tax of 10% is added to the nights and the cleaning fee.',
      'The shortest stay is 2 nights.',
    ]);
  });

  it("works one stay out line by line, with the planner's own sums", () => {
    const example = /<table class="pp-table">.*?<table class="pp-table">(.*?)<\/table>/.exec(page)?.[1] ?? '';
    expect(words(/<caption>(.*?)<\/caption>/.exec(example)?.[1] ?? '')).toBe(
      'An example: 5 nights in Almond Cottage, 12 April 2027 to 17 April 2027. The season changes on 15 April, so the stay has both rates.',
    );
    expect([...example.matchAll(/<tr[^>]*><th scope="row">(.*?)<\/th><td>(.*?)<\/td><\/tr>/g)].map((found) => [found[1], found[2]])).toEqual([
      ['3 nights in high season at $215', '$645'],
      ['2 nights in low season at $165', '$330'],
      ['Book direct: 10% off', '-$97.50'],
      ['Cleaning fee', '$60'],
      ['Sample tax (10%)', '$93.75'],
      ['Total', '$1,031.25'],
    ]);
    expect(example).toContain('<tr class="pp-table-total"><th scope="row">Total</th>');
    expect(page).toContain(`</div><p class="pp-honest mt-3">${HONESTY_LINE}</p></div></div></section>`);
  });

  it('labels the policies as samples and lists all five', () => {
    expect(page).toContain(
      '<h2 id="policy-title" class="pp-title">Policies</h2><p class="mt-2"><span class="pp-tag">Sample policies</span></p></div><ul class="pp-list pp-list-2">',
    );
    const list = /<span class="pp-tag">Sample policies<\/span><\/p><\/div><ul class="pp-list pp-list-2">(.*?)<\/ul>/.exec(page)?.[1] ?? '';
    expect([...list.matchAll(/<h3 class="pp-subtitle">([^<]*)<\/h3>/g)].map((found) => found[1])).toEqual([
      'Deposit',
      'Cancellation',
      'Changing dates',
      'Storms',
      'House rules',
    ]);
  });

  it('answers the eight questions, and says no booking is made', () => {
    const list = /<h2 id="faq-title" class="pp-title">Questions guests ask<\/h2><ul class="pp-list pp-list-2">(.*?)<\/ul>/.exec(page)?.[1] ?? '';
    expect(count(list, '<li><h3 class="pp-subtitle">')).toBe(8);
    expect(list).toContain(
      '<p class="pp-muted mt-1">This is a sample site, so nothing is charged and no booking is made. On a real site you pay through the booking engine the owner chooses.</p>',
    );
    expect(list).toContain('Booking on this site takes 10% off the nightly rate.');
  });

  it('marks Rates as the current page', () => {
    expect(page).toContain('<a class="pp-nav-link" aria-current="page" href="/rates/">Rates</a>');
  });
});

describe('location', () => {
  const page = html(<LocationPage />);

  it('is titled "Location"', () => {
    expect(locationMeta.title).toBe('Location | Petrel Point Cottages');
    expect(locationMeta.description).toBe(
      `Petrel Point Cottages is at the end of Point Road in Port Maren, 35 minutes from Maren Bay International. Directions and what is close by. ${SAMPLE_LINE}`,
    );
    expect(page).toContain('<h1 id="location-title" class="pp-display">On the point, above the harbour</h1>');
    expect(words(page)).toContain('Point Road, Port Maren. 35 minutes by car from Maren Bay International, and a short walk to everything else.');
  });

  it('says the address and phone number are samples', () => {
    expect(page).toContain('<p class="mt-2"><span class="pp-tag">Sample address and phone number</span></p>');
  });

  it('goes: head, map, the drive, close by', () => {
    expect(labelled(page)).toEqual(['location-title', 'Map', 'drive-title', 'near-title']);
  });

  it('lists the five places on the map beside the drawing, in the same order as its numbers', () => {
    const key = /<ol class="pp-key" aria-label="Places on the map">(.*?)<\/ol>/.exec(page)?.[1] ?? '';
    expect(words(key)).toBe(
      "1 Maren Bay International 35 minutes by car 2 Port Maren harbour 8 minutes' walk 3 Saltwind Table 10 minutes' walk 4 Petrel Point Cottages The end of Point Road 5 Almond Bay 5 minutes' walk",
    );
    expect(tags(key, 'span').filter((tag) => tag.includes('pp-key-num'))).toEqual([
      '<span class="pp-key-num" aria-hidden="true">',
      '<span class="pp-key-num" aria-hidden="true">',
      '<span class="pp-key-num" aria-hidden="true">',
      '<span class="pp-key-num pp-key-num-home" aria-hidden="true">',
      '<span class="pp-key-num" aria-hidden="true">',
    ]);
    expect(key).toContain('<span><strong class="block">Almond Bay</strong><span class="pp-muted text-sm">5 minutes&#x27; walk</span></span>');
    expect(page).toContain('</ol><figure class="pp-map"><svg viewBox="0 80 640 360" role="img"');
  });

  it('gives the drive in four steps, with a number to call', () => {
    expect(page).toContain(
      '<h2 id="drive-title" class="pp-title">From Maren Bay International</h2><p class="pp-muted mt-2">35 minutes by car. There is free parking inside the gate.</p><ol class="pp-steps mt-4">',
    );
    expect(count(/<ol class="pp-steps mt-4">(.*?)<\/ol>/.exec(page)?.[1] ?? '', '<li>')).toBe(4);
    expect(words(page)).toContain('Arriving late? Call (876) 555-0167 and we will leave the gate light on.');
    expect(page).toContain(`<div class="pp-path-photo"><img class="pp-photo" src="${photoSet('path', 480).src}"`);
    expect(page).toContain('sizes="(min-width: 76rem) 28rem, (min-width: 60rem) 40vw, 100vw"');
  });

  it('lists what is close by, with dinner as a link to Saltwind Table', () => {
    expect(page).toContain(
      '<h2 id="near-title" class="pp-title">Close by</h2><p class="pp-muted mt-2">All on foot from the gate.</p><p class="mt-3"><a class="pp-btn" href="/stay/">Check dates</a></p>',
    );
    const places = /<ul class="pp-places">(.*?)<\/ul>/.exec(page)?.[1] ?? '';
    expect(count(places, '<li class="pp-place">')).toBe(4);
    expect(places).toContain(
      '<h3 class="pp-subtitle"><a href="https://pacelinestudio.com/samples/saltwind-table/" class="pp-link">Dinner at Saltwind Table</a></h3><p class="pp-place-away">10 minutes&#x27; walk</p>',
    );
    expect(places).toContain('<h3 class="pp-subtitle">Almond Bay</h3>');
  });

  it('marks Location as the current page', () => {
    expect(page).toContain('<a class="pp-nav-link" aria-current="page" href="/location/">Location</a>');
  });
});

describe('a place to stay', async () => {
  const almond = await unitPage('almond');
  const garden = await unitPage('garden-1');

  it('has a page for each of the six places and for nothing else', () => {
    expect(generateStaticParams()).toEqual(UNITS.map((home) => ({ unit: home.id })));
    expect(dynamicParams).toBe(false);
  });

  it('is titled by the place, and its description says how many it sleeps', async () => {
    const meta = await unitMeta('almond');
    expect(meta.title).toBe('Almond Cottage | Petrel Point Cottages');
    expect(meta.description).toBe(
      `Almond Cottage at Petrel Point Cottages sleeps 3. A small cottage of your own under the almond tree, with a porch, a sitting room and a kitchen. ${SAMPLE_LINE}`,
    );
  });

  it('answers an address that is not a place with the 404 page', async () => {
    await expect(unitPage('hammock')).rejects.toThrow(/404|NOT_FOUND/);
    await expect(unitMeta('hammock')).rejects.toThrow(/404|NOT_FOUND/);
  });

  it('opens with a trail back to Stay, the name and what kind of place it is', () => {
    expect(almond).toContain(
      '<section class="pp-section-tight" aria-labelledby="unit-title"><div class="pp-wrap"><nav aria-label="Breadcrumb" class="pp-crumbs"><a href="/stay/">Stay</a><span aria-hidden="true">/</span><span aria-current="page">Almond Cottage</span></nav><h1 id="unit-title" class="pp-display mt-1">Almond Cottage</h1><p class="pp-lead mt-2">One-bedroom cottage. Sleeps 3.</p><div class="pp-unit mt-4">',
    );
  });

  it('has the photos, then about, the facts and good to know, then the booking box', () => {
    expect(labelled(almond)).toEqual(['unit-title', 'about-title', 'facts-title', 'know-title', 'book-title']);
    expect(almond.indexOf('class="pp-gallery pp-gallery-3"')).toBeGreaterThan(-1);
    expect(almond.indexOf('class="pp-gallery pp-gallery-3"')).toBeLessThan(almond.indexOf('id="about-title"'));
    expect(almond).toContain(
      '<p class="pp-muted mt-2 text-sm">The photos show the porch, the sitting room and the outside of the cottage.</p><section class="pp-unit-part" aria-labelledby="about-title"><h2 id="about-title" class="pp-title">About Almond Cottage</h2><div class="pp-prose mt-3"><p>',
    );
  });

  it('gives the facts of the place and the two that are the same everywhere', () => {
    const facts = /<h2 id="facts-title" class="pp-title-sm">The facts<\/h2><dl class="pp-facts mt-3">(.*?)<\/dl>/.exec(almond)?.[1] ?? '';
    expect(count(facts, '<dt>')).toBe(9);
    expect(facts.startsWith('<div><dt>Sleeps</dt><dd>3</dd></div><div><dt>Beds</dt><dd>1 queen bed and 1 single daybed</dd></div>')).toBe(true);
    expect(
      facts.endsWith(
        '<div><dt>Check-in and check-out</dt><dd>From 3pm, out by 11am</dd></div><div><dt>Shared with other guests</dt><dd>The pool, the garden and the long table</dd></div>',
      ),
    ).toBe(true);
  });

  it('labels the rules as sample policies and links to all of them', () => {
    expect(almond).toContain(
      '<h2 id="know-title" class="pp-title-sm">Good to know</h2><p class="mt-2"><span class="pp-tag">Sample policies</span></p><ul class="pp-bullets mt-3"><li>The shortest stay is 2 nights.</li>',
    );
    expect(almond).toContain('<p class="mt-2"><a class="pp-go" href="/rates/">Every rate and policy</a></p>');
  });

  it('links a place that has a twin to the other one, and a place that has none to nothing', () => {
    expect(garden).toContain('<p class="mt-3"><a class="pp-go" href="/stay/garden-2/">See Garden Room 2</a></p></div><div class="pp-unit-side">');
    expect(almond).not.toMatch(/See (Garden|Sea View|Petrel)/);
    expect(almond).toContain('</section></div><div class="pp-unit-side">');
  });

  it('has the plain booking box beside the text, with the message button under it for phones', () => {
    expect(almond).toContain(
      '<div class="pp-unit-side"><section class="pp-box" id="book" aria-labelledby="book-title" data-plan="" data-stay-box="" data-unit="almond">',
    );
    expect(almond).toContain('</section><div class="pp-chat-flow"><details class="pp-chat">');
    expect(count(almond, '<details class="pp-chat">')).toBe(2);
    expect(almond).toContain(`<p class="pp-honest mt-3">${HONESTY_LINE}</p>`);
    expect(almond).toContain('(a sample number)');
  });

  it('has the booking bar in the dock, between the strip and the message button', () => {
    expect(almond).toContain(
      '</aside><div class="pp-bar" data-stay-bar=""><p><strong data-bar-main="">From $165 a night</strong><small data-bar-sub="">Example price</small></p>',
    );
    expect(almond).toContain('<a href="#book" class="pp-btn pp-btn-sm" data-bar-go="">See rates</a></div><details class="pp-chat">');
  });

  it('marks Stay as the current page in the menu', () => {
    expect(almond).toContain('<a class="pp-nav-link" aria-current="page" href="/stay/">Stay</a>');
  });

  it.each(UNITS.map((home) => [home.id, home.name] as const))('%s: its own name, gallery and booking box', async (id, name) => {
    const page = await unitPage(id);
    const info = UNIT_INFO.find((each) => each.id === id);
    expect(page).toContain(`<h1 id="unit-title" class="pp-display mt-1">${name}</h1>`);
    expect(page).toContain(`class="pp-gallery pp-gallery-${info?.gallery.length}"`);
    expect(page).toContain(`data-stay-box="" data-unit="${id}"`);
    expect(page).toContain(`<h2 id="about-title" class="pp-title">About ${name}</h2>`);
  });
});

describe('the 404 page', () => {
  const page = html(<NotFound />);

  it('is a whole document of its own, with the plain body class', () => {
    expect(page.startsWith('<html lang="en"><head>')).toBe(true);
    expect(page).toContain('<body class="pp"><a href="#main" class="pp-skip">Skip to content</a>');
  });

  it('says there is no page here and offers the way home and the places to stay', () => {
    expect(count(page, '<h1')).toBe(1);
    expect(page).toContain('<h1 id="lost-title" class="pp-display">Page not found</h1>');
    expect(page).toContain('<p class="pp-lead mt-3">There is no page at this address.</p>');
    expect(page).toContain('<a class="pp-btn" href="/">Go to the home page</a>');
    expect(page).toContain('<a class="pp-go" href="/stay/">See the places to stay</a>');
  });

  it('keeps the sample labels and stays out of search engines', () => {
    expect(page).toContain(`<span class="sample-strip-more">${STRIP}</span>`);
    expect(words(page)).toContain(FOOTER);
    expect(notFoundMeta.title).toBe('Page not found | Petrel Point Cottages');
    expect(notFoundMeta.robots).toEqual({ index: false });
    expect(String(notFoundMeta.description).endsWith(SAMPLE_LINE)).toBe(true);
  });
});
