/**
 * Petrel Point Cottages, the guesthouse sample site. Everything here is made
 * up: the business, the island, the town, the airport, the phone number, the
 * places to stay, the policies and the reviews. The rates and the rules of a
 * stay live in ./booking, so the pages and the planner can never disagree.
 */
import { BASE, DIRECT_PERCENT, MIN_NIGHTS, UNITS, moneyLabel, priceStay, unit, type Quote, type Unit } from './booking';

export { BASE };

export const BUSINESS = {
  name: 'Petrel Point Cottages',
  short: 'Petrel Point',
  tagline: 'Cottages, Port Maren',
  town: 'Port Maren',
  street: 'Point Road',
  phone: '(876) 555-0167',
  phoneHref: 'tel:+18765550167',
  checkIn: '3pm',
  checkOut: '11am',
} as const;

/** The line beside every booking box. The words were agreed with Damion; do not reword them. */
export const HONESTY_LINE = 'Sample booking. On your site this connects to the booking engine you choose. We never handle cards.';

/** The studio's own site. This site is not part of it, so every link to it is a whole address. */
export const STUDIO_URL = 'https://pacelinestudio.com';

export const SALTWIND_HREF = `${STUDIO_URL}/samples/saltwind-table/`;

/* ---------- Pages and the menu ---------- */

export const STAY_PATH = `${BASE}/stay/`;
export const RATES_PATH = `${BASE}/rates/`;
export const LOCATION_PATH = `${BASE}/location/`;

export function unitPath(id: string): string {
  return `${STAY_PATH}${id}/`;
}

/** Every page of the sample site, in menu order. */
export const PAGES: readonly string[] = [`${BASE}/`, STAY_PATH, ...UNITS.map((home) => unitPath(home.id)), RATES_PATH, LOCATION_PATH];

export type PageId = 'stay' | 'rates' | 'location';

export interface NavLink {
  id: PageId;
  href: string;
  label: string;
}

export const NAV: readonly NavLink[] = [
  { id: 'stay', href: STAY_PATH, label: 'Stay' },
  { id: 'rates', href: RATES_PATH, label: 'Rates' },
  { id: 'location', href: LOCATION_PATH, label: 'Location' },
];

/* ---------- Photos ---------- */

export interface PhotoInfo {
  /** What the photo shows, for people who cannot see it. */
  alt: string;
  /** The photo's page on Pexels. Every photo is by Ksu&Eli Studio. */
  pexels: string;
}

const pexels = (slug: string): string => `https://www.pexels.com/photo/${slug}/`;

