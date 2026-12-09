import Link from 'next/link';
import { MIN_NIGHTS, PRICES_LABEL, UNITS } from '@/lib/booking';
import { fromLabel, unitPath } from '@/lib/site';

interface StayFinderProps {
  /** The id of the heading, which the page's section is labelled by. */
  headingId: string;
  /** Leave the whole block out when the planner is not running (the Stay page, which lists every place itself). */
  scriptOnly?: boolean;
}

/**
 * "Which places are free for my dates?" on the home page and the Stay page,
 * in its plain version: the list of places, each a plain link with its
 * lowest rate. The dates check is built on this markup in a later slice, as
 * a client component.
 */
export function StayFinder({ headingId, scriptOnly = false }: StayFinderProps) {
  if (scriptOnly) return null;
  return (
    <div className="pp-quick" data-plan="" data-stay-finder="">
      <div>
        <h2 id={headingId} className="pp-title">
          <span data-plain-only="">Start with a place</span>
        </h2>
        <p className="pp-muted mt-2" data-plain-only="">
          {`Pick one to see its photos and its rates. The shortest stay is ${MIN_NIGHTS} nights.`}
        </p>
        <p className="mt-2">
          <span className="pp-tag">{PRICES_LABEL}</span>
        </p>
        {/* Always in the page, so words put in it later are read out. While it is empty it takes no room and is not shown. */}
        <p className="pp-notice mt-3" id="pf-status" role="status" aria-live="polite" data-finder-status=""></p>
      </div>

      <ul className="pp-quick-list">
        {UNITS.map((home) => (
          <li key={home.id}>
            <Link href={unitPath(home.id)} prefetch={false} className="pp-quick-item" data-unit={home.id}>
              <span>{home.name}</span>
              <span data-unit-text="">{fromLabel(home).replace(' a night', '')}</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
