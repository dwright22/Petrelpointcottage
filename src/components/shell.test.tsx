import { describe, expect, it } from 'vitest';
import { Chat } from './Chat';
import { Footer } from './Footer';
import { Header } from './Header';
import { Photo } from './Photo';
import { SampleStrip } from './SampleStrip';
import { Shell } from './Shell';
import { SiteMap } from './SiteMap';
import { photoSet } from '@/lib/photos';
import { BOOK_CALL_URL, PHOTOS } from '@/lib/site';
import { count, html, tags, words } from '@/test/render';

describe('SampleStrip', () => {
  const strip = html(<SampleStrip />);

  it('is the Paceline label, named for screen readers', () => {
    expect(strip.startsWith('<aside class="sample-strip on-dark" aria-label="About this sample site">')).toBe(true);
    expect(strip).toContain('<div class="pp-wrap sample-strip-row">');
  });

  it('says whose sample this is and that the business is made up', () => {
    expect(words(strip)).toBe('Sample site by Paceline Studio . Petrel Point Cottages is a made-up business. Book a free call');
    expect(strip).toContain('</a>. <span class="sample-strip-more">Petrel Point Cottages is a made-up business.</span>');
  });

  it('links to the studio by its whole address, since this site is not part of it', () => {
    expect(strip).toContain('<a href="https://pacelinestudio.com/#work">Paceline Studio</a>');
  });

  it('has "Book a free call" as a plain link to the booking page, with nothing embedded', () => {
    expect(BOOK_CALL_URL).toBe('https://cal.com/damion-wright-kwvict/30min');
    expect(strip).toContain(`<a href="${BOOK_CALL_URL}" class="btn btn-cream btn-sm">Book a free call</a>`);
    expect(strip).not.toMatch(/data-book-call|data-cal|<script|<iframe|<button/);
    expect(count(strip, '<a ')).toBe(2);
  });
});

describe('Chat', () => {
  const chat = html(<Chat />);

  it('is a details element, so it opens and shuts with no script', () => {
    expect(chat.startsWith('<details class="pp-chat"><summary>')).toBe(true);
    expect(chat).toContain('<span class="pp-chat-word">Message us</span></summary>');
    expect(chat).toContain('<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M4 5h16v11H10l-5 4v-4H4z"></path><path d="M8 9h8M8 12h5"></path></svg>');
  });

  it('says it is a sample button that sends nothing', () => {
    expect(chat).toContain('<div class="pp-chat-note">');
    expect(words(chat)).toBe(
      "Message us Sample button. On a real site this opens WhatsApp with the owner's number, so a guest can ask a question before booking. Here it sends nothing. The sample phone number is (876) 555-0167.",
    );
    expect(chat).toContain('<strong>Sample button.</strong> On a real site');
  });

  it('links nowhere and names no chat service address', () => {
    expect(chat).not.toMatch(/<a\b|href=|wa\.me|whatsapp\.com/);
  });
});

describe('Header', () => {
  const header = html(<Header />);

  it('has the logo as a link home, read out as "Petrel Point Cottages, Port Maren, home"', () => {
    expect(header.startsWith('<header class="pp-header"><div class="pp-wrap pp-header-row"><a class="pp-logo" href="/">')).toBe(true);
    expect(header).toContain('<span>Petrel Point<small>Cottages, Port Maren</small></span><span class="pp-sr">, home</span></a>');
    expect(header).toContain('<circle class="pp-mark-sun" cx="20" cy="20" r="20"></circle><path class="pp-mark-bird" d="M8 19c4-5 8-5 12 0c4-5 8-5 12 0"></path><path class="pp-mark-sea" d="M11 28h18"></path>');
  });

  it('has the menu: three pages, the phone number and "Check dates", in that order', () => {
    const nav = /<nav aria-label="Main" class="pp-nav">(.*)<\/nav>/.exec(header)?.[1] ?? '';
    expect(tags(nav, 'a')).toEqual([
      '<a class="pp-nav-link" href="/stay/">',
      '<a class="pp-nav-link" href="/rates/">',
      '<a class="pp-nav-link" href="/location/">',
      '<a href="tel:+18765550167" class="pp-nav-link pp-nav-phone">',
      '<a class="pp-btn pp-btn-sm pp-nav-book" href="/stay/">',
    ]);
    expect(words(nav)).toBe('Stay Rates Location (876) 555-0167 Check dates');
  });

  it('marks no page as the current one unless told', () => {
    expect(header).not.toContain('aria-current');
  });

  it.each([
    ['stay', '/stay/'],
    ['rates', '/rates/'],
    ['location', '/location/'],
  ] as const)('marks %s as the current page, and only that link', (current, href) => {
    const marked = html(<Header current={current} />);
    expect(count(marked, 'aria-current="page"')).toBe(1);
    expect(marked).toContain(`<a class="pp-nav-link" aria-current="page" href="${href}">`);
  });
});