export const PHOTOS = {
  hero: {
    alt: 'A long, low villa with a row of weathered French doors, woven loungers and glass lanterns beside the pool.',
    pexels: pexels('sun-loungers-near-the-swimming-pool-9116586'),
  },
  terrace: {
    alt: 'Woven loungers with pale blue cushions lined up along the terrace, under iron lantern brackets.',
    pexels: pexels('sun-loungers-near-the-swimming-pool-9116589'),
  },
  pool: {
    alt: 'A green tiled pool edged with palms and pink bougainvillea, with a wooden bench and loungers.',
    pexels: pexels('swimming-pool-area-surrounded-with-plants-9116768'),
  },
  table: {
    alt: 'A weathered wooden table with blue hydrangeas in a jug, set beside the pool.',
    pexels: pexels('vase-with-flowers-on-top-of-wooden-table-9116532'),
  },
  lounge: {
    alt: 'Woven outdoor sofas with linen cushions around a low table in dappled shade.',
    pexels: pexels('9116590'),
  },
  hammock: {
    alt: 'A woven rope hammock hung on a tiled veranda, with a rattan chair and palms behind.',
    pexels: pexels('hanging-woven-hammock-in-a-veranda-8681467'),
  },
  path: {
    alt: 'A boardwalk path with low lanterns on both sides, leading through tall bamboo.',
    pexels: pexels('9116491'),
  },
  balcony: {
    alt: 'A rattan rocking chair on a wooden balcony above the sea, seen through an open door.',
    pexels: pexels('wooden-chair-on-the-balcony-8681168'),
  },
  'garden-bed': {
    alt: 'A bed with red block-print cushions against a terracotta wall and a carved wooden headboard.',
    pexels: pexels('pillows-on-bed-9116681'),
  },
  'garden-bedside': {
    alt: 'A dark wooden cabinet under a glass pendant light, beside the corner of the bed.',
    pexels: pexels('9116680'),
  },
  'garden-doors': {
    alt: 'Glazed doors with open louvred shutters, looking out to the garden.',
    pexels: pexels('9116493'),
  },
  'garden-daybed': {
    alt: 'A wooden daybed with block-print cushions beside a French door, with bougainvillea outside.',
    pexels: pexels('wooden-day-bed-with-throw-pillows-9116684'),
  },
  'studio-living': {
    alt: 'A low chaise and a round wooden table in front of sheer curtains, with the sea through the open doors.',
    pexels: pexels('wooden-round-table-near-the-couch-8680782'),
  },
  'studio-bench': {
    alt: 'A slatted wooden bench with a monstera leaf in a glass vase, sheer curtains and the sea beyond.',
    pexels: pexels('a-glass-vase-with-green-leaf-beside-a-book-on-a-wooden-table-8680779'),
  },
  'studio-chaise': {
    alt: 'A chaise and a floor lamp in warm evening light, with the sea behind sheer curtains.',
    pexels: pexels('photo-of-lamp-near-a-sofa-8680790'),
  },
  'almond-cottage': {
    alt: 'A small cottage with a clay tile roof and a paned window, half hidden by palms and bamboo.',
    pexels: pexels('plants-and-trees-near-the-house-9116497'),
  },
  'almond-porch': {
    alt: 'Two wooden armchairs on a tiled porch under an open shuttered window.',
    pexels: pexels('9116494'),
  },
  'almond-living': {
    alt: 'A linen sofa and a crystal table lamp in a quiet sitting room with louvred doors.',
    pexels: pexels('9116507'),
  },
  'house-front': {
    alt: 'A house with a clay tile roof, paned windows and climbing vines, with the pool in front.',
    pexels: pexels('swimming-pool-in-front-of-a-house-9116598'),
  },
  'house-deck': {
    alt: 'A weathered dining table and chairs on a wooden deck outside tall glazed doors.',
    pexels: pexels('9116595'),
  },
  'house-living': {
    alt: 'A linen sofa under a large framed mirror on a checkered tile floor, with a glass lantern.',
    pexels: pexels('9116645'),
  },
  // The two below are 1600 by 900 crops of tall photos, warmed a little to sit beside the rest (README, "Fonts and photos").
  sea: {
    alt: 'Pale feather grass in front of open turquoise sea, under a soft, hazy sky.',
    pexels: pexels('8680937'),
  },
  way: {
    alt: 'A rope rail on wooden posts running down a grassy slope towards open sea.',
    pexels: pexels('8680941'),
  },
} as const satisfies Record<string, PhotoInfo>;

export type PhotoId = keyof typeof PHOTOS;

/* ---------- The places to stay ---------- */

/** One photo in a gallery, named by the space it shows. */
export interface Shot {
  photo: PhotoId;
  space: string;
}

export interface Fact {
  label: string;
  value: string;
}

/** The words and photos for one place to stay. Its name, rates and guest limit are in ./booking. */
export interface UnitInfo {
  id: string;
  /** "Garden room", "Sea view studio": what kind of place it is. */
  kind: string;
  /** One or two sentences for the cards. */
  summary: string;
  about: readonly string[];
  facts: readonly Fact[];
  gallery: readonly Shot[];
  /** Which spaces the photos show, said plainly, so nobody looks for a photo that is not there. */
  photoNote: string;
}

const sleeps = (id: string): Fact => ({ label: 'Sleeps', value: String(unit(id)?.sleeps ?? '') });
const COOLING: Fact = { label: 'Cooling', value: 'Air conditioning and a ceiling fan' };
const WIFI: Fact = { label: 'Wi-Fi', value: 'Included' };

