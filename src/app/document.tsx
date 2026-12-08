import type { ReactNode } from 'react';
import { preload } from 'react-dom';
import '@/styles/petrel.css';
import { FONT_PRELOADS } from './site-metadata';

/**
 * The html and body tags, shared by the three root layouts and the 404 page.
 * The site has three root layouts because the body carries a class that
 * differs by kind of page, and a root layout is the only place that can set it.
 *
 * Both fonts are asked for early with React's preload, which writes one
 * <link rel="preload"> for each at the top of the head. A link tag written
 * here by hand would be sent twice: once in place and once hoisted.
 */
export function Document({ bodyClass, children }: { bodyClass: string; children: ReactNode }) {
  for (const href of FONT_PRELOADS) preload(href, { as: 'font', type: 'font/woff2', crossOrigin: 'anonymous' });
  return (
    <html lang="en">
      <body className={bodyClass}>{children}</body>
    </html>
  );
}
