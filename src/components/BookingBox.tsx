import Link from 'next/link';
import { CLEANING_NOTE, DIRECT_LABEL, MIN_NIGHTS, PRICES_LABEL, SEASONS, TAX_LABEL, moneyLabel, type Unit } from '@/lib/booking';
import { BUSINESS, HONESTY_LINE, RATES_PATH } from '@/lib/site';

/**
 * The booking box on a place's page, in its plain version: the rates for
 * this place, the rules of a stay, and a short form whose button is switched
 * off with a note that says why. Nothing is ever sent.
 *
 * This is what the box is before any script runs. The stay planner (a month
 * calendar, guests, the whole price, a sample confirmation) is built on this
 * markup in a later slice, as a client component.
 */
export function BookingBox({ home }: { home: Unit }) {
  const lowest = Math.min(home.rate.low, home.rate.high);
  return (
    <section className="pp-box" id="book" aria-labelledby="book-title" data-plan="" data-stay-box="" data-unit={home.id}>
      <h2 id="book-title" className="pp-subtitle">
        <span data-plain-only="">{`Rates for ${home.name}`}</span>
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

      {/* The fields have no name and the button is off in the markup, so nothing can be sent. */}
      <form className="pp-form mt-3" method="get" data-stay-form="">
        <h3 className="pp-label">Your details</h3>
        <div className="pp-field mt-2">
          <label htmlFor="pp-name">Your name</label>
          <input className="pp-input" id="pp-name" type="text" autoComplete="name" required aria-describedby="pp-name-error" />
          <p className="pp-error" id="pp-name-error" data-error-for="pp-name"></p>
        </div>
        <div className="pp-field mt-2">
          <label htmlFor="pp-email">Email</label>
          <input className="pp-input" id="pp-email" type="email" autoComplete="email" inputMode="email" required aria-describedby="pp-email-error" />
          <p className="pp-error" id="pp-email-error" data-error-for="pp-email"></p>
        </div>
        <p className="pp-error mt-2" data-form-error=""></p>
        <p className="mt-2">
          <button type="submit" className="pp-btn pp-btn-wide" data-form-submit="" disabled>
            Send booking request
          </button>
        </p>
        <p className="pp-muted mt-2 text-sm">
          <span data-form-off="">This form needs JavaScript, so its button is switched off. It sends nothing.</span>
        </p>
      </form>

      <p className="pp-honest mt-3">{HONESTY_LINE}</p>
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
      {/* Always in the box, so words the planner puts in it later are read out. */}
      <p className="pp-sr" role="status" aria-live="polite" data-live=""></p>
    </section>
  );
}
