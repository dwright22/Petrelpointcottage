import type { ReactNode } from 'react';
import { Document } from '../document';
import { siteViewport } from '../site-metadata';

export const viewport = siteViewport;

/** The home page opens with a photo across the whole window, and the header lies over it. */
export default function HomeLayout({ children }: { children: ReactNode }) {
  return <Document bodyClass="pp pp-overlay">{children}</Document>;
}