describe('Footer', () => {
  const footer = html(<Footer />);

  it('is on the dark band, laid out in four parts', () => {
    expect(footer.startsWith('<footer class="pp-footer on-dark"><div class="pp-wrap grid gap-5 pt-8 md:grid-cols-2 lg:grid-cols-4">')).toBe(true);
    expect(tags(footer, 'h2')).toHaveLength(3);
    expect(words(footer)).toContain('Find us Point Road, Port Maren 35 minutes from Maren Bay International (876) 555-0167');
    expect(words(footer)).toContain("Your stay Check-in from 3pm Check-out by 11am Dinner at Saltwind Table , 10 minutes' walk");
  });

  it('carries the name, the six places and the book direct saving', () => {
    expect(footer).toContain('<p class="pp-footer-name">Petrel Point Cottages</p>');
    expect(footer).toContain('<p class="pp-muted mt-2">Six places to stay on the point at Port Maren.</p>');
    expect(footer).toContain('<p class="mt-2"><span class="pp-sun">Book direct: 10% off</span></p>');
  });

  it('lists the pages, with the rates page by its full name', () => {
    const nav = /<nav aria-label="Footer">(.*)<\/nav>/.exec(footer)?.[1] ?? '';
    expect(tags(nav, 'a')).toEqual([
      '<a class="pp-link" href="/">',
      '<a class="pp-link" href="/stay/">',
      '<a class="pp-link" href="/rates/">',
      '<a class="pp-link" href="/location/">',
    ]);
    expect(words(nav)).toBe('Pages Home Stay Rates and policies Location');
  });

  it('links to Saltwind Table on the studio site by its whole address, and to the phone', () => {
    expect(footer).toContain('<a href="https://pacelinestudio.com/samples/saltwind-table/" class="pp-link">Saltwind Table</a>');
    expect(footer).toContain('<a href="tel:+18765550167" class="pp-link pp-footer-tel">(876) 555-0167</a>');
  });

  it('says plainly that the business is made up and no booking is taken', () => {
    expect(footer).toContain(
      '<p class="pp-muted text-xs md:col-span-2 lg:col-span-4">Petrel Point Cottages is a made-up business. The places to stay, prices, policies, reviews, address and phone number are samples, and no booking is taken here.</p>',
    );
  });
});

describe('Photo', () => {
  it('is one img with every cut, the size of the whole photo and its description', () => {
    const set = photoSet('table', 1200);
    expect(html(<Photo id="table" sizes="100vw" upTo={1200} />)).toBe(
      `<img class="pp-photo" src="${set.src}" srcSet="${set.srcset}" sizes="100vw" width="1600" height="1067" alt="${PHOTOS.table.alt}" loading="lazy" decoding="async"/>`,
    );
  });

  it('waits to load unless it is the photo at the top of a page', () => {
    expect(html(<Photo id="pool" sizes="50vw" />)).toContain('loading="lazy"');
    expect(html(<Photo id="pool" sizes="50vw" />)).not.toContain('fetchPriority');
    const eager = html(<Photo id="pool" sizes="50vw" eager />);
    expect(eager).toContain('loading="eager"');
    expect(eager).toContain('fetchPriority="high"');
  });

  it('asks for cuts up to 1200 unless a slot says otherwise', () => {
    expect(html(<Photo id="hero" sizes="100vw" />)).toContain(`src="${photoSet('hero', 1200).src}"`);
    expect(html(<Photo id="lounge" sizes="22vw" upTo={480} />)).toContain(`srcSet="${photoSet('lounge', 480).srcset}"`);
    expect(html(<Photo id="sea" sizes="100vw" upTo={1600} />)).toContain(`src="${photoSet('sea', 1600).src}"`);
  });

  it('takes other words in place of the usual description', () => {
    expect(html(<Photo id="pool" sizes="50vw" alt="" />)).toContain(' alt="" ');
    expect(html(<Photo id="pool" sizes="50vw" alt="The pool." />)).toContain(' alt="The pool." ');
  });

  it('fails the build for a slot wider than the photo was cut', () => {
    expect(() => html(<Photo id="path" sizes="100vw" />)).toThrow(/path.*800/);
  });

  it.each(Object.keys(PHOTOS) as (keyof typeof PHOTOS)[])('%s has words for people who cannot see it', (id) => {
    const upTo = id === 'path' || id === 'lounge' ? 480 : 800;
    expect(html(<Photo id={id} sizes="100vw" upTo={upTo} />)).toContain(` alt="${PHOTOS[id].alt.replaceAll("'", '&#x27;')}" `);
    expect(PHOTOS[id].alt.length).toBeGreaterThan(20);
  });
});

