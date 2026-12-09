'use client';

import { useEffect, useRef } from 'react';
import { todayIso } from '@/lib/today';

/**
 * How the page came to be in front of the visitor: it has just started, it
 * came back into view (the tab was shown again), or it was restored from the
 * browser's history with whatever it held.
 */
export type Arrival = 'start' | 'shown' | 'restored';

/**
 * Hands the callback today's date, in the visitor's own time zone: once when
 * the page has started in the browser, and again each time it comes back
 * into view, so a page left open overnight does not go on offering yesterday.
 *
 * The clock is only ever read in an effect or an event, never while drawing:
 * the server does not know the visitor's day, so the first draw in the
 * browser has to be the same dateless page the server sent.
 */
export function useToday(onDay: (today: string, arrival: Arrival) => void): void {
  // The newest callback, so the listeners are put on once and never call a stale one.
  const latest = useRef(onDay);
  useEffect(() => {
    latest.current = onDay;
  });

  useEffect(() => {
    const tell = (arrival: Arrival): void => latest.current(todayIso(new Date()), arrival);
    const onPageShow = (event: PageTransitionEvent): void => tell(event.persisted ? 'restored' : 'shown');
    const onVisibility = (): void => {
      if (document.visibilityState === 'visible') tell('shown');
    };
    tell('start');
    window.addEventListener('pageshow', onPageShow);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('pageshow', onPageShow);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);
}
