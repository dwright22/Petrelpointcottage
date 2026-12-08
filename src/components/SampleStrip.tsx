import { BOOK_CALL_URL, BUSINESS, STUDIO_URL } from '@/lib/site';

/**
 * The Paceline label every sample site keeps. It stays at the bottom of the
 * window, links back to the studio, and carries the studio's one button: a
 * plain link to the page where a call is booked. Nothing is embedded.
 */
export function SampleStrip() {
  return (
    <aside className="sample-strip on-dark" aria-label="About this sample site">
      <div className="pp-wrap sample-strip-row">
        <p>
          Sample site by <a href={`${STUDIO_URL}/#work`}>Paceline Studio</a>
          {'. '}
          <span className="sample-strip-more">{`${BUSINESS.name} is a made-up business.`}</span>
        </p>
        <a href={BOOK_CALL_URL} className="btn btn-cream btn-sm">
          Book a free call
        </a>
      </div>
    </aside>
  );
}
