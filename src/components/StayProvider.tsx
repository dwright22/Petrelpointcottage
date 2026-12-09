'use client';

import { type ReactNode, createContext, useCallback, useContext, useMemo, useState } from 'react';
import { PlannerBoundary } from './PlannerBoundary';
import { useAddress } from '@/hooks/useAddress';
import { type Arrival, useToday } from '@/hooks/useToday';
import { type BoxAction, type BoxState, boxReduce, boxStart } from '@/lib/box-state';

/** The stay being planned on a place's page, and the one way to change it. */
export interface StayStore {
  box: BoxState;
  dispatch: (action: BoxAction) => void;
}

/**
 * Null until the planner has started in the browser, and for good if it
 * cannot start. With null, the booking box and the phone bar show their
 * plain versions, which is also what the server sends.
 */
export const StayContext = createContext<StayStore | null>(null);

export function useStay(): StayStore | null {
  return useContext(StayContext);
}

/** The focus is on a day of the calendar. Read when the page comes back into view, before the month is drawn again. */
function focusInCalendar(): boolean {
  const active = document.activeElement;
  return active instanceof Element && active.closest('[data-stay-box] [data-cal-days]') !== null;
}

/**
 * Holds the one stay a place's page is planning. The booking box and the
 * phone bar are in different parts of the page (the bar is in the dock at
 * the bottom of the window), so the stay lives here, above both.
 *
 * It starts in an effect, once the page is in the browser: that is the first
 * moment today's date and the page address can be read. Nothing here sends
 * anything anywhere.
 */
function Store({ unit, children }: { unit: string; children: ReactNode }) {
  const [box, setBox] = useState<BoxState | null>(null);

  const dispatch = useCallback((action: BoxAction): void => {
    setBox((before) => (before === null ? before : boxReduce(before, action)));
  }, []);

  useToday((today: string, arrival: Arrival) => {
    if (arrival !== 'start') {
      // A page left open overnight. The box takes no notice when the day has not changed.
      dispatch({ type: 'today', today, focusInCalendar: focusInCalendar() });
      return;
    }
    const started = boxStart(unit, window.location.search, today);
    if (started === null) {
      // Leave the plain box as it is, and say why.
      console.error(`[petrel] The stay planner did not start, so the plain rates stay on show. This page is for a place that is not on the list: ${unit}.`);
      return;
    }
    setBox(started);
  });

  // The page only says the link can be shared while the address is up to date.
  useAddress(box?.stay ?? null, box?.today ?? null, (upToDate) => dispatch({ type: 'address', upToDate }));

  const store = useMemo<StayStore | null>(() => (box === null ? null : { box, dispatch }), [box, dispatch]);
  return <StayContext value={store}>{children}</StayContext>;
}

/**
 * Wraps a place's page. Give it a key of the place's id as well, so moving
 * from one place's page to another starts a new, empty stay.
 *
 * If the planner breaks, the page is drawn again without it: every part goes
 * back to its plain version (see PlannerBoundary).
 */
export function StayProvider({ unit, children }: { unit: string; children: ReactNode }) {
  return (
    <PlannerBoundary what="The stay planner" plain={children}>
      <Store unit={unit}>{children}</Store>
    </PlannerBoundary>
  );
}
