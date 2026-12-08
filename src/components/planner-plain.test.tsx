import { describe, expect, it } from 'vitest';
import { BookingBox } from './BookingBox';
import { Gallery } from './Gallery';
import { StayBar } from './StayBar';
import { StayFinder } from './StayFinder';
import { UNITS, unit, type Unit } from '@/lib/booking';
import { photoSet } from '@/lib/photos';
import { HONESTY_LINE, PHOTOS, unitInfo } from '@/lib/site';
import { count, html, tags, words } from '@/test/render';

// The plain versions: what each part of the planner is before any script
// runs. The planner itself (calendar, guests, price, confirmation) is a
// later slice and builds on this markup.

const home = (id: string): Unit => {
  const found = unit(id);
  if (!found) throw new Error(`no place called ${id}`);
  return found;
};

describe('BookingBox, plain', () => {
  const box = html(<BookingBox home={home('almond')} />);

  it('is the section the booking bar links to, marked for the planner by place', () => {
    expect(box.startsWith('<section class="pp-box" id="book" aria-labelledby="book-title" data-plan="" data-stay-box="" data-unit="almond">')).toBe(true);
    expect(box).toContain('<h2 id="book-title" class="pp-subtitle"><span data-plain-only="">Rates for Almond Cottage</span></h2>');
    expect(box).not.toContain('data-enhanced=');
  });

  it('gives the lowest rate and says the prices are examples', () => {
    expect(box).toContain('<p class="pp-box-price mt-2">$165 <small>a night, or more in high season</small></p>');
    expect(box).toContain('<p class="mt-1"><span class="pp-tag">Example prices</span></p>');
  });

  it('lists the rates, the fees and the rules of a stay in plain text', () => {
    const rows = /<dl class="pp-box-rows mt-3">(.*?)<\/dl>/.exec(box)?.[1] ?? '';
    expect(words(rows)).toBe(
      'Low season 15 April to 14 December $165 a night High season 15 December to 14 April $215 a night Cleaning fee Once per stay $60 Sample tax (10%) Added to the total Shortest stay 2 nights',
    );
    expect(count(rows, '<dt>')).toBe(5);
    expect(rows).toContain('<div><dt>Low season<small>15 April to 14 December</small></dt><dd>$165 a night</dd></div>');
    expect(box).toContain('<p class="mt-3"><span class="pp-sun">Book direct: 10% off</span></p>');
    expect(box).toContain('<p class="pp-muted mt-1 text-sm">The saving comes off every night. The cleaning fee is charged once per stay, however long you stay.</p>');
  });

  it('has the form, switched off in the markup, with a note that says why', () => {
    expect(box).toContain('<form class="pp-form mt-3" data-stay-form="" method="get">');
    expect(box).toContain('<h3 class="pp-label">Your details</h3>');
    expect(box).toContain('<label for="pp-name">Your name</label><input class="pp-input" id="pp-name" type="text" autoComplete="name" required="" aria-describedby="pp-name-error"/>');
    expect(box).toContain('<p class="pp-error" id="pp-name-error" data-error-for="pp-name"></p>');
    expect(box).toContain(
      '<label for="pp-email">Email</label><input class="pp-input" id="pp-email" type="email" autoComplete="email" inputMode="email" required="" aria-describedby="pp-email-error"/>',
    );
    expect(box).toContain('<p class="pp-error" id="pp-email-error" data-error-for="pp-email"></p>');
    expect(box).toContain('<button type="submit" class="pp-btn pp-btn-wide" data-form-submit="" disabled="">Send booking request</button>');
    expect(box).toContain('<span data-form-off="">This form needs JavaScript, so its button is switched off. It sends nothing.</span>');
  });

  it('gives the fields no name, so even a browser that sent the form would send nothing', () => {
    for (const input of tags(box, 'input')) expect(input).not.toMatch(/\sname=/);
    expect(box).not.toMatch(/method="post"|action=/i);
  });

  it('carries the honesty line, word for word', () => {
    expect(HONESTY_LINE).toBe('Sample booking. On your site this connects to the booking engine you choose. We never handle cards.');
    expect(box).toContain(`<p class="pp-honest mt-3">${HONESTY_LINE}</p>`);
  });

  it('says the phone number is a sample, and links to every rate and policy', () => {
    expect(box).toContain('<p class="mt-2 text-sm">Questions about dates? Call <a href="tel:+18765550167" class="pp-link">(876) 555-0167</a> (a sample number).</p>');
    expect(box).toContain('<p><a class="pp-go" href="/rates/">Rates and policies</a></p>');
  });

  it('ends with the line that is read out, in the box from the start and empty, so words put in it later are spoken', () => {
    expect(box.endsWith('<p class="pp-sr" role="status" aria-live="polite" data-live=""></p></section>')).toBe(true);
  });

  it('shows nothing that needs the planner', () => {
    expect(box).not.toMatch(/data-enhanced-only|data-cal|data-guests|data-price|data-done|Your request is in/);
  });

  it.each(UNITS.map((each) => [each.id, each] as const))('%s: names the place, its own lowest rate and its own cleaning fee', (id, each) => {
    const own = html(<BookingBox home={each} />);
    const dollars = (cents: number): string => `$${cents / 100}`;
    expect(own).toContain(`data-unit="${id}"`);
    expect(own).toContain(`Rates for ${each.name}`);
    expect(own).toContain(`<p class="pp-box-price mt-2">${dollars(Math.min(each.rate.low, each.rate.high))} <small>`);
    expect(own).toContain(`<dd>${dollars(each.rate.low)} a night</dd>`);
    expect(own).toContain(`<dd>${dollars(each.rate.high)} a night</dd>`);
    expect(own).toContain(`<small>Once per stay</small></dt><dd>${dollars(each.cleaning)}</dd>`);
    expect(count(own, 'id="book"')).toBe(1);
  });
});

