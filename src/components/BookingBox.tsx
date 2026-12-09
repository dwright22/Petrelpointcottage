'use client';

import Link from 'next/link';
import { type FormEvent, type KeyboardEvent, useEffect, useMemo, useRef } from 'react';
import { GUESTS_AT_REST, GuestStepper } from './GuestStepper';
import { StayCalendar } from './StayCalendar';
import { useStay } from './StayProvider';
import { useSpeaker } from '@/hooks/useSpeaker';
import { CLEANING_NOTE, DIRECT_LABEL, MIN_NIGHTS, PRICES_LABEL, SEASONS, TAX_LABEL, moneyLabel, type Unit } from '@/lib/booking';
import { type Focus, boxView, keyTarget } from '@/lib/box-state';
import { BUSINESS, HONESTY_LINE, RATES_PATH } from '@/lib/site';

/** The element a request for the focus names, inside the booking box. */
function focusTarget(box: HTMLElement, focus: Focus): HTMLElement | null {
  switch (focus.to) {
    case 'day':
      // Looked for by its date, not through a selector built from one.
      return [...box.querySelectorAll<HTMLElement>('[data-cal-days] button[data-iso]')].find((button) => button.dataset.iso === focus.iso) ?? null;
    case 'stop':
      return box.querySelector<HTMLElement>('[data-cal-days] button[tabindex="0"]');
    case 'name':
      return box.querySelector<HTMLElement>('#pp-name');
    case 'email':
      return box.querySelector<HTMLElement>('#pp-email');
    case 'done':
      return box.querySelector<HTMLElement>('#pp-done-title');
  }
}

/**
 * The booking box on a place's page.
 *
 * What the server sends, and what is on show until the planner starts, is
 * the plain version: the rates for this place, the rules of a stay, and a
 * short form whose button is switched off with a note that says why. Once
 * the planner is running (see StayProvider) the same box is the stay
 * planner: a month calendar of this place, guests, the whole price line by
 * line, then name and email and a sample confirmation.
 *
 * Nothing is ever sent. The fields have no name, the form goes nowhere, and
 * sending it only shows the stay back to the visitor. The rules are in
 * src/lib/booking.ts and what each press does is in src/lib/box-state.ts;
 * this component only draws the box it is handed and passes presses on.
 */
