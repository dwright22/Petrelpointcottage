import type { ReactElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BookingBox } from './BookingBox';
import { PlannerBoundary } from './PlannerBoundary';
import { StayBar } from './StayBar';
import { FinderBlock } from './StayFinder';
import { StayContext } from './StayProvider';
import { MIN_NIGHTS, UNITS, type Unit, addDays, checkOuts, dateLabel, dayFor, isBooked, unit } from '@/lib/booking';
import { type BoxAction, type BoxState, boxReduce, boxStart, boxView } from '@/lib/box-state';
import { type FinderAction, type FinderState, finderReduce, finderStart, finderView } from '@/lib/finder-state';
import { count, html, splitText, tags } from '@/test/render';

// The planner once it has started: what the same components show for a stay.
// They are drawn here from a box (or a dates check) worked out by the
// reducers, with no browser, so this is the markup a visitor's browser ends
// up with. What a press, a key or a new day does is tested in src/lib; that
// the page carries it out (focus, the line read out, the address) is tested
// in the browser, in tests/e2e/planner.spec.ts.

// A Monday, eight days before high season starts. The same day the reducer tests use.
const TODAY = '2026-12-07';

const place = (id: string): Unit => {
  const found = unit(id);
  if (!found) throw new Error(id);
  return found;
};
const almond = place('almond');

const firstStart = (home: Unit, from = TODAY): string => {
  for (let offset = 1; offset < 300; offset += 1) {
    const iso = addDays(from, offset);
    if (dayFor(home, iso, TODAY).checkIn) return iso;
  }
  throw new Error(`Nowhere to start for ${home.id}`);
};
const firstBooked = (home: Unit): string => {
  for (let offset = 1; offset < 300; offset += 1) {
    const iso = addDays(TODAY, offset);
    if (isBooked(home, iso)) return iso;
  }
  throw new Error(`Nothing booked for ${home.id}`);
};

const START = firstStart(almond);
const END = checkOuts(almond, START, TODAY)[0] ?? '';
const BOOKED = firstBooked(almond);

const open = (search = '', id = 'almond'): BoxState => {
  const state = boxStart(id, search, TODAY);
  if (!state) throw new Error(`The box did not start for ${id}`);
  return state;
};
const run = (state: BoxState, ...actions: BoxAction[]): BoxState => actions.reduce(boxReduce, state);
const day = (iso: string): BoxAction => ({ type: 'day', iso });
const picked = (): BoxState => ({ ...run(open(), day(START), day(END)), month: START.slice(0, 7) });
const made = (): BoxState =>
  run(picked(), { type: 'field', field: 'name', value: 'Ada' }, { type: 'field', field: 'email', value: 'ada@example.com' }, { type: 'submit' });

/** A part of the page drawn with the planner running on this box. */
const withBox = (box: BoxState, part: ReactElement): ReactElement => <StayContext value={{ box, dispatch: () => {} }}>{part}</StayContext>;
const liveBox = (box: BoxState, home = almond): string => html(withBox(box, <BookingBox home={home} />));
const liveBar = (box: BoxState, home = almond): string => html(withBox(box, <StayBar home={home} />));

/** The opening tag of the button for one day. */
const dayTag = (text: string, iso: string): string => {
  const found = tags(text, 'button').find((tag) => tag.includes(`data-iso="${iso}"`));
  if (!found) throw new Error(`No button for ${iso}`);
  return found;
};
const dayTags = (text: string): string[] => tags(text, 'button').filter((tag) => tag.includes('data-iso='));
const escaped = (text: string): string => text.replaceAll('&', '&amp;').replaceAll("'", '&#x27;').replaceAll('"', '&quot;');

