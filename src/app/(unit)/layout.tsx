import type { ReactNode } from 'react';
import '@/styles/site.css';
import { siteMetadata } from '../site-metadata';

export const metadata = siteMetadata;

export default function UnitLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body className="pp pp-has-bar">{children}</body>
    </html>
  );
}
