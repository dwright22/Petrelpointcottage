import Link from 'next/link';
import { Photo } from '@/components/Photo';
import { Shell } from '@/components/Shell';
import { StayFinder } from '@/components/StayFinder';
import { DIRECT_LABEL, DIRECT_PERCENT, PRICES_LABEL, unit } from '@/lib/booking';
import { photoSet } from '@/lib/photos';
import {
  AIRPORT,
  BUSINESS,
  CHAPTERS,
  HERO_LINE,
  LOCATION_PATH,
  PROMISES,
  REVIEWS,
  REVIEWS_LABEL,
  SALTWIND_HREF,
  STAY_PATH,
  fromLabel,
  rateGroups,
  unitInfo,
  unitPath,
} from '@/lib/site';
import { pageMetadata } from '../site-metadata';

export const metadata = pageMetadata(
  'Petrel Point Cottages | Six places to stay in Port Maren',
  'Two garden rooms, two sea view studios, a cottage and a house on the point at Port Maren. See the whole price before you book. A sample guesthouse site by Paceline Studio.',
);

// A photo across the whole window. A phone shows the middle of it, taller than it is wide, so it asks for a wider file than its own width.
const FULL_WIDTH = '(min-width: 48rem) 100vw, 150vw';

/**
 * Home. One photo across the whole window with the name on it, a list of
 * places lapping its foot, then the place told in three photo chapters (the
 * pool, the sea, the way in) around the cards for the places to stay, the
 * promises, sample reviews and the book-direct line.
 */