describe('BookingBox, with the planner running', () => {
  const box = liveBox(open());

  it('is marked as running, so the stylesheet swaps the plain parts for the planner', () => {
    expect(box.startsWith('<section class="pp-box" id="book" aria-labelledby="book-title" data-plan="" data-stay-box="" data-unit="almond" data-enhanced="">')).toBe(true);
    expect(count(box, 'data-enhanced=""')).toBe(1);
  });

  it('switches the form on, and stops saying it needs JavaScript', () => {
    expect(box).toContain('<button type="submit" class="pp-btn pp-btn-wide" data-form-submit="">Send booking request</button>');
    expect(box).toContain(
      '<p class="pp-muted mt-2 text-sm"><span data-form-off="" hidden="">This form needs JavaScript, so its button is switched off. It sends nothing.</span><span data-form-on="">The form works, but it sends nothing and no room is held.</span></p>',
    );
    // The planner checks the fields itself and says what is wrong in the page, so the browser's own bubbles are off.
    expect(tags(box, 'form')[0]).toMatch(/novalidate=""/i);
  });

  it('still gives the fields no name and the form nowhere to go', () => {
    for (const input of tags(box, 'input')) expect(input).not.toMatch(/\sname=/);
    expect(box).not.toMatch(/method="post"|action=|<iframe|<script/i);
  });

  it('shows the month today is in, named in its heading', () => {
    expect(box).toContain('<h3 class="pp-cal-title" id="pp-cal-title" data-cal-title="">December 2026</h3>');
    expect(dayTags(box)).toHaveLength(31 - 6);
  });

  it('writes days that have passed as plain text, with the reason for anyone reading cell by cell', () => {
    expect(box).toContain('<td><span class="pp-day-off"><span>6</span><span class="pp-sr">, passed</span></span></td>');
    expect(count(box, '<span class="pp-day-off">')).toBe(6);
    // 1 December 2026 is a Tuesday, so the first week starts with two empty cells.
    expect(box).toContain('<tbody data-cal-days=""><tr><td></td><td></td><td><span class="pp-day-off"><span>1</span>');
    expect(count(box, '<tr>')).toBe(1 + 5);
  });

  it('makes every day in the calendar a button with its full name, and the number the only text on show', () => {
    const today = dayTag(box, TODAY);
    expect(today).toContain('type="button"');
    expect(today).toContain('class="pp-day"');
    expect(today).toContain(`aria-label="${boxView(open()).weeks.flat().find((cell) => cell?.iso === TODAY)?.name}"`);
    expect(box).toMatch(new RegExp(`data-iso="${TODAY}"[^>]*><span class="pp-day-num">7</span></button></td>`));
    for (const tag of dayTags(box)) expect(tag).toMatch(/aria-label="[A-Z][a-z]+day \d{1,2} December 2026, [^"]+"/);
  });

  it('has exactly one day in the Tab order, the one the box says holds the Tab stop', () => {
    const stop = boxView(open()).stop;
    expect(stop).not.toBeNull();
    const inOrder = dayTags(box).filter((tag) => tag.includes('tabindex="0"'));
    expect(inOrder).toHaveLength(1);
    expect(inOrder[0]).toContain(`data-iso="${stop}"`);
    expect(dayTags(box).filter((tag) => tag.includes('tabindex="-1"'))).toHaveLength(dayTags(box).length - 1);
  });

  it('moves the Tab stop with the day that has the focus', () => {
    const moved = liveBox(run(open(), { type: 'key', from: START, key: 'ArrowRight' }));
    const inOrder = dayTags(moved).filter((tag) => tag.includes('tabindex="0"'));
    expect(inOrder).toHaveLength(1);
    expect(inOrder[0]).toContain(`data-iso="${addDays(START, 1)}"`);
  });

  it('draws a booked night as booked and marks it off, but leaves it a button that can take the focus', () => {
    const shown = liveBox({ ...open(), month: BOOKED.slice(0, 7) });
    const tag = dayTag(shown, BOOKED);
    expect(tag).toContain('data-booked=""');
    expect(tag).toContain('aria-disabled="true"');
    expect(tag).toContain(`aria-label="${dateLabel(BOOKED)}, booked"`);
    expect(tag).not.toMatch(/\sdisabled(=|\s|>)/);
    // A free day is neither.
    expect(dayTag(shown, START)).not.toMatch(/data-booked|aria-disabled|data-role/);
  });

  it('says what to do first under the month, and marks the earlier month button off in the first month', () => {
    expect(box).toContain('<p class="pp-cal-hint" id="pp-cal-hint" data-cal-hint="">Pick your check-in date.</p>');
    expect(box).toContain('<button type="button" class="pp-cal-step" data-cal-step="-1" aria-label="Previous month" aria-disabled="true">');
    expect(box).toContain('<button type="button" class="pp-cal-step" data-cal-step="1" aria-label="Next month">');
    const last = liveBox({ ...open(), month: addDays(TODAY, 365).slice(0, 7) });
    expect(last).toContain('<button type="button" class="pp-cal-step" data-cal-step="1" aria-label="Next month" aria-disabled="true">');
    expect(last).toContain('<button type="button" class="pp-cal-step" data-cal-step="-1" aria-label="Previous month">');
  });

  it('shows why a press did nothing under the month, marked as a refusal', () => {
    const refused = run({ ...open(), month: BOOKED.slice(0, 7) }, day(BOOKED));
    expect(refused.refusal).not.toBe('');
    expect(liveBox(refused)).toContain(`<p class="pp-cal-hint" id="pp-cal-hint" data-cal-hint="" data-refused="">${escaped(refused.refusal)}</p>`);
  });

  it('has nothing picked yet: no dates, no Clear button, no price, and the stepper at two guests', () => {
    expect(box).toContain('<dd data-stay-in="">Not picked yet</dd>');
    expect(box).toContain('<dd data-stay-out="">Not picked yet</dd>');
    expect(box).toContain('<button type="button" class="pp-textbtn" data-stay-clear="" hidden="">Clear dates</button>');
    expect(box).toContain('<p class="pp-muted mt-1 text-sm" data-price-empty="">Pick your dates to see the whole price: nights, saving, cleaning and tax.</p>');
    expect(box).toContain('<dl class="pp-box-rows mt-1" data-price="" hidden=""></dl>');
    expect(box).toContain('<span class="pp-stepper-count" data-guests="">2</span>');
    expect(box).toContain('<button type="button" class="pp-step" data-guests-step="-1" aria-label="Fewer guests">');
    expect(box).toContain('<button type="button" class="pp-step" data-guests-step="1" aria-label="More guests">');
  });

  it('keeps the notice in the plan block, put away while there is nothing to tell', () => {
    expect(box).toContain('<div data-enhanced-only="" data-stay-plan=""><p class="pp-notice mt-3" data-stay-notice="" hidden=""></p>');
  });

  it('shows the plan and the form, not the sample confirmation, and says the link can be shared', () => {
    expect(box).toContain('<div class="pp-done mt-3" data-done="" hidden="">');
    expect(tags(box, 'form')[0]).not.toContain('hidden');
    expect(box).toContain('<p class="pp-muted mt-2 text-sm" data-enhanced-only="" data-share-note="">');
    expect(box.endsWith('<p class="pp-sr" role="status" aria-live="polite" data-live=""></p></section>')).toBe(true);
  });

  it('has no inline style and no inline handler', () => {
    expect(box).not.toMatch(/\sstyle=|\son[a-z]+=|javascript:/i);
  });

  it('writes each run of words as one piece of text', () => {
    expect(splitText(withBox(open(), <BookingBox home={almond} />))).toEqual([]);
    expect(splitText(withBox(made(), <BookingBox home={almond} />))).toEqual([]);
    expect(splitText(<BookingBox home={almond} />)).toEqual([]);
  });
});

