import Link from 'next/link';
import { DIRECT_LABEL } from '@/lib/booking';
import { AIRPORT, BASE, BUSINESS, NAV, SALTWIND_HREF } from '@/lib/site';

export function Footer() {
  return (
    <footer className="pp-footer on-dark">
      <div className="pp-wrap grid gap-5 pt-8 md:grid-cols-2 lg:grid-cols-4">
        <div>
          <p className="pp-footer-name">{BUSINESS.name}</p>
          <p className="pp-muted mt-2">Six places to stay on the point at {BUSINESS.town}.</p>
          <p className="mt-2">
            <span className="pp-sun">{DIRECT_LABEL}</span>
          </p>
        </div>
        <div>
          <h2>Find us</h2>
          <p>
            {BUSINESS.street}, {BUSINESS.town}
          </p>
          <p className="pp-muted">
            {AIRPORT.minutes} minutes from {AIRPORT.name}
          </p>
          <p>
            <a href={BUSINESS.phoneHref} className="pp-link pp-footer-tel">
              {BUSINESS.phone}
            </a>
          </p>
        </div>
        <div>
          <h2>Your stay</h2>
          <p>Check-in from {BUSINESS.checkIn}</p>
          <p>Check-out by {BUSINESS.checkOut}</p>
          <p className="pp-muted">
            Dinner at{' '}
            <a href={SALTWIND_HREF} className="pp-link">
              Saltwind Table
            </a>
            , 10 minutes&apos; walk
          </p>
        </div>
        <nav aria-label="Footer">
          <h2>Pages</h2>
          <ul>
            <li>
              <Link href={`${BASE}/`} prefetch={false} className="pp-link">
                Home
              </Link>
            </li>
            {NAV.map((link) => (
              <li key={link.id}>
                <Link href={link.href} prefetch={false} className="pp-link">
                  {link.id === 'rates' ? 'Rates and policies' : link.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <p className="pp-muted text-xs md:col-span-2 lg:col-span-4">
          {BUSINESS.name} is a made-up business. The places to stay, prices, policies, reviews, address and phone number are samples, and no booking
          is taken here.
        </p>
      </div>
    </footer>
  );
}