export default function HomePage() {
  const cards = rateGroups().map((group) => {
    const first = group.ids[0] ?? '';
    return { group, info: unitInfo(first), homes: group.ids.flatMap((id) => unit(id) ?? []) };
  });
  const [pool, sea, way] = CHAPTERS;
  // The photo at the top: the long villa on wide windows, the tall pool photo on phones.
  const wide = photoSet('hero', 1600);
  const tall = photoSet('pool', 800);

  return (
    <Shell>
      <section className="pp-hero on-dark" aria-labelledby="home-title">
        <picture className="pp-hero-media">
          <source media="(min-width: 48rem)" srcSet={wide.srcset} sizes="100vw" width={wide.width} height={wide.height} />
          <img
            className="pp-hero-img"
            src={tall.src}
            srcSet={tall.srcset}
            sizes="100vw"
            width={tall.width}
            height={tall.height}
            alt={`The pool at ${BUSINESS.name}, with loungers beside the water.`}
            loading="eager"
            fetchPriority="high"
            decoding="async"
          />
        </picture>
        <div className="pp-hero-stage">
          <div className="pp-hero-fade">
            <div className="pp-wrap">
              <h1 id="home-title" className="pp-hero-name">
                {BUSINESS.name}
              </h1>
            </div>
          </div>
        </div>
        <div className="pp-hero-foot">
          <div className="pp-wrap">
            <p className="pp-hero-line">{HERO_LINE}</p>
            <p className="pp-hero-actions mt-2">
              <Link href={STAY_PATH} prefetch={false} className="pp-btn pp-btn-shell">
                Check dates
              </Link>
              <span className="pp-sun">{DIRECT_LABEL}</span>
            </p>
          </div>
        </div>
      </section>

      <section className="pp-lap" aria-labelledby="quick-title">
        <div className="pp-wrap">
          <StayFinder headingId="quick-title" />
        </div>
      </section>

      <section className="pp-section" aria-labelledby="pool-title">
        <div className="pp-wrap pp-story">
          <div className="pp-story-photos">
            <div className="pp-story-main">
              <Photo id={pool.photo} sizes="(min-width: 76rem) 40rem, (min-width: 60rem) 52vw, 100vw" upTo={1200} />
            </div>
            <div className="pp-story-inset">
              <Photo id="lounge" sizes="(min-width: 76rem) 17rem, 22vw" upTo={480} />
            </div>
          </div>
          <div>
            <h2 id="pool-title" className="pp-title">
              {pool.title}
            </h2>
            <p className="pp-lead mt-2">{pool.text}</p>
          </div>
        </div>
      </section>

      <section className="pp-chapter on-dark" aria-labelledby="sea-title">
        <Photo id={sea.photo} sizes={FULL_WIDTH} upTo={1600} />
        <div className="pp-wrap pp-chapter-row">
          <div className="pp-chapter-card">
            <h2 id="sea-title" className="pp-title">
              {sea.title}
            </h2>
            <p className="mt-2">{sea.text}</p>
          </div>
        </div>
      </section>

      <section className="pp-section" aria-labelledby="stay-title">
        <div className="pp-wrap">
          <div className="pp-head">
            <div>
              <h2 id="stay-title" className="pp-title">
                Places to stay
              </h2>
              <p className="pp-lead mt-2">Four kinds of place, six in all. Every one has its own bathroom, air conditioning and Wi-Fi.</p>
            </div>
            <Link href={STAY_PATH} prefetch={false} className="pp-go">
              See all six
            </Link>
          </div>

          <ul className="pp-cards">
            {cards.map(({ group, info, homes }) => (
              <li key={group.label} className="pp-card">
                <div className="pp-card-photo">
                  {info?.gallery[0] && <Photo id={info.gallery[0].photo} sizes="(min-width: 76rem) 33rem, (min-width: 48rem) 45vw, 100vw" upTo={800} />}
                </div>
                <div>
                  <h3 className="pp-card-name">{group.label}</h3>
                  <p className="pp-card-facts mt-1">
                    <span>{info?.kind}</span>
                    <span>{`Sleeps ${group.sleeps}`}</span>
                  </p>
                  <p className="pp-muted mt-2 max-w-prose">{info?.summary}</p>
                  <p className="pp-card-rate mt-2">
                    <span className="pp-card-price">{homes[0] ? fromLabel(homes[0]) : ''}</span>
                    <span className="pp-tag">{PRICES_LABEL}</span>
                  </p>
                  <p className="pp-card-links mt-1">
                    {homes.map((home) => (
                      <Link key={home.id} href={unitPath(home.id)} prefetch={false} className="pp-go">
                        {homes.length > 1 ? home.name : `See ${home.name}`}
                      </Link>
                    ))}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="pp-chapter on-dark" aria-labelledby="way-title">
        <Photo id={way.photo} sizes={FULL_WIDTH} upTo={1600} />
        <div className="pp-wrap pp-chapter-row pp-chapter-end">
          <div className="pp-chapter-card">
            <h2 id="way-title" className="pp-title">
              {way.title}
            </h2>
            <p className="mt-2">{way.text}</p>
            <p className="mt-1">
              <Link href={LOCATION_PATH} prefetch={false} className="pp-go">
                How to find us
              </Link>
            </p>
          </div>
        </div>
      </section>

      <section className="pp-section pp-band-mist" aria-labelledby="around-title">
        <div className="pp-wrap">
          <h2 id="around-title" className="pp-title">
            One pool, one garden, six front doors
          </h2>
          <ul className="pp-points pp-points-3 mt-5">
            {PROMISES.map((promise) => (
              <li key={promise.title} className="pp-point">
                <h3 className="pp-subtitle">{promise.title}</h3>
                <p className="pp-muted mt-1">{promise.text}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="pp-section" aria-labelledby="reviews-title">
        <div className="pp-wrap">
          <div className="pp-head">
            <h2 id="reviews-title" className="pp-title">
              What guests say
            </h2>
            <span className="pp-tag">{REVIEWS_LABEL}</span>
          </div>
          <ul className="pp-quotes">
            {REVIEWS.map((review) => (
              <li key={review.name} className="pp-quote">
                <figure>
                  <blockquote>
                    <p>{review.quote}</p>
                  </blockquote>
                  <figcaption>
                    <strong>{review.name}</strong>
                    <span className="pp-muted block">{review.stayed}</span>
                  </figcaption>
                </figure>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="pp-section-tight" aria-labelledby="direct-title">
        <div className="pp-wrap">
          <div className="pp-direct">
            <div className="pp-direct-row">
              <div>
                <h2 id="direct-title" className="pp-title">
                  {DIRECT_LABEL}
                </h2>
                <p className="mt-2 max-w-prose">
                  {`Book here and ${DIRECT_PERCENT}% comes off every night. You are ${AIRPORT.minutes} minutes from ${AIRPORT.name}, and dinner at `}
                  <a href={SALTWIND_HREF} className="pp-link-ink">
                    Saltwind Table
                  </a>
                  {" is 10 minutes' walk."}
                </p>
              </div>
              <p className="pp-hero-actions">
                <Link href={STAY_PATH} prefetch={false} className="pp-btn pp-btn-ink">
                  Check dates
                </Link>
                <Link href={LOCATION_PATH} prefetch={false} className="pp-go pp-go-ink">
                  How to find us
                </Link>
              </p>
            </div>
          </div>
        </div>
      </section>
    </Shell>
  );
}
