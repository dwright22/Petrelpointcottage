import Link from 'next/link';
import { Photo } from '@/components/Photo';
import { Shell } from '@/components/Shell';
import { SiteMap } from '@/components/SiteMap';
import { AIRPORT, BUSINESS, DIRECTIONS, NEARBY, STAY_PATH } from '@/lib/site';
import { pageMetadata } from '../../site-metadata';

export const metadata = pageMetadata(
  'Location | Petrel Point Cottages',
  'Petrel Point Cottages is at the end of Point Road in Port Maren, 35 minutes from Maren Bay International. Directions and what is close by. A sample guesthouse site by Paceline Studio.',
);

/** The places the map numbers, in the order of its numbers. */
const KEY: readonly { name: string; note: string; home?: boolean }[] = [
  { name: AIRPORT.name, note: `${AIRPORT.minutes} minutes by car` },
  { name: `${BUSINESS.town} harbour`, note: "8 minutes' walk" },
  { name: 'Saltwind Table', note: "10 minutes' walk" },
  { name: BUSINESS.name, note: `The end of ${BUSINESS.street}`, home: true },
  { name: 'Almond Bay', note: "5 minutes' walk" },
];

/** Location: a drawn map, the way from the airport, and what is close by. */
export default function LocationPage() {
  return (
    <Shell current="location">
      <section className="pp-pagehead" aria-labelledby="location-title">
        <div className="pp-wrap">
          <h1 id="location-title" className="pp-display">
            On the point, above the harbour
          </h1>
          <p className="pp-lead mt-3">
            {`${BUSINESS.street}, ${BUSINESS.town}. ${AIRPORT.minutes} minutes by car from ${AIRPORT.name}, and a short walk to everything else.`}
          </p>
          <p className="mt-2">
            <span className="pp-tag">Sample address and phone number</span>
          </p>
        </div>
      </section>

      <section className="pp-section-tight" aria-label="Map">
        <div className="pp-wrap">
          <div className="pp-split">
            <ol className="pp-key" aria-label="Places on the map">
              {KEY.map((place, index) => (
                <li key={place.name}>
                  <span className={place.home ? 'pp-key-num pp-key-num-home' : 'pp-key-num'} aria-hidden="true">
                    {index + 1}
                  </span>
                  <span>
                    <strong className="block">{place.name}</strong>
                    <span className="pp-muted text-sm">{place.note}</span>
                  </span>
                </li>
              ))}
            </ol>
            <SiteMap />
          </div>
        </div>
      </section>

      <section className="pp-section pp-band-mist" aria-labelledby="drive-title">
        <div className="pp-wrap pp-around">
          <div>
            <h2 id="drive-title" className="pp-title">
              {`From ${AIRPORT.name}`}
            </h2>
            <p className="pp-muted mt-2">{`${AIRPORT.minutes} minutes by car. There is free parking inside the gate.`}</p>
            <ol className="pp-steps mt-4">
              {DIRECTIONS.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
            <p className="mt-4">
              {'Arriving late? Call '}
              <a href={BUSINESS.phoneHref} className="pp-link">
                {BUSINESS.phone}
              </a>
              {' and we will leave the gate light on.'}
            </p>
          </div>
          <div className="pp-path-photo">
            <Photo id="path" sizes="(min-width: 76rem) 28rem, (min-width: 60rem) 40vw, 100vw" upTo={480} />
          </div>
        </div>
      </section>

      <section className="pp-section" aria-labelledby="near-title">
        <div className="pp-wrap pp-split">
          <div>
            <h2 id="near-title" className="pp-title">
              Close by
            </h2>
            <p className="pp-muted mt-2">All on foot from the gate.</p>
            <p className="mt-3">
              <Link href={STAY_PATH} prefetch={false} className="pp-btn">
                Check dates
              </Link>
            </p>
          </div>
          <ul className="pp-places">
            {NEARBY.map((place) => (
              <li key={place.name} className="pp-place">
                <h3 className="pp-subtitle">
                  {place.href ? (
                    <a href={place.href} className="pp-link">
                      {`Dinner at ${place.name}`}
                    </a>
                  ) : (
                    place.name
                  )}
                </h3>
                <p className="pp-place-away">{place.away}</p>
                <p className="pp-muted">{place.what}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>
    </Shell>
  );
}