export function BookingBox({ home }: { home: Unit }) {
  const stay = useStay();
  const box = stay?.box ?? null;
  const dispatch = stay?.dispatch;
  const view = useMemo(() => (box === null ? null : boxView(box)), [box]);
  const live = view !== null;

  const section = useRef<HTMLElement>(null);
  const nameField = useRef<HTMLInputElement>(null);
  const emailField = useRef<HTMLInputElement>(null);
  const liveLine = useSpeaker<HTMLParagraphElement>(box?.spoken ?? null);

  // The box asks for the focus (a day, the Tab stop, a field, the confirmation); the page moves it once the box is drawn.
  const ask = box?.ask ?? null;
  useEffect(() => {
    if (ask === null || section.current === null) return;
    const target = focusTarget(section.current, ask.focus);
    if (target === null) return;
    if ('scroll' in ask.focus && ask.focus.scroll) {
      // From the phone bar: bring it to the middle of the window, then take the focus without a second jump.
      target.scrollIntoView({ block: 'center' });
      target.focus({ preventScroll: true });
    } else {
      target.focus();
    }
  }, [ask]);

  const onKey = (event: KeyboardEvent<HTMLElement>, from: string): void => {
    if (box === null || !dispatch) return;
    const modified = event.altKey || event.ctrlKey || event.metaKey;
    // Only a key the calendar takes is kept from the browser: Tab, Enter, Space and the rest do what they always do.
    if (keyTarget(box, from, event.key, modified) === null) return;
    event.preventDefault();
    dispatch({ type: 'key', from, key: event.key, modified });
  };

  const onSubmit = (event: FormEvent<HTMLFormElement>): void => {
    // Nothing is sent. The planner checks the stay and the two fields, then shows the stay back.
    event.preventDefault();
    if (!dispatch) return;
    dispatch({ type: 'field', field: 'name', value: nameField.current?.value ?? '' });
    dispatch({ type: 'field', field: 'email', value: emailField.current?.value ?? '' });
    dispatch({ type: 'submit' });
  };

  const onAgain = (): void => {
    if (nameField.current) nameField.current.value = '';
    if (emailField.current) emailField.current.value = '';
    dispatch?.({ type: 'again' });
  };

  const lowest = Math.min(home.rate.low, home.rate.high);
  return (
    <section
      ref={section}
      className="pp-box"
      id="book"
      aria-labelledby="book-title"
      data-plan=""
      data-stay-box=""
      data-unit={home.id}
      data-enhanced={live ? '' : undefined}
    >
      <h2 id="book-title" className="pp-subtitle">
        <span data-plain-only="">{`Rates for ${home.name}`}</span>
        <span data-enhanced-only="">{`Book ${home.name}`}</span>
      </h2>
      <p className="pp-box-price mt-2">
        {`${moneyLabel(lowest)} `}
        <small>a night, or more in high season</small>
      </p>
      <p className="mt-1">
        <span className="pp-tag">{PRICES_LABEL}</span>
      </p>

      <div data-plain-only="">
        <dl className="pp-box-rows mt-3">
          {SEASONS.map((season) => (
            <div key={season.id}>
              <dt>
                {season.name}
                <small>{season.dates}</small>
              </dt>
              <dd>{`${moneyLabel(home.rate[season.id])} a night`}</dd>
            </div>
          ))}
          <div>
            <dt>
              Cleaning fee
              <small>Once per stay</small>
            </dt>
            <dd>{moneyLabel(home.cleaning)}</dd>
          </div>
          <div>
            <dt>{TAX_LABEL}</dt>
            <dd>Added to the total</dd>
          </div>
          <div>
            <dt>Shortest stay</dt>
            <dd>{`${MIN_NIGHTS} nights`}</dd>
          </div>
        </dl>
        <p className="mt-3">
          <span className="pp-sun">{DIRECT_LABEL}</span>
        </p>
        <p className="pp-muted mt-1 text-sm">{`The saving comes off every night. ${CLEANING_NOTE}`}</p>
      </div>

      <div data-enhanced-only="" data-stay-plan="" hidden={live && !view.planShown}>
        {/* Something the page has to tell the visitor about their stay (a link that has gone stale, dates that have passed). */}
        <p className="pp-notice mt-3" data-stay-notice="" hidden={!view?.notice}>
          {view?.notice}
        </p>

        <dl className="pp-dates mt-3">
          <div>
            <dt>Check-in</dt>
            <dd data-stay-in="">{view?.checkIn ?? 'Not picked yet'}</dd>
          </div>
          <div>
            <dt>Check-out</dt>
            <dd data-stay-out="">{view?.checkOut ?? 'Not picked yet'}</dd>
          </div>
        </dl>

        <StayCalendar view={view} onDay={(iso) => dispatch?.({ type: 'day', iso })} onKey={onKey} onMonth={(by) => dispatch?.({ type: 'month', by })} />
        <p>
          <button type="button" className="pp-textbtn" data-stay-clear="" hidden={!view?.clearShown} onClick={() => dispatch?.({ type: 'clear' })}>
            Clear dates
          </button>
        </p>

        <div className="mt-3">
          <GuestStepper id="pp-guests" note={`Sleeps up to ${home.sleeps}`} guests={view?.guests ?? GUESTS_AT_REST} onStep={(by) => dispatch?.({ type: 'guests', by })} />
        </div>

        <div className="mt-3">
          <p className="pp-price-head">
            <b className="pp-label" id="pp-price-title">
              Your price
            </b>
            <span className="pp-sun">{DIRECT_LABEL}</span>
          </p>
          <p className="pp-muted mt-1 text-sm" data-price-empty="" hidden={Boolean(view?.price)}>
            Pick your dates to see the whole price: nights, saving, cleaning and tax.
          </p>
          <dl className="pp-box-rows mt-1" data-price="" hidden={!view?.price}>
            {view?.price?.map((row) => (
              <div key={`${row.kind}-${row.label}`} data-row={row.kind}>
                <dt>{row.label}</dt>
                <dd>{row.amount}</dd>
              </div>
            ))}
          </dl>
          <p className="pp-muted mt-1 text-sm" data-price-note="" hidden={!view?.price}>{`${PRICES_LABEL}. ${CLEANING_NOTE}`}</p>
        </div>
      </div>

      {/* The fields have no name and the form goes nowhere, so nothing can be sent. The button is off until the planner is running. */}
      <form className="pp-form mt-3" method="get" data-stay-form="" noValidate={live} hidden={live && !view.formShown} onSubmit={onSubmit}>
        <h3 className="pp-label">Your details</h3>
        <div className="pp-field mt-2">
          <label htmlFor="pp-name">Your name</label>
          <input
            ref={nameField}
            className="pp-input"
            id="pp-name"
            type="text"
            autoComplete="name"
            required
            aria-describedby="pp-name-error"
            aria-invalid={box?.nameError ? 'true' : undefined}
          />
          <p className="pp-error" id="pp-name-error" data-error-for="pp-name">
            {box?.nameError}
          </p>
        </div>
        <div className="pp-field mt-2">
          <label htmlFor="pp-email">Email</label>
          <input
            ref={emailField}
            className="pp-input"
            id="pp-email"
            type="email"
            autoComplete="email"
            inputMode="email"
            required
            aria-describedby="pp-email-error"
            aria-invalid={box?.emailError ? 'true' : undefined}
          />
          <p className="pp-error" id="pp-email-error" data-error-for="pp-email">
            {box?.emailError}
          </p>
        </div>
        <p className="pp-error mt-2" data-form-error="">
          {box?.formError}
        </p>
        <p className="mt-2">
          <button type="submit" className="pp-btn pp-btn-wide" data-form-submit="" disabled={!live}>
            Send booking request
          </button>
        </p>
        <p className="pp-muted mt-2 text-sm">
          {/* Only one of the two is on show: the first until the planner is running, the second once it is. */}
          <span data-form-off="" hidden={live}>
            This form needs JavaScript, so its button is switched off. It sends nothing.
          </span>
          <span data-form-on="" hidden={!live}>
            The form works, but it sends nothing and no room is held.
          </span>
        </p>
      </form>

      <div className="pp-done mt-3" data-done="" hidden={!view?.doneShown}>
        <p>
          <span className="pp-tag">Sample confirmation</span>
        </p>
        <h3 className="pp-subtitle mt-2" id="pp-done-title" tabIndex={-1}>
          Your request is in.
        </h3>
        <p className="mt-2" data-done-text="">
          {box?.doneText}
        </p>
        <p className="pp-muted mt-2 text-sm">This is a sample site, so nothing was sent, no room is held and no card was asked for.</p>
        <p className="mt-3">
          <button type="button" className="pp-btn pp-btn-line" data-again="" onClick={onAgain}>
            Plan another stay
          </button>
        </p>
      </div>

      <p className="pp-honest mt-3">{HONESTY_LINE}</p>
      {/* Put away while the browser will not let the planner write the address. */}
      <p className="pp-muted mt-2 text-sm" data-enhanced-only="" data-share-note="" hidden={live && !view.shareShown}>
        {"Your dates are kept in this page's address, so you can copy the link and share it."}
      </p>
      <p className="mt-2 text-sm">
        {'Questions about dates? Call '}
        <a href={BUSINESS.phoneHref} className="pp-link">
          {BUSINESS.phone}
        </a>
        {' (a sample number).'}
      </p>
      <p>
        <Link href={RATES_PATH} prefetch={false} className="pp-go">
          Rates and policies
        </Link>
      </p>
      {/* Always in the box and drawn empty: the planner writes its words in after each change, so they are read out. */}
      <p ref={liveLine} className="pp-sr" role="status" aria-live="polite" data-live=""></p>
    </section>
  );
}