describe('BookingBox, with dates picked', () => {
  const state = picked();
  const box = liveBox(state);

  it('names both dates, and offers to clear them', () => {
    expect(box).toContain(`<dd data-stay-in="">${dateLabel(START)}</dd>`);
    expect(box).toContain(`<dd data-stay-out="">${dateLabel(END)}</dd>`);
    expect(box).toContain('<button type="button" class="pp-textbtn" data-stay-clear="">Clear dates</button>');
  });

  it('marks check-in, check-out and the nights between by role, which is what the stylesheet draws from', () => {
    expect(dayTag(box, START)).toContain('data-role="in"');
    expect(dayTag(box, START)).toContain(`aria-label="${dateLabel(START)}, check-in"`);
    const outMonth = liveBox({ ...state, month: END.slice(0, 7) });
    expect(dayTag(outMonth, END)).toContain('data-role="out"');
    expect(dayTag(outMonth, END)).toContain(`aria-label="${dateLabel(END)}, check-out"`);
    const between = addDays(START, 1);
    const betweenMonth = liveBox({ ...state, month: between.slice(0, 7) });
    expect(dayTag(betweenMonth, between)).toContain('data-role="between"');
    expect(dayTag(box, START)).not.toContain('data-booked');
  });

  it('gives the whole price line by line, each row marked by its kind, with the example label under it', () => {
    const price = boxView(state).price ?? [];
    expect(price.length).toBeGreaterThanOrEqual(5);
    const rows = price.map((row) => `<div data-row="${row.kind}"><dt>${escaped(row.label)}</dt><dd>${escaped(row.amount)}</dd></div>`).join('');
    expect(box).toContain(`<dl class="pp-box-rows mt-1" data-price="">${rows}</dl>`);
    expect(box).toContain('<p class="pp-muted mt-1 text-sm" data-price-empty="" hidden="">');
    expect(box).toContain('<p class="pp-muted mt-1 text-sm" data-price-note="">Example prices. The cleaning fee is charged once per stay, however long you stay.</p>');
    expect(rows).toContain('<div data-row="tax"><dt>Sample tax (10%)</dt>');
    expect(rows).toContain('<div data-row="saving"><dt>Book direct: 10% off</dt>');
  });

  it('says the dates are picked under the month', () => {
    expect(box).toContain('<p class="pp-cal-hint" id="pp-cal-hint" data-cal-hint="">Your dates are picked. Press another day to start again.</p>');
    const half = liveBox({ ...run(open(), day(START)), month: START.slice(0, 7) });
    expect(half).toContain(`<p class="pp-cal-hint" id="pp-cal-hint" data-cal-hint="">Now pick your check-out date. The shortest stay is ${MIN_NIGHTS} nights.</p>`);
  });

  it('marks the stepper off at each end: one guest, and as many as the place sleeps', () => {
    const one = liveBox(run(open(), { type: 'guests', by: -1 }));
    expect(one).toContain('<span class="pp-stepper-count" data-guests="">1</span>');
    expect(one).toContain('<button type="button" class="pp-step" data-guests-step="-1" aria-label="Fewer guests" aria-disabled="true">');
    expect(one).toContain('<button type="button" class="pp-step" data-guests-step="1" aria-label="More guests">');
    const full = liveBox(run(open(), { type: 'guests', by: 1 }));
    expect(full).toContain('<span class="pp-stepper-count" data-guests="">3</span>');
    expect(full).toContain('<button type="button" class="pp-step" data-guests-step="-1" aria-label="Fewer guests">');
    expect(full).toContain('<button type="button" class="pp-step" data-guests-step="1" aria-label="More guests" aria-disabled="true">');
    // A room for two starts at its most.
    const garden = liveBox(open('', 'garden-1'), place('garden-1'));
    expect(garden).toContain('<small>Sleeps up to 2</small>');
    expect(garden).toContain('<button type="button" class="pp-step" data-guests-step="1" aria-label="More guests" aria-disabled="true">');
  });
});