const GARDEN_GALLERY: readonly Shot[] = [
  { photo: 'garden-bed', space: 'Bedroom' },
  { photo: 'garden-daybed', space: 'Daybed by the garden door' },
  { photo: 'garden-bedside', space: 'Bedside' },
  { photo: 'garden-doors', space: 'Garden doors' },
];
const GARDEN_NOTE = 'Garden Room 1 and Garden Room 2 are laid out the same way. The photos are of Garden Room 1.';
const gardenFacts = (id: string): readonly Fact[] => [
  sleeps(id),
  { label: 'Bed', value: '1 queen bed' },
  { label: 'Bathroom', value: 'Private, with a walk-in shower' },
  { label: 'Outlook', value: 'The garden' },
  { label: 'For a cup of tea', value: 'Kettle and a small fridge' },
  COOLING,
  WIFI,
];

const STUDIO_GALLERY: readonly Shot[] = [
  { photo: 'studio-living', space: 'Living area' },
  { photo: 'studio-bench', space: 'Doors to the sea' },
  { photo: 'studio-chaise', space: 'Chaise by the window' },
  { photo: 'balcony', space: 'Balcony' },
];
const STUDIO_NOTE = 'The two studios are laid out the same way. The photos show the living area and the balcony of Sea View Studio 1.';
const studioFacts = (id: string): readonly Fact[] => [
  sleeps(id),
  { label: 'Bed', value: '1 king bed' },
  { label: 'Bathroom', value: 'Private, with a walk-in shower' },
  { label: 'Outlook', value: 'The sea, from the room and the balcony' },
  { label: 'Kitchen', value: 'Kitchenette with a two-ring hob and a fridge' },
  COOLING,
  WIFI,
];

