'use client';

import { useEffect, useState } from 'react';

/**
 * A small client component for the build check. It proves React hydrates
 * and handles a click under the site's content security policy.
 */
export function GuestCounter() {
  const [guests, setGuests] = useState(1);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    setHydrated(true);
  }, []);

  return (
    <div className="mt-6 flex items-center gap-4" data-hydrated={hydrated ? 'true' : 'false'}>
      <p data-testid="guests" aria-live="polite">
        Guests: {guests}
      </p>
      <button
        type="button"
        className="rounded border border-current px-4 py-2"
        onClick={() => setGuests((count) => count + 1)}
      >
        Add a guest
      </button>
    </div>
  );
}
