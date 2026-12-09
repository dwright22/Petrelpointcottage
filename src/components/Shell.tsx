import type { ReactNode } from 'react';
import type { PageId } from '@/lib/site';
import { Chat } from './Chat';
import { Footer } from './Footer';
import { Header } from './Header';
import { SampleStrip } from './SampleStrip';

interface ShellProps {
  /** Which menu link is the current page. */
  current?: PageId;
  /** The phone booking bar, on the pages that have one. */
  bar?: ReactNode;
  children: ReactNode;
}

/**
 * Everything a page has around its own content: the skip link, the dock, the
 * header, the main part and the footer. The html and body tags belong to the
 * three root layouts (src/app/document.tsx).
 *
 * Everything fixed to the bottom of the window lives in one "dock": the
 * sample strip, the phone booking bar and the message button. They are
 * stacked in one column, so none of them can cover another.
 */
export function Shell({ current, bar, children }: ShellProps) {
  return (
    <>
      <a href="#main" className="pp-skip">
        Skip to content
      </a>
      <div className="pp-dock">
        <SampleStrip />
        {bar}
        <Chat />
      </div>
      <Header current={current} />
      <main id="main" tabIndex={-1}>
        {children}
      </main>
      <Footer />
    </>
  );
}