export const UNIT_INFO: readonly UnitInfo[] = [
  {
    id: 'garden-1',
    kind: 'Garden room',
    summary: 'A ground-floor room that opens straight onto the garden. Terracotta walls, a carved bed and doors you can leave open all day.',
    about: [
      'Garden Room 1 is the closest room to the pool. Step out of the doors and you are on the grass, twenty paces from the water.',
      'It suits one or two people who plan to be outside most of the day and want a cool, quiet room to come back to.',
    ],
    facts: gardenFacts('garden-1'),
    gallery: GARDEN_GALLERY,
    photoNote: GARDEN_NOTE,
  },
  {
    id: 'garden-2',
    kind: 'Garden room',
    summary: 'The quiet end of the garden, beside the hammock. The same room as Garden Room 1, a little further from the pool.',
    about: [
      'Garden Room 2 sits at the far end of the garden, next to the hammock veranda. It gets the morning sun and the least foot traffic.',
      'Book it with Garden Room 1 if two couples are travelling together. The rooms share a wall and nothing else.',
    ],
    facts: gardenFacts('garden-2'),
    gallery: GARDEN_GALLERY,
    photoNote: GARDEN_NOTE,
  },
  {
    id: 'studio-1',
    kind: 'Sea view studio',
    summary: 'One open room on the upper floor, with doors that fold back to the sea and a balcony with a rocking chair.',
    about: [
      'Sea View Studio 1 faces west, so the room turns gold an hour before sunset. Open the doors and you hear the water on the rocks below.',
      'There is a kitchenette for breakfast and a late snack. For dinner, the harbour is ten minutes down the hill.',
    ],
    facts: studioFacts('studio-1'),
    gallery: STUDIO_GALLERY,
    photoNote: STUDIO_NOTE,
  },
  {
    id: 'studio-2',
    kind: 'Sea view studio',
    summary: 'The second studio on the upper floor. The same sea, the same balcony, and the far end of the building to yourself.',
    about: [
      'Sea View Studio 2 is at the end of the upper floor, so nobody walks past your door. It has the same doors to the sea and the same balcony as Studio 1.',
      'Two couples can take both studios and share the long veranda between them.',
    ],
    facts: studioFacts('studio-2'),
    gallery: STUDIO_GALLERY,
    photoNote: STUDIO_NOTE,
  },
  {
    id: 'almond',
    kind: 'One-bedroom cottage',
    summary: 'A small cottage of your own under the almond tree, with a porch, a sitting room and a kitchen.',
    about: [
      'Almond Cottage stands on its own at the edge of the garden, behind a low fence. It has a bedroom, a sitting room with a daybed for a third guest, and a kitchen you can cook a proper meal in.',
      'The porch has two armchairs and catches the breeze off the point. Most guests have their coffee there.',
    ],
    facts: [
      sleeps('almond'),
      { label: 'Beds', value: '1 queen bed and 1 single daybed' },
      { label: 'Bathroom', value: 'Private, with a walk-in shower' },
      { label: 'Outlook', value: 'The garden, from your own porch' },
      { label: 'Kitchen', value: 'Full kitchen with a hob, an oven and a fridge' },
      COOLING,
      WIFI,
    ],
    gallery: [
      { photo: 'almond-porch', space: 'Porch' },
      { photo: 'almond-living', space: 'Sitting room' },
      { photo: 'almond-cottage', space: 'The cottage' },
    ],
    photoNote: 'The photos show the porch, the sitting room and the outside of the cottage.',
  },
  {
    id: 'petrel-house',
    kind: 'Two-bedroom house',
    summary: 'The main house, for a family or two couples. Two bedrooms, a living area and a deck with a table for six, beside the pool.',
    about: [
      'Petrel House is the old house the place is named for. It has two bedrooms, two bathrooms, a living area with a daybed for a fifth guest, and a full kitchen.',
      'The deck runs along the pool side of the house and has a dining table for six. The pool is shared with the other guests and is a few steps from your door.',
    ],
    facts: [
      sleeps('petrel-house'),
      { label: 'Beds', value: '1 king bed, 2 single beds and 1 single daybed' },
      { label: 'Bathrooms', value: '2, each with a walk-in shower' },
      { label: 'Outlook', value: 'The pool and the garden' },
      { label: 'Kitchen', value: 'Full kitchen with a hob, an oven and a large fridge' },
      COOLING,
      WIFI,
    ],
    gallery: [
      { photo: 'house-front', space: 'The house and the pool' },
      { photo: 'house-deck', space: 'Deck' },
      { photo: 'house-living', space: 'Living area' },
    ],
    photoNote: 'The photos show the outside of the house, the deck and the living area.',
  },
];

export function unitInfo(id: string): UnitInfo | undefined {
  return UNIT_INFO.find((info) => info.id === id);
}

/** "From $95 a night": the lowest example rate of a place, whichever season it falls in. */
export function fromLabel(home: Unit): string {
  return `From ${moneyLabel(Math.min(home.rate.low, home.rate.high))} a night`;
}

/* ---------- The rates table ---------- */

/** One line of the rates table: one place, or several with the same name and prices. */
export interface RateGroup {
  ids: string[];
  /** "Garden Room 1 and 2", "Almond Cottage" */
  label: string;
  sleeps: number;
  /** Example nightly rates and cleaning fee, in cents. */
  low: number;
  high: number;
  cleaning: number;
}

/** "Garden Room 1" is the stem "Garden Room" and the number "1". A name with no number has no stem. */
function numbered(name: string): { stem: string; number: string } | null {
  const match = /^(.+) (\d+)$/.exec(name);
  return match && match[1] && match[2] ? { stem: match[1], number: match[2] } : null;
}

/**
 * The places to stay, with numbered places of the same kind on one line when
 * they sleep the same number and cost the same ("Garden Room 1 and 2"). The
 * order is the order of the list.
 */
