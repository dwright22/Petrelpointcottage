'use client';

import { DEFAULT_GUESTS } from '@/lib/booking';
import type { GuestsView } from '@/lib/box-state';

/** The stepper before a planner has started: two guests, and nothing marked off yet. It is what the server sends. */
export const GUESTS_AT_REST: GuestsView = { count: DEFAULT_GUESTS, fewerOff: false, moreOff: false };

interface GuestStepperProps {
  /** Makes the ids on this page unique. */
  id: string;
  /** The line under the word "Guests". */
  note: string;
  /** The number, and which of the two buttons has nothing to do. */
  guests: GuestsView;
  /** A press on the fewer (-1) or the more (1) button. */
  onStep?: (by: -1 | 1) => void;
}

/**
 * Guests: a minus button, the number, a plus button. A button with nothing
 * to do stays in the Tab order, marked aria-disabled, so the focus is never
 * lost from it; a press on it says why nothing happened. Only shown while
 * the planner is running.
 */
export function GuestStepper({ id, note, guests, onStep }: GuestStepperProps) {
  return (
    <div className="pp-guests" role="group" aria-labelledby={`${id}-label`} data-guests-group="">
      <p id={`${id}-label`}>
        <b>Guests</b>
        <small>{note}</small>
      </p>
      <div className="pp-stepper">
        <button type="button" className="pp-step" data-guests-step="-1" aria-label="Fewer guests" aria-disabled={guests.fewerOff ? 'true' : undefined} onClick={() => onStep?.(-1)}>
          <svg className="pp-icon" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
            <path d="M3 8h10" />
          </svg>
        </button>
        <span className="pp-stepper-count" data-guests="">
          {guests.count}
        </span>
        <button type="button" className="pp-step" data-guests-step="1" aria-label="More guests" aria-disabled={guests.moreOff ? 'true' : undefined} onClick={() => onStep?.(1)}>
          <svg className="pp-icon" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
            <path d="M3 8h10M8 3v10" />
          </svg>
        </button>
      </div>
    </div>
  );
}
