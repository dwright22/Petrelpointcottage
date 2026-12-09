import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { BookingBox } from '@/components/BookingBox';
import { Chat } from '@/components/Chat';
import { Gallery } from '@/components/Gallery';
import { Shell } from '@/components/Shell';
import { StayBar } from '@/components/StayBar';
import { StayProvider } from '@/components/StayProvider';
import { UNITS, unit, type Unit } from '@/lib/booking';
import { BUSINESS, GOOD_TO_KNOW, POLICY_LABEL, RATES_PATH, STAY_PATH, UNIT_INFO, unitInfo, unitPath, type UnitInfo } from '@/lib/site';
import { pageMetadata } from '../../../site-metadata';

interface UnitPageProps {
  params: Promise<{ unit: string }>;
}

// Only the six places exist. Any other address is a 404.
export const dynamicParams = false;

export function generateStaticParams(): { unit: string }[] {
  return UNITS.map((home) => ({ unit: home.id }));
}

/** The place an address names, with its words and photos. An address that names no place gets the 404 page. */
function placeFor(id: string): { home: Unit; info: UnitInfo } {
  const home = unit(id);
  const info = unitInfo(id);
  if (!home || !info) notFound();
  return { home, info };
}

export async function generateMetadata({ params }: UnitPageProps): Promise<Metadata> {
  const { home, info } = placeFor((await params).unit);
  return pageMetadata(
    `${home.name} | Petrel Point Cottages`,
    `${home.name} at Petrel Point Cottages sleeps ${home.sleeps}. ${info.summary} A sample guesthouse site by Paceline Studio.`,
  );
}

/**
 * One place to stay. One column has its photos, what it is like, the facts
 * and a short "Good to know"; the other has the booking box. On phones a bar
 * with the lowest rate stays above the sample strip and leads to the box,
 * and the message button is in the page under the box.
 *
 * The stay being planned is held above the whole page (StayProvider), since
 * the box and the phone bar both show it. It is keyed by the place, and so
 * is the box, so going from one place's page to another starts a new, empty
 * stay with empty fields.
 */
export default async function UnitPage({ params }: UnitPageProps) {
  const { home, info } = placeFor((await params).unit);
  // The other place of the same kind, for the pairs (the two garden rooms, the two studios).
  const twin = UNIT_INFO.find((other) => other.kind === info.kind && other.id !== info.id);
  const twinHome = twin ? UNITS.find((other) => other.id === twin.id) : undefined;

  return (
    <StayProvider key={home.id} unit={home.id}>
      <Shell current="stay" bar={<StayBar home={home} />}>
        <section className="pp-section-tight" aria-labelledby="unit-title">
          <div className="pp-wrap">
            <nav aria-label="Breadcrumb" className="pp-crumbs">
              <Link href={STAY_PATH} prefetch={false}>
                Stay
              </Link>
              <span aria-hidden="true">/</span>
              <span aria-current="page">{home.name}</span>
            </nav>
            <h1 id="unit-title" className="pp-display mt-1">
              {home.name}
            </h1>
            <p className="pp-lead mt-2">{`${info.kind}. Sleeps ${home.sleeps}.`}</p>

            <div className="pp-unit mt-4">
              <div>
                <Gallery name={home.name} shots={info.gallery} />
                <p className="pp-muted mt-2 text-sm">{info.photoNote}</p>

                <section className="pp-unit-part" aria-labelledby="about-title">
                  <h2 id="about-title" className="pp-title">
                    {`About ${home.name}`}
                  </h2>
                  <div className="pp-prose mt-3">
                    {info.about.map((paragraph) => (
                      <p key={paragraph}>{paragraph}</p>
                    ))}
                  </div>
                </section>

                <section className="pp-unit-part" aria-labelledby="facts-title">
                  <h2 id="facts-title" className="pp-title-sm">
                    The facts
                  </h2>
                  <dl className="pp-facts mt-3">
                    {info.facts.map((fact) => (
                      <div key={fact.label}>
                        <dt>{fact.label}</dt>
                        <dd>{fact.value}</dd>
                      </div>
                    ))}
                    <div>
                      <dt>Check-in and check-out</dt>
                      <dd>{`From ${BUSINESS.checkIn}, out by ${BUSINESS.checkOut}`}</dd>
                    </div>
                    <div>
                      <dt>Shared with other guests</dt>
                      <dd>The pool, the garden and the long table</dd>
                    </div>
                  </dl>
                </section>

                <section className="pp-unit-part" aria-labelledby="know-title">
                  <h2 id="know-title" className="pp-title-sm">
                    Good to know
                  </h2>
                  <p className="mt-2">
                    <span className="pp-tag">{POLICY_LABEL}</span>
                  </p>
                  <ul className="pp-bullets mt-3">
                    {GOOD_TO_KNOW.map((line) => (
                      <li key={line}>{line}</li>
                    ))}
                  </ul>
                  <p className="mt-2">
                    <Link href={RATES_PATH} prefetch={false} className="pp-go">
                      Every rate and policy
                    </Link>
                  </p>
                </section>

                {twin && twinHome && (
                  <p className="mt-3">
                    <Link href={unitPath(twin.id)} prefetch={false} className="pp-go">
                      {`See ${twinHome.name}`}
                    </Link>
                  </p>
                )}
              </div>

              <div className="pp-unit-side">
                <BookingBox key={home.id} home={home} />
                {/* On a phone the message button is here, in the page, and not floating over the box. */}
                <div className="pp-chat-flow">
                  <Chat />
                </div>
              </div>
            </div>
          </div>
        </section>
      </Shell>
    </StayProvider>
  );
}