export function rateGroups(homes: readonly Unit[] = UNITS): RateGroup[] {
  const groups: (RateGroup & { stem: string | null; numbers: string[] })[] = [];
  for (const home of homes) {
    const name = numbered(home.name);
    const match = name
      ? groups.find(
          (group) =>
            group.stem === name.stem &&
            group.sleeps === home.sleeps &&
            group.low === home.rate.low &&
            group.high === home.rate.high &&
            group.cleaning === home.cleaning,
        )
      : undefined;
    if (match && name) {
      match.ids.push(home.id);
      match.numbers.push(name.number);
      match.label = `${name.stem} ${match.numbers.slice(0, -1).join(', ')} and ${match.numbers[match.numbers.length - 1]}`;
    } else {
      groups.push({
        ids: [home.id],
        label: home.name,
        sleeps: home.sleeps,
        low: home.rate.low,
        high: home.rate.high,
        cleaning: home.cleaning,
        stem: name ? name.stem : null,
        numbers: name ? [name.number] : [],
      });
    }
  }
  return groups.map(({ ids, label, sleeps: guests, low, high, cleaning }) => ({ ids, label, sleeps: guests, low, high, cleaning }));
}

/* ---------- A worked example ---------- */

/** Five nights across the change of season on 15 April, so the example shows both rates. */
export const EXAMPLE_STAY = { unit: 'almond', checkIn: '2027-04-12', checkOut: '2027-04-17' } as const;

/** The example stay, priced by the planner's own sums. */
export function exampleQuote(): Quote {
  const home = unit(EXAMPLE_STAY.unit);
  if (!home) throw new Error(`The example stay names a place that is not on the list: ${EXAMPLE_STAY.unit}`);
  return priceStay(home, EXAMPLE_STAY.checkIn, EXAMPLE_STAY.checkOut);
}

/* ---------- Reviews, questions, policies ---------- */

export const REVIEWS_LABEL = 'Sample reviews';

export interface Review {
  quote: string;
  name: string;
  /** Where they stayed, and for how long. */
  stayed: string;
}

export const REVIEWS: readonly Review[] = [
  {
    quote: 'I booked on my phone in the departure lounge. The nights, the cleaning fee and the tax were all on one screen, and that was the price I paid.',
    name: 'Renee T.',
    stayed: 'Sea View Studio 1, four nights',
  },
  {
    quote: 'Coffee on the porch at six with nobody else awake. The cottage was spotless, and dinner was a ten minute walk down the hill.',
    name: 'Marcus B.',
    stayed: 'Almond Cottage, a week',
  },
  {
    quote: 'Five of us fitted easily. The children were in the pool before the bags were inside.',
    name: 'Dana W.',
    stayed: 'Petrel House, five nights',
  },
];

/** The one line under the name at the top of the home page. */
export const HERO_LINE = 'Six quiet places to stay around one pool.';

/** A part of the home page told with a photo: a short name and a line or two. */
export interface Chapter {
  id: string;
  title: string;
  text: string;
  photo: PhotoId;
}

export const CHAPTERS: readonly [Chapter, Chapter, Chapter] = [
  {
    id: 'pool',
    title: 'The pool',
    text: 'The loungers, the long table and the garden sofas are for every guest. Nobody books them.',
    photo: 'table',
  },
  {
    id: 'sea',
    title: 'The sea',
    text: 'Open water on three sides of the point. Almond Bay is five minutes down the garden path.',
    photo: 'sea',
  },
  {
    id: 'way',
    title: 'The way in',
    text: 'Point Road ends at our white gate, five minutes from the harbour. Inside, a rope rail runs down the grass to the sea.',
    photo: 'way',
  },
];

export const PROMISES: readonly { title: string; text: string }[] = [
  { title: 'The whole price first', text: 'Nights, cleaning and tax are added up before you book. Nothing is added at the door.' },
  { title: 'A person answers', text: 'Message or call and the owner replies, usually within the hour.' },
  { title: 'Walk to dinner', text: 'The harbour and its restaurants are ten minutes down the hill. You do not need a car at night.' },
];

export interface Question {
  question: string;
  answer: string;
}

