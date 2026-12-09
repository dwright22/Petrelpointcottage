'use client';

import { useEffect, useRef } from 'react';
import { writeAddress } from '@/lib/address';
import type { Stay } from '@/lib/booking';

/**
 * Keeps the stay in the page address, so the link can be shared. It writes
 * after each change to the stay or the day, in an effect: the address is
 * never read or written while drawing.
 *
 * `onTried` hears whether the address is up to date, and only after a try
 * that was made. When the address already says the stay there is nothing to
 * write and nothing to report (see writeAddress in ../lib/address).
 *
 * The address goes nowhere: it is rewritten in place in this browser, and no
 * request is made.
 */
export function useAddress(stay: Stay | null, today: string | null, onTried?: (upToDate: boolean) => void): void {
  const refused = useRef(false);
  const latest = useRef(onTried);
  useEffect(() => {
    latest.current = onTried;
  });

  useEffect(() => {
    if (stay === null || today === null) return;
    const tried = writeAddress(
      stay,
      today,
      {
        location: window.location,
        history: window.history,
        warn: (message, error) => console.warn(message, error),
      },
      refused.current,
    );
    if (tried === null) return;
    refused.current = tried.refused;
    latest.current?.(tried.upToDate);
  }, [stay, today]);
}
