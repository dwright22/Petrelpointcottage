import type { ReactNode } from 'react';
import { Document } from '../document';
import { siteViewport } from '../site-metadata';

export const viewport = siteViewport;

/** Stay, Rates and Location: the plain pages. */
export default function SiteLayout({ children }: { children: ReactNode }) {
  return <Document bodyClass="pp">{children}</Document>;
}