describe('SiteMap', () => {
  const map = html(<SiteMap />);

  it('is one drawing with a name and a description, and no outside file', () => {
    expect(map.startsWith('<figure class="pp-map"><svg viewBox="0 80 640 360" role="img" aria-labelledby="map-title map-desc">')).toBe(true);
    expect(map).toContain('<title id="map-title">Map of Port Maren and Petrel Point</title>');
    expect(words(/<desc id="map-desc">(.*)<\/desc>/.exec(map)?.[1] ?? '')).toBe(
      'The Coast Road runs east from Maren Bay International along Maren Bay to the harbour at Port Maren. Point Road goes south from the harbour to Petrel Point Cottages, on the headland. Saltwind Table is on the harbour, and Almond Bay is the cove on the east side of the point.',
    );
    expect(map).not.toMatch(/href=|url\(|<image|<img|style=/);
  });

  it('numbers five places, with this one marked as home', () => {
    expect(tags(map, 'circle')).toEqual([
      '<circle class="pp-map-pin" cx="70" cy="212" r="17">',
      '<circle class="pp-map-pin" cx="455" cy="204" r="17">',
      '<circle class="pp-map-pin" cx="404" cy="236" r="17">',
      '<circle class="pp-map-pin-home" cx="534" cy="280" r="20">',
      '<circle class="pp-map-pin" cx="608" cy="266" r="17">',
    ]);
    expect([...map.matchAll(/<text class="pp-map-num[^"]*"[^>]*>(\d)<\/text>/g)].map((found) => found[1])).toEqual(['1', '2', '3', '4', '5']);
    expect(map).toContain('<text class="pp-map-num pp-map-num-home" x="534" y="288">4</text>');
  });

  it('draws the sea, the land, the road and the walk, and names the bay and the town', () => {
    expect(map).toContain('<rect class="pp-map-sea" y="80" width="640" height="360"></rect>');
    expect(map).toContain('<path class="pp-map-land" d="M-4 -4H644V170C600 180 590 230 575 290C568 330 540 350 520 320C505 295 500 250 470 235C430 215 380 250 330 262C270 276 210 250 160 262C100 276 50 300 -4 290Z"></path>');
    expect(map).toContain('<path class="pp-map-wave" d="M90 340q14-10 28 0t28 0M250 372q14-10 28 0t28 0M400 318q14-10 28 0t28 0M560 392q14-10 28 0t28 0"></path>');
    expect(map).toContain('<path class="pp-map-road" d="M70 212C150 196 230 214 300 220C355 225 405 200 455 204C492 212 512 240 532 272"></path>');
    expect(map).toContain('<path class="pp-map-walk" d="M540 276C560 262 580 262 602 264"></path>');
    expect(map).toContain('<text class="pp-map-word pp-map-word-sea" x="216" y="322">MAREN BAY</text>');
    expect(map).toContain('<text class="pp-map-word" x="360" y="150">PORT MAREN</text>');
    expect(map).toContain('<path class="pp-map-north" d="M40 404V364M30 376l10-12l10 12"></path>');
    expect(map).toContain('<text class="pp-map-word pp-map-word-sea" x="33" y="428">N</text>');
  });
});

describe('Shell', () => {
  const page = html(
    <Shell current="rates">
      <h1>Rates</h1>
    </Shell>,
  );

  it('starts with the skip link, which goes to the main part of the page', () => {
    expect(page.startsWith('<a href="#main" class="pp-skip">Skip to content</a>')).toBe(true);
    expect(page).toContain('<main id="main" tabindex="-1"><h1>Rates</h1></main>');
  });

  it('puts the parts in order: skip link, dock, header, main, footer', () => {
    const order = ['class="pp-skip"', 'class="pp-dock"', 'class="pp-header"', '<main id="main"', 'class="pp-footer on-dark"'].map((part) => page.indexOf(part));
    expect(order.every((at) => at >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });

  it('keeps everything fixed to the bottom of the window in one dock: the strip, then the message button', () => {
    expect(page).toContain('<div class="pp-dock"><aside class="sample-strip on-dark"');
    expect(page).toContain('</aside><details class="pp-chat">');
    expect(page).toContain('</details></div><header class="pp-header">');
  });

  it('puts a booking bar between the strip and the message button on a page that has one', () => {
    const withBar = html(
      <Shell bar={<div className="pp-bar">From $95</div>}>
        <h1>Garden Room 1</h1>
      </Shell>,
    );
    expect(withBar).toContain('</aside><div class="pp-bar">From $95</div><details class="pp-chat">');
  });

  it('passes the current page to the menu', () => {
    expect(page).toContain('<a class="pp-nav-link" aria-current="page" href="/rates/">');
    expect(html(<Shell>x</Shell>)).not.toContain('aria-current');
  });

  it('has one main part, one header and one footer, and leaves the h1 to the page', () => {
    for (const part of ['<main', '<header', '<footer']) expect(count(page, part)).toBe(1);
    expect(count(html(<Shell>x</Shell>), '<h1')).toBe(0);
  });
});
