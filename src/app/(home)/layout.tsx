import type { ReactNode } from 'react';
import '@/styles/site.css';
import { siteMetadata } from '../site-metadata';

export const metadata = siteMetadata;

export default function HomeLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body className="pp pp-overlay">{children}</body>
    </html>
  );
}
