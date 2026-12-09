import Link from 'next/link';
import { BASE, BUSINESS, NAV, STAY_PATH, type PageId } from '@/lib/site';

/** A plain menu on every page. `current` is the page the menu marks as the one you are on. */
export function Header({ current }: { current?: PageId }) {
  return (
    <header className="pp-header">
      <div className="pp-wrap pp-header-row">
        <Link href={`${BASE}/`} prefetch={false} className="pp-logo">
          <svg viewBox="0 0 40 40" aria-hidden="true" focusable="false">
            <circle className="pp-mark-sun" cx="20" cy="20" r="20" />
            <path className="pp-mark-bird" d="M8 19c4-5 8-5 12 0c4-5 8-5 12 0" />
            <path className="pp-mark-sea" d="M11 28h18" />
          </svg>
          <span>
            {BUSINESS.short}
            <small>{BUSINESS.tagline}</small>
          </span>
          <span className="pp-sr">, home</span>
        </Link>

        <nav aria-label="Main" className="pp-nav">
          {NAV.map((link) => (
            <Link key={link.id} href={link.href} prefetch={false} className="pp-nav-link" aria-current={current === link.id ? 'page' : undefined}>
              {link.label}
            </Link>
          ))}
          <a href={BUSINESS.phoneHref} className="pp-nav-link pp-nav-phone">
            {BUSINESS.phone}
          </a>
          <Link href={STAY_PATH} prefetch={false} className="pp-btn pp-btn-sm pp-nav-book">
            Check dates
          </Link>
        </nav>
      </div>
    </header>
  );
}
