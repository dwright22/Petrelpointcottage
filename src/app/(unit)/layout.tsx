import type { ReactNode } from 'react';
import { Document } from '../document';
import { siteViewport } from '../site-metadata';

export const viewport = siteViewport;

/** A place to stay. A phone keeps a booking bar at the bottom of the window, so the page leaves room for it. */
export default function UnitLayout({ children }: { children: ReactNode }) {
  return <Document bodyClass="pp pp-has-bar">{children}</Document>;
}