describe('BookingBox, opened from a link that has gone stale', () => {
  const stale = open('?u=almond&in=2026-11-02&out=2026-11-06&g=3');
  const box = liveBox(stale);

  it('shows what it could not keep in the notice, inside the plan block and above the dates', () => {
    expect(stale.notice).not.toBe('');
    expect(box).toContain(`<div data-enhanced-only="" data-stay-plan=""><p class="pp-notice mt-3" data-stay-notice="">${escaped(stale.notice)}</p><dl class="pp-dates mt-3">`);
  });

  it('keeps the guests the link asked for', () => {
    expect(box).toContain('<span class="pp-stepper-count" data-guests="">3</span>');
  });

  it('writes nothing from the address into the page', () => {
    const nasty = liveBox(open('?u=almond&in=%3Cscript%3Ealert(1)%3C/script%3E&out=x&g=%22%3E%3Cimg%20src=x%3E'));
    expect(nasty).not.toMatch(/<script|<img|alert\(1\)/i);
  });
});

describe('BookingBox, when the form is sent with something missing', () => {
  it('marks both fields wrong, says why under each and under the form', () => {
    const box = liveBox(run(picked(), { type: 'submit' }));
    const [name, email] = tags(box, 'input');
    expect(name).toContain('aria-invalid="true"');
    expect(email).toContain('aria-invalid="true"');
    expect(box).toContain('<p class="pp-error" id="pp-name-error" data-error-for="pp-name">Add your name so we know who is coming.</p>');
    expect(box).toContain('<p class="pp-error" id="pp-email-error" data-error-for="pp-email">Add an email address, like name@example.com.</p>');
    expect(box).toContain('<p class="pp-error mt-2" data-form-error="">Check your name and email.</p>');
    expect(box).toContain('<div class="pp-done mt-3" data-done="" hidden="">');
  });

  it('marks only the field that is wrong', () => {
    const box = liveBox(run(picked(), { type: 'field', field: 'name', value: 'Ada' }, { type: 'submit' }));
    const [name, email] = tags(box, 'input');
    expect(name).not.toContain('aria-invalid');
    expect(email).toContain('aria-invalid="true"');
    expect(box).toContain('<p class="pp-error" id="pp-name-error" data-error-for="pp-name"></p>');
  });

  it('asks for the dates first when there are none', () => {
    const box = liveBox(run(open(), { type: 'submit' }));
    expect(box).toContain('<p class="pp-error mt-2" data-form-error="">Pick your check-in and check-out dates first.</p>');
    expect(box).not.toContain('aria-invalid');
  });
});

