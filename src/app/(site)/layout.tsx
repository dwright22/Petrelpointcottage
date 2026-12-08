import type { ReactNode } from 'react';
import '@/styles/site.css';
import { siteMetadata } from '../site-metadata';

export const metadata = siteMetadata;

export default function SiteLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body className="pp">{children}</body>
    </html>
  );
}