describe('StayBar, plain', () => {
  it('gives the lowest rate, says it is an example, and leads to the booking box', () => {
    expect(html(<StayBar home={home('garden-1')} />)).toBe(
      '<div class="pp-bar" data-stay-bar=""><p><strong data-bar-main="">From $95 a night</strong><small data-bar-sub="">Example price</small></p><a href="#book" class="pp-btn pp-btn-sm" data-bar-go="">See rates</a></div>',
    );
  });

  it('uses the lower of the two rates, whichever season it is in', () => {
    const upsideDown: Unit = { ...home('almond'), rate: { low: 30_000, high: 21_500 } };
    expect(html(<StayBar home={upsideDown} />)).toContain('From $215 a night');
  });
});

describe('StayFinder, plain', () => {
  const finder = html(<StayFinder headingId="quick-title" />);

  it('is a list of places to start with, under the heading the section is named by', () => {
    expect(finder.startsWith('<div class="pp-quick" data-plan="" data-stay-finder=""><div><h2 id="quick-title" class="pp-title"><span data-plain-only="">Start with a place</span></h2>')).toBe(true);
    expect(finder).toContain('<p class="pp-muted mt-2" data-plain-only="">Pick one to see its photos and its rates. The shortest stay is 2 nights.</p>');
    expect(finder).toContain('<p class="mt-2"><span class="pp-tag">Example prices</span></p>');
  });

  it('links to all six places, each with its lowest rate', () => {
    const list = /<ul class="pp-quick-list">(.*)<\/ul>/.exec(finder)?.[1] ?? '';
    expect(tags(list, 'a')).toEqual(UNITS.map((each) => `<a class="pp-quick-item" data-unit="${each.id}" href="/stay/${each.id}/">`));
    expect(words(list)).toBe('Garden Room 1 From $95 Garden Room 2 From $95 Sea View Studio 1 From $135 Sea View Studio 2 From $135 Almond Cottage From $165 Petrel House From $260');
    expect(list).toContain('<span>Almond Cottage</span><span data-unit-text="">From $165</span>');
  });

  it('keeps the line that is read out in the page from the start, empty', () => {
    expect(finder).toContain('<p class="pp-notice mt-3" id="pf-status" role="status" aria-live="polite" data-finder-status=""></p>');
  });

  it('shows no date field or guest count, which need the planner', () => {
    expect(finder).not.toMatch(/<input|type="date"|data-enhanced-only|data-guests/);
  });

  it('is left out altogether where the page lists every place itself', () => {
    expect(html(<StayFinder headingId="finder-title" scriptOnly />)).toBe('');
  });
});

describe('Gallery, plain', () => {
  const info = unitInfo('garden-1');
  if (!info) throw new Error('no garden-1');
  const gallery = html(<Gallery name="Garden Room 1" shots={info.gallery} />);

  it('is a grid named by how many photos it has', () => {
    expect(count(gallery, '<div class="pp-gallery pp-gallery-4">')).toBe(1);
    const almond = unitInfo('almond');
    expect(html(<Gallery name="Almond Cottage" shots={almond?.gallery ?? []} />)).toContain('<div class="pp-gallery pp-gallery-3">');
  });

  it('makes every photo a link to its big file, so it opens with no script', () => {
    const links = tags(gallery, 'a');
    expect(links).toHaveLength(4);
    for (const [index, shot] of info.gallery.entries()) {
      const big = photoSet(shot.photo);
      expect(links[index]).toBe(
        `<a class="pp-shot" href="${big.src}" data-shot="" data-space="${shot.space}" data-alt="${PHOTOS[shot.photo].alt}" data-width="${big.width}" data-height="${big.height}">`,
      );
    }
  });

  it('names each photo by the space it shows', () => {
    expect([...gallery.matchAll(/<span class="pp-shot-space">([^<]*)<\/span>/g)].map((found) => found[1])).toEqual(['Bedroom', 'Daybed by the garden door', 'Bedside', 'Garden doors']);
  });

  it('loads the first photo straight away and the rest when they are near', () => {
    const imgs = tags(gallery, 'img');
    expect(imgs).toHaveLength(4);
    expect(imgs[0]).toContain('loading="eager"');
    expect(imgs[0]).toContain('fetchPriority="high"');
    for (const img of imgs.slice(1)) expect(img).toContain('loading="lazy"');
    for (const img of imgs) expect(img).toMatch(/-800\.[0-9a-f]{8}\.webp 800w" sizes=/);
  });

  it('gives each slot the sizes of its place in the grid', () => {
    const sizes = (text: string): string[] => tags(text, 'img').map((img) => /sizes="([^"]*)"/.exec(img)?.[1] ?? '');
    const first = '(min-width: 76rem) 36rem, (min-width: 52rem) 50vw, 100vw';
    const wide = '(min-width: 76rem) 36rem, 50vw';
    const small = '(min-width: 76rem) 18rem, (min-width: 52rem) 25vw, 50vw';
    expect(sizes(gallery)).toEqual([first, wide, small, small]);
    const three = unitInfo('petrel-house');
    expect(sizes(html(<Gallery name="Petrel House" shots={three?.gallery ?? []} />))).toEqual([first, wide, wide]);
  });

  it('has no viewer yet: that comes with the planner', () => {
    expect(gallery).not.toMatch(/<dialog|data-viewer/);
  });
});
