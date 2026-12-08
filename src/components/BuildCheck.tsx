import Link from 'next/link';
import type { ReactNode } from 'react';
import { GuestCounter } from './GuestCounter';

const LINKS = [
  { href: '/', label: 'Home' },
  { href: '/stay/', label: 'Stay' },
  { href: '/rates/', label: 'Rates and policies' },
  { href: '/stay/sea-cottage/', label: 'Sea Cottage' },
];

/** Shared body of the scaffold pages: a heading, the sample label, links and the client component. */
export function BuildCheck({ heading, children }: { heading: string; children?: ReactNode }) {
  return (
    <main className="mx-auto max-w-2xl p-6">
      <p className="text-sm">A sample guesthouse site by Paceline Studio. Petrel Point is a made-up business.</p>
      <h1 className="mt-4 text-4xl">{heading}</h1>
      {children}
      <GuestCounter />
      <nav aria-label="Pages" className="mt-8">
        <ul className="flex flex-wrap gap-4">
          {LINKS.map(({ href, label }) => (
            <li key={href}>
              <Link href={href} prefetch={false} className="underline">
                {label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </main>
  );
}