describe('BookingBox, with the sample confirmation on show', () => {
  const state = made();
  const box = liveBox(state);

  it('puts the plan and the form away and shows the confirmation', () => {
    expect(box).toContain('<div data-enhanced-only="" data-stay-plan="" hidden="">');
    expect(tags(box, 'form')[0]).toContain('hidden=""');
    expect(box).toContain('<div class="pp-done mt-3" data-done=""><p><span class="pp-tag">Sample confirmation</span></p>');
  });

  it('says the stay back with the name, labels the price as an example, and says nothing was sent', () => {
    expect(state.doneText).toContain('Thanks, Ada.');
    expect(box).toContain(`<h3 class="pp-subtitle mt-2" id="pp-done-title" tabindex="-1">Your request is in.</h3><p class="mt-2" data-done-text="">${escaped(state.doneText)}</p>`);
    expect(state.doneText.endsWith('example price.')).toBe(true);
    expect(box).toContain('<p class="pp-muted mt-2 text-sm">This is a sample site, so nothing was sent, no room is held and no card was asked for.</p>');
    expect(box).toContain('<button type="button" class="pp-btn pp-btn-line" data-again="">Plan another stay</button>');
  });

  it('never shows the email address: it is not used at all', () => {
    expect(box).not.toContain('ada@example.com');
  });

  it('writes a name as text, whatever is typed', () => {
    const odd = run(picked(), { type: 'field', field: 'name', value: '<b onclick="x()">Zoë & Søren 🌴</b>' }, { type: 'field', field: 'email', value: 'a@b.co' }, { type: 'submit' });
    const shown = liveBox(odd);
    // The angle brackets and quotes come out as text, so there is no tag and no handler.
    expect(shown).not.toContain('<b onclick');
    expect(shown).toContain('Thanks, &lt;b onclick=&quot;x()&quot;&gt;Zoë &amp; Søren 🌴&lt;/b&gt;.');
    expect(tags(shown, 'b')).toEqual(tags(liveBox(made()), 'b'));
  });
});

describe('BookingBox, when the address cannot be written', () => {
  it('puts the line about sharing the link away', () => {
    const box = liveBox(run(picked(), { type: 'address', upToDate: false }));
    expect(box).toContain('<p class="pp-muted mt-2 text-sm" data-enhanced-only="" data-share-note="" hidden="">');
  });
});

describe('BookingBox, for every place', () => {
  it.each(UNITS.map((each) => [each.id, each] as const))('%s: draws its own month, with one Tab stop and its own guests note', (id, each) => {
    const box = liveBox(open('', id), each);
    expect(box).toContain(`data-unit="${id}" data-enhanced=""`);
    expect(box).toContain(`<span data-enhanced-only="">Book ${each.name}</span>`);
    expect(box).toContain(`<small>Sleeps up to ${each.sleeps}</small>`);
    expect(dayTags(box).filter((tag) => tag.includes('tabindex="0"'))).toHaveLength(1);
  });
});

