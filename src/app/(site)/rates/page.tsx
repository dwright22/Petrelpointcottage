import Link from 'next/link';
import { Shell } from '@/components/Shell';
import { CLEANING_NOTE, DIRECT_LABEL, DIRECT_PERCENT, MIN_NIGHTS, PRICES_LABEL, SEASONS, TAX_LABEL, TAX_PERCENT, dateLabel, moneyLabel } from '@/lib/booking';
import { FAQ, HONESTY_LINE, POLICIES, POLICY_LABEL, STAY_PATH, exampleQuote, rateGroups, unitPath } from '@/lib/site';
import { pageMetadata } from '../../site-metadata';

export const metadata = pageMetadata(
  'Rates and policies | Petrel Point Cottages',
  'Example nightly rates for every place at Petrel Point Cottages, by season, with the cleaning fee, the tax, the deposit and the cancellation policy. A sample guesthouse site by Paceline Studio.',
);

const seasonName = (id: string): string => SEASONS.find((season) => season.id === id)?.name ?? '';
// "12 April 2027", without the weekday.
const day = (iso: string): string => dateLabel(iso).split(' ').slice(1).join(' ');

/**
 * Rates and policies: the two seasons, every place's example rates in one
 * table, what is added to the nights, one stay worked out line by line with
 * the planner's own sums, the sample policies and the common questions.
 */
export default function RatesPage() {
  const groups = rateGroups();
  const example = exampleQuote();

  return (
    <Shell current="rates">
      <section className="pp-pagehead" aria-labelledby="rates-title">
        <div className="pp-wrap">
          <div className="pp-head">
            <div>
              <h1 id="rates-title" className="pp-display">
                Rates and policies
              </h1>
              <p className="pp-lead mt-3">Two seasons, one rate for each place in each season, and nothing added at the door.</p>
              <p className="pp-hero-actions mt-3">
                <span className="pp-sun">{DIRECT_LABEL}</span>
                <span className="pp-tag">{PRICES_LABEL}</span>
              </p>
            </div>
            <Link href={STAY_PATH} prefetch={false} className="pp-btn">
              Check dates
            </Link>
          </div>
        </div>
      </section>

      <section className="pp-section-tight" aria-label="Rates by season">
        <div className="pp-wrap">
          <div className="pp-seasons">
            {SEASONS.map((season) => (
              <p key={season.id} className={season.id === 'high' ? 'pp-season pp-season-high' : 'pp-season'}>
                <strong className="pp-subtitle block">{season.name}</strong>
                {season.dates}
              </p>
            ))}
          </div>

          <div className="pp-sheet mt-5">
            <table className="pp-table">
              <caption>Example prices in US dollars, for one night. The cleaning fee is once per stay.</caption>
              <thead>
                <tr>
                  <th scope="col">Place</th>
                  <th scope="col">Sleeps</th>
                  <th scope="col">
                    Low<span className="pp-sr"> season</span>
                  </th>
                  <th scope="col">
                    High<span className="pp-sr"> season</span>
                  </th>
                  <th scope="col">Cleaning</th>
                </tr>
              </thead>
              <tbody>
                {groups.map((group) => (
                  <tr key={group.label}>
                    <th scope="row">
                      {group.ids.length === 1 ? (
                        <Link href={unitPath(group.ids[0] ?? '')} prefetch={false}>
                          {group.label}
                        </Link>
                      ) : (
                        group.label
                      )}
                    </th>
                    <td>{group.sleeps}</td>
                    <td>{moneyLabel(group.low)}</td>
                    <td>{moneyLabel(group.high)}</td>
                    <td>{moneyLabel(group.cleaning)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section className="pp-section pp-band-mist" aria-labelledby="sum-title">
        <div className="pp-wrap pp-split">
          <div>
            <h2 id="sum-title" className="pp-title">
              How a stay adds up
            </h2>
            <ul className="pp-bullets mt-3">
              <li>Each night is charged at the rate for its season.</li>
              <li>{`Booking direct takes ${DIRECT_PERCENT}% off the nights.`}</li>
              <li>{CLEANING_NOTE}</li>
              <li>{`A sample tax of ${TAX_PERCENT}% is added to the nights and the cleaning fee.`}</li>
              <li>{`The shortest stay is ${MIN_NIGHTS} nights.`}</li>
            </ul>
          </div>
          <div>
            <div className="pp-sheet">
              <table className="pp-table">
                <caption>
                  {`An example: ${example.nights} nights in ${example.unit.name}, ${day(example.checkIn)} to ${day(example.checkOut)}. The season changes on 15 April, so the stay has both rates.`}
                </caption>
                <tbody>
                  {example.seasons.map((line) => (
                    <tr key={line.season}>
                      <th scope="row">
                        {`${line.nights} ${line.nights === 1 ? 'night' : 'nights'} in ${seasonName(line.season).toLowerCase()} at ${moneyLabel(line.rateCents)}`}
                      </th>
                      <td>{moneyLabel(line.cents)}</td>
                    </tr>
                  ))}
                  <tr>
                    <th scope="row">{DIRECT_LABEL}</th>
                    <td>{moneyLabel(-example.discountCents)}</td>
                  </tr>
                  <tr>
                    <th scope="row">Cleaning fee</th>
                    <td>{moneyLabel(example.cleaningCents)}</td>
                  </tr>
                  <tr>
                    <th scope="row">{TAX_LABEL}</th>
                    <td>{moneyLabel(example.taxCents)}</td>
                  </tr>
                  <tr className="pp-table-total">
                    <th scope="row">Total</th>
                    <td>{moneyLabel(example.totalCents)}</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <p className="pp-honest mt-3">{HONESTY_LINE}</p>
          </div>
        </div>
      </section>

      <section className="pp-section" aria-labelledby="policy-title">
        <div className="pp-wrap pp-split">
          <div>
            <h2 id="policy-title" className="pp-title">
              Policies
            </h2>
            <p className="mt-2">
              <span className="pp-tag">{POLICY_LABEL}</span>
            </p>
          </div>
          <ul className="pp-list pp-list-2">
            {POLICIES.map((policy) => (
              <li key={policy.title}>
                <h3 className="pp-subtitle">{policy.title}</h3>
                <p className="pp-muted mt-1">{policy.text}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="pp-section pp-band-mist" aria-labelledby="faq-title">
        <div className="pp-wrap pp-split">
          <h2 id="faq-title" className="pp-title">
            Questions guests ask
          </h2>
          <ul className="pp-list pp-list-2">
            {FAQ.map((item) => (
              <li key={item.question}>
                <h3 className="pp-subtitle">{item.question}</h3>
                <p className="pp-muted mt-1">{item.answer}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>
    </Shell>
  );
}
