import Link from 'next/link';
import { Photo } from '@/components/Photo';
import { Shell } from '@/components/Shell';
import { StayFinder } from '@/components/StayFinder';
import { DIRECT_LABEL, MIN_NIGHTS, PRICES_LABEL, UNITS } from '@/lib/booking';
import { RATES_PATH, fromLabel, unitInfo, unitPath } from '@/lib/site';
import { pageMetadata } from '../../site-metadata';

export const metadata = pageMetadata(
  'Places to stay | Petrel Point Cottages',
  'The six places to stay at Petrel Point Cottages: two garden rooms, two sea view studios, Almond Cottage and Petrel House. A sample guesthouse site by Paceline Studio.',
);

/**
 * Stay: all six places, one after another, each with a photo, what it is,
 * how many it sleeps and its lowest example rate. The slot above them is for
 * the dates check, which comes with the planner.
 */
export default function StayPage() {
  return (
    <Shell current="stay">
      <section className="pp-pagehead" aria-labelledby="stay-title">
        <div className="pp-wrap">
          <div className="pp-head">
            <div>
              <h1 id="stay-title" className="pp-display">
                Places to stay
              </h1>
              <p className="pp-lead mt-3">{`Six places, from a room for two to a house for five. The shortest stay is ${MIN_NIGHTS} nights.`}</p>
              <p className="pp-hero-actions mt-3">
                <span className="pp-sun">{DIRECT_LABEL}</span>
                <span className="pp-tag">{PRICES_LABEL}</span>
              </p>
            </div>
            <Link href={RATES_PATH} prefetch={false} className="pp-go">
              Rates and policies
            </Link>
          </div>
        </div>
      </section>

      <section className="pp-section-tight" aria-label="The six places">
        <div className="pp-wrap">
          <div className="pp-finder-slot">
            <StayFinder headingId="finder-title" scriptOnly />
          </div>

          <ul className="pp-stays">
            {UNITS.map((home, index) => {
              const info = unitInfo(home.id);
              const first = info?.gallery[0];
              return (
                <li key={home.id} className="pp-stay">
                  <div className="pp-stay-photo">
                    {first && <Photo id={first.photo} sizes="(min-width: 76rem) 34rem, (min-width: 52rem) 50vw, 100vw" upTo={800} eager={index === 0} />}
                  </div>
                  <div>
                    <p className="pp-eyebrow">{info?.kind}</p>
                    <h2 className="pp-title mt-1">{home.name}</h2>
                    <p className="pp-muted mt-2 max-w-prose">{info?.summary}</p>
                    <p className="pp-stay-row mt-3">
                      <span className="pp-card-price">{fromLabel(home)}</span>
                      <span className="pp-muted">{`Sleeps ${home.sleeps}`}</span>
                    </p>
                    <p className="mt-2">
                      <Link href={unitPath(home.id)} prefetch={false} className="pp-btn pp-btn-line">
                        {`See ${home.name}`}
                      </Link>
                    </p>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      </section>
    </Shell>
  );
}
