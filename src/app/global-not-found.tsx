import Link from 'next/link';
import { Shell } from '@/components/Shell';
import { BASE, STAY_PATH } from '@/lib/site';
import { Document } from './document';
import { pageMetadata, siteViewport } from './site-metadata';

export const metadata = pageMetadata('Page not found | Petrel Point Cottages', 'There is no page at this address. A sample guesthouse site by Paceline Studio.');
export const viewport = siteViewport;

/**
 * The 404 page for the whole site. It sits outside the three root layouts,
 * so it brings its own html and body.
 */
export default function GlobalNotFound() {
  return (
    <Document bodyClass="pp">
      <Shell>
        <section className="pp-pagehead" aria-labelledby="lost-title">
          <div className="pp-wrap">
            <h1 id="lost-title" className="pp-display">
              Page not found
            </h1>
            <p className="pp-lead mt-3">There is no page at this address.</p>
            <p className="pp-hero-actions mt-3">
              <Link href={`${BASE}/`} prefetch={false} className="pp-btn">
                Go to the home page
              </Link>
              <Link href={STAY_PATH} prefetch={false} className="pp-go">
                See the places to stay
              </Link>
            </p>
          </div>
        </section>
      </Shell>
    </Document>
  );
}