describe('StayBar, with the planner running', () => {
  it('offers to pick dates until there is a price', () => {
    expect(liveBar(open())).toBe(
      '<div class="pp-bar" data-stay-bar=""><p><strong data-bar-main="">From $165 a night</strong><small data-bar-sub="">Example price</small></p><a href="#book" class="pp-btn pp-btn-sm" data-bar-go="">Pick dates</a></div>',
    );
  });

  it('gives the total and the nights once dates are picked, still labelled as an example', () => {
    const state = picked();
    const words = boxView(state).bar;
    expect(words.main).toMatch(/^Total \$/);
    expect(words.sub).toMatch(/nights\. Example price$/);
    expect(liveBar(state)).toBe(
      `<div class="pp-bar" data-stay-bar=""><p><strong data-bar-main="">${words.main}</strong><small data-bar-sub="">${words.sub}</small></p><a href="#book" class="pp-btn pp-btn-sm" data-bar-go="">Book these dates</a></div>`,
    );
  });

  it('says nothing was sent once the sample request is made', () => {
    expect(liveBar(made())).toBe(
      '<div class="pp-bar" data-stay-bar=""><p><strong data-bar-main="">Sample request made</strong><small data-bar-sub="">Nothing was sent</small></p><a href="#book" class="pp-btn pp-btn-sm" data-bar-go="">See it</a></div>',
    );
  });

  it('is always a link to the box, so it works before the planner starts and if it stops', () => {
    for (const bar of [liveBar(open()), liveBar(picked()), liveBar(made())]) expect(tags(bar, 'a')).toEqual(['<a href="#book" class="pp-btn pp-btn-sm" data-bar-go="">']);
  });
});

describe('StayFinder, with the planner running', () => {
  const start = (search = ''): FinderState => finderStart(search, TODAY);
  const after = (state: FinderState, ...actions: FinderAction[]): FinderState => actions.reduce(finderReduce, state);
  const block = (state: FinderState, scriptOnly = false): string => html(<FinderBlock headingId="quick-title" scriptOnly={scriptOnly} state={state} />);
  const fresh = block(start());
  const dated = after(start(), { type: 'dates', checkIn: START, checkOut: END });

  it('is marked as running', () => {
    expect(fresh.startsWith('<div class="pp-quick" data-plan="" data-stay-finder="" data-enhanced=""><div><h2 id="quick-title" class="pp-title">')).toBe(true);
    expect(block(start(), true).startsWith('<div class="pp-quick pp-quick-line" data-plan="" data-stay-finder="" data-enhanced-only="" data-enhanced="">')).toBe(true);
  });

  it('gives the two date fields the first and last days they take, counted from today', () => {
    const view = finderView(start());
    const [checkIn, checkOut] = tags(fresh, 'input');
    expect(checkIn).toContain(`min="${TODAY}"`);
    expect(checkIn).toContain(`max="${view.inMax}"`);
    expect(checkOut).toContain(`min="${addDays(TODAY, MIN_NIGHTS)}"`);
    expect(checkOut).toContain(`max="${addDays(TODAY, 365)}"`);
    expect(checkIn).toContain('value=""');
    expect(checkOut).toContain('value=""');
  });

  it('shows the dates it holds in the fields, and moves the first check-out day to after check-in', () => {
    const [checkIn, checkOut] = tags(block(dated), 'input');
    expect(checkIn).toContain(`value="${START}"`);
    expect(checkOut).toContain(`value="${END}"`);
    expect(checkOut).toContain(`min="${addDays(START, MIN_NIGHTS)}"`);
  });

  it('starts with every place open, each a plain link with its lowest rate', () => {
    const links = tags(fresh, 'a');
    expect(links).toEqual(UNITS.map((each) => `<a class="pp-quick-item" data-unit="${each.id}" data-state="open" href="/stay/${each.id}/">`));
    expect(fresh).toContain('<span>Almond Cottage</span><span data-unit-text="">From $165</span>');
  });

  it('says for each place whether it is free for the dates, and links a free one with the dates filled in', () => {
    const rows = finderView(dated).rows;
    const shown = block(dated);
    expect(rows.map((row) => row.state)).toContain('free');
    for (const row of rows) {
      expect(shown).toContain(
        `<a class="pp-quick-item" data-unit="${row.unit.id}" data-state="${row.state}" href="${escaped(row.href)}"><span>${row.unit.name}</span><span data-unit-text="">${escaped(row.text)}</span></a>`,
      );
    }
    const free = rows.find((row) => row.state === 'free');
    expect(free?.href).toBe(`/stay/${free?.unit.id}/?u=${free?.unit.id}&in=${START}&out=${END}&g=2`);
    expect(free?.text).toMatch(/^Free, \$[\d,.]+ in all$/);
  });

  it('marks a place too small for the guests, and links to it without the dates', () => {
    const many = after(dated, { type: 'guests', by: 1 }, { type: 'guests', by: 1 });
    const shown = block(many);
    expect(shown).toContain('<span class="pp-stepper-count" data-guests="">4</span>');
    expect(shown).toContain('data-unit="garden-1" data-state="small" href="/stay/garden-1/?u=garden-1&amp;g=4"><span>Garden Room 1</span><span data-unit-text="">Sleeps 2</span>');
  });

  it('marks the stepper off at each end: one guest, and as many as the biggest place sleeps', () => {
    const one = block(after(start(), { type: 'guests', by: -1 }));
    expect(one).toContain('aria-label="Fewer guests" aria-disabled="true">');
    expect(one).not.toContain('aria-label="More guests" aria-disabled="true">');
    const most = block(after(start(), { type: 'guests', by: 1 }, { type: 'guests', by: 1 }, { type: 'guests', by: 1 }));
    expect(most).toContain('<span class="pp-stepper-count" data-guests="">5</span>');
    expect(most).toContain('aria-label="More guests" aria-disabled="true">');
  });

  it('leaves the line that is read out empty in the markup: the page fills it, so it is spoken', () => {
    expect(block(dated)).toContain('<p class="pp-notice mt-3" id="pf-status" role="status" aria-live="polite" data-finder-status=""></p>');
  });

  it('writes nothing from the address into the page', () => {
    const nasty = block(start('?in=%3Cscript%3Ealert(1)%3C/script%3E&out=%22%3E%3Cimg%20src=x%3E&g=abc'));
    expect(nasty).not.toMatch(/<script|<img|alert\(1\)/i);
    expect(tags(nasty, 'input')[0]).toContain('value=""');
  });

  it('has no inline style and no inline handler, and writes each run of words as one piece of text', () => {
    expect(block(dated)).not.toMatch(/\sstyle=|\son[a-z]+=|javascript:/i);
    expect(splitText(<FinderBlock headingId="quick-title" scriptOnly={false} state={dated} />)).toEqual([]);
    expect(splitText(<FinderBlock headingId="quick-title" scriptOnly={false} state={null} />)).toEqual([]);
  });
});