export const FAQ: readonly Question[] = [
  {
    question: 'What time are check-in and check-out?',
    answer: `Check-in is from ${BUSINESS.checkIn} and check-out is by ${BUSINESS.checkOut}. Tell us your flight times and we will hold your bags if you land early or leave late.`,
  },
  { question: 'Is there a minimum stay?', answer: `Yes. The shortest stay is ${MIN_NIGHTS} nights, all year.` },
  {
    question: 'What does booking direct save me?',
    answer: `Booking on this site takes ${DIRECT_PERCENT}% off the nightly rate. The saving is its own line in the price, so you can see it.`,
  },
  {
    question: 'Are children welcome?',
    answer: 'Yes. Almond Cottage and Petrel House have room for them. The pool has no lifeguard, so children need an adult with them.',
  },
  { question: 'Is there parking?', answer: 'Yes. Parking is free, inside the gate, with one space for each booking.' },
  {
    question: 'Can you collect us from the airport?',
    answer: 'Yes. Ask when you book and a driver will meet you at Maren Bay International. The example price is $45 each way for up to four people.',
  },
  {
    question: 'Is breakfast included?',
    answer: 'No. Every place has a kettle and a fridge, and the studios, the cottage and the house have a kitchen. The bakery at the harbour opens at 7am.',
  },
  {
    question: 'How do I pay?',
    answer: 'This is a sample site, so nothing is charged and no booking is made. On a real site you pay through the booking engine the owner chooses.',
  },
];

export const POLICY_LABEL = 'Sample policies';

export const POLICIES: readonly { title: string; text: string }[] = [
  { title: 'Deposit', text: 'A 30% deposit holds your dates. The rest is due 14 days before you arrive.' },
  {
    title: 'Cancellation',
    text: 'Cancel 14 days or more before you arrive and the deposit comes back in full. Inside 14 days we keep the deposit, and return it if we book your dates again.',
  },
  { title: 'Changing dates', text: 'You can move your dates once, free of charge, up to 7 days before you arrive, if the new dates are open.' },
  { title: 'Storms', text: 'If a named storm closes the airport, we move your dates or refund you in full. You choose.' },
  { title: 'House rules', text: 'No parties, no smoking indoors, and quiet after 10pm. Pets stay at home.' },
];

const policyText = (title: string): string => {
  const found = POLICIES.find((policy) => policy.title === title);
  if (!found) throw new Error(`There is no policy called ${title}`);
  return found.text;
};

/** The few rules a guest wants before booking, on every place's page. The rest are on the rates page. */
export const GOOD_TO_KNOW: readonly string[] = [
  `The shortest stay is ${MIN_NIGHTS} nights.`,
  `Check-in is from ${BUSINESS.checkIn}. Check-out is by ${BUSINESS.checkOut}.`,
  policyText('Deposit'),
  policyText('Changing dates'),
];

/* ---------- Getting here ---------- */

export const AIRPORT = { name: 'Maren Bay International', minutes: 35 } as const;

export const DIRECTIONS: readonly string[] = [
  `Leave ${AIRPORT.name} and turn left onto the Coast Road, signed for ${BUSINESS.town}.`,
  'Stay on the Coast Road for about 30 minutes. The sea is on your right the whole way.',
  `In ${BUSINESS.town}, pass the harbour and turn right up ${BUSINESS.street}.`,
  `${BUSINESS.name} is the white gate at the end of ${BUSINESS.street}, 5 minutes from the harbour.`,
];

export interface Place {
  name: string;
  what: string;
  /** "10 minutes' walk" */
  away: string;
  /** A page to open, when there is one. */
  href?: string;
}

export const NEARBY: readonly Place[] = [
  { name: 'Saltwind Table', what: 'Fish grilled over pimento wood, on the harbour. Open Wednesday to Sunday.', away: "10 minutes' walk", href: SALTWIND_HREF },
  { name: 'Port Maren harbour', what: 'The bakery, the fish market and the ferry dock.', away: "8 minutes' walk" },
  { name: 'Almond Bay', what: 'A small sandy cove at the bottom of the garden path. Good for a swim before breakfast.', away: "5 minutes' walk" },
  { name: 'Saturday market', what: 'Fruit, bread and hot food in the square, from 7am to noon.', away: "12 minutes' walk" },
];
