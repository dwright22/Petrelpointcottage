'use client';

import type { KeyboardEvent, MouseEvent } from 'react';
import { MIN_NIGHTS, WEEKDAYS } from '@/lib/booking';
import type { BoxView, DayView } from '@/lib/box-state';

interface StayCalendarProps {
  /** The month to draw, or null before the planner has started: the empty frame. */
  view: Pick<BoxView, 'monthTitle' | 'weeks' | 'earlierOff' | 'laterOff' | 'hint' | 'hintRefused'> | null;
  /** A press on a day. */
  onDay?: (iso: string) => void;
  /** A key pressed on a day. `from` is that day, or empty when the key was pressed somewhere else in the month. */
  onKey?: (event: KeyboardEvent<HTMLElement>, from: string) => void;
  /** The earlier (-1) or later (1) month button. */
  onMonth?: (by: -1 | 1) => void;
}

/** The day a press or a key landed on: the date of the nearest day button, or empty. */
function dayOf(target: EventTarget): string {
  const button = target instanceof Element ? target.closest<HTMLElement>('button[data-iso]') : null;
  return button?.dataset.iso ?? '';
}

function Day({ day }: { day: DayView }) {
  if (!day.button) {
    // Outside the calendar: plain text, with its reason for anyone reading the grid cell by cell.
    return (
      <td>
        <span className="pp-day-off">
          <span>{day.number}</span>
          <span className="pp-sr">{day.suffix}</span>
        </span>
      </td>
    );
  }
  // One day in the month is in the Tab order; the arrow keys move between the rest.
  // A day that cannot be pressed stays a button, marked aria-disabled, so the focus can reach it and a press says why.
  // The number is the only text in the button, so what is on show is part of the spoken name.
  // "In" and "Out" under it come from the stylesheet (data-role); the name already says them.
  return (
    <td>
      <button
        type="button"
        className="pp-day"
        data-iso={day.iso}
        tabIndex={day.tabStop ? 0 : -1}
        aria-label={day.name}
        aria-disabled={day.off ? 'true' : undefined}
        data-booked={day.booked ? '' : undefined}
        data-role={day.role ?? undefined}
      >
        <span className="pp-day-num">{day.number}</span>
      </button>
    </td>
  );
}

/**
 * The month calendar in the booking box: one button a day, each with its
 * full spoken name. Before the planner starts it is the empty frame, and it
 * is only shown while the planner is running.
 */
export function StayCalendar({ view, onDay, onKey, onMonth }: StayCalendarProps) {
  const press = (event: MouseEvent<HTMLElement>): void => {
    const iso = dayOf(event.target);
    if (iso) onDay?.(iso);
  };
  return (
    <div className="pp-cal" data-cal="">
      <div className="pp-cal-head">
        <button type="button" className="pp-cal-step" data-cal-step="-1" aria-label="Previous month" aria-disabled={view?.earlierOff ? 'true' : undefined} onClick={() => onMonth?.(-1)}>
          <svg className="pp-icon" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
            <path d="M10 3L5 8l5 5" />
          </svg>
        </button>
        <h3 className="pp-cal-title" id="pp-cal-title" data-cal-title="">
          {view?.monthTitle}
        </h3>
        <button type="button" className="pp-cal-step" data-cal-step="1" aria-label="Next month" aria-disabled={view?.laterOff ? 'true' : undefined} onClick={() => onMonth?.(1)}>
          <svg className="pp-icon" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
            <path d="M6 3l5 5l-5 5" />
          </svg>
        </button>
      </div>
      <table className="pp-cal-grid" role="grid" aria-labelledby="pp-cal-title" aria-describedby="pp-cal-hint">
        <thead>
          <tr>
            {WEEKDAYS.map((name) => (
              <th key={name} scope="col">
                <span aria-hidden="true">{name.slice(0, 2)}</span>
                <span className="pp-sr">{name}</span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody data-cal-days="" onClick={press} onKeyDown={(event) => onKey?.(event, dayOf(event.target))}>
          {view?.weeks.map((week, row) => (
            // A week is always the same seven days of the month on show, so its place in the month names it.
            <tr key={row}>{week.map((day, column) => (day ? <Day key={day.iso} day={day} /> : <td key={`gap-${column}`} />))}</tr>
          ))}
        </tbody>
      </table>
      {/* Under the month, so the days never move under a finger when these words change. */}
      <p className="pp-cal-hint" id="pp-cal-hint" data-cal-hint="" data-refused={view?.hintRefused ? '' : undefined}>
        {view?.hint ?? 'Pick your check-in date.'}
      </p>
      <ul className="pp-cal-key">
        <li>
          <span className="pp-cal-swatch is-booked" aria-hidden="true">
            12
          </span>
          {' Booked'}
        </li>
        <li>
          <span className="pp-cal-swatch is-stay" aria-hidden="true">
            In
          </span>
          {' Your stay'}
        </li>
        <li>{`Shortest stay: ${MIN_NIGHTS} nights`}</li>
      </ul>
    </div>
  );
}