describe('PlannerBoundary', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  const boundary = (): PlannerBoundary => new PlannerBoundary({ what: 'The stay planner', plain: <p>plain</p>, children: <p>planner</p> });

  it('shows the planner while nothing has gone wrong', () => {
    expect(html(<PlannerBoundary what="The stay planner" plain={<p>plain</p>}><p>planner</p></PlannerBoundary>)).toBe('<p>planner</p>');
    expect(html(<>{boundary().render()}</>)).toBe('<p>planner</p>');
  });

  it('goes back to the plain version when the planner throws', () => {
    expect(PlannerBoundary.getDerivedStateFromError()).toEqual({ failed: true });
    const broken = boundary();
    broken.state = PlannerBoundary.getDerivedStateFromError();
    expect(html(<>{broken.render()}</>)).toBe('<p>plain</p>');
  });

  it('puts the reason in the console, in plain words, with the error beside it', () => {
    const seen = vi.spyOn(console, 'error').mockImplementation(() => {});
    const error = new Error('Not a month: 2027-13');
    boundary().componentDidCatch(error);
    expect(seen).toHaveBeenCalledTimes(1);
    expect(seen).toHaveBeenCalledWith('[petrel] The stay planner could not load. The rest of the page still works, with the plain version on show.', error);
  });

  it('names the part that could not load, so the dates check says so too', () => {
    const seen = vi.spyOn(console, 'error').mockImplementation(() => {});
    const error = new Error('broken on purpose');
    new PlannerBoundary({ what: 'The dates check', plain: <p>plain</p>, children: <p>planner</p> }).componentDidCatch(error);
    expect(seen).toHaveBeenCalledWith('[petrel] The dates check could not load. The rest of the page still works, with the plain version on show.', error);
  });
});
