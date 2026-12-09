'use client';

import Link from 'next/link';
import { type ChangeEvent, type RefObject, useCallback, useState } from 'react';
import { GUESTS_AT_REST, GuestStepper } from './GuestStepper';
import { PlannerBoundary } from './PlannerBoundary';
import { useAddress } from '@/hooks/useAddress';
import { useSpeaker } from '@/hooks/useSpeaker';
import { useToday } from '@/hooks/useToday';
import { MAX_GUESTS, MIN_NIGHTS, PRICES_LABEL, UNITS, moneyLabel } from '@/lib/booking';
import { type FinderAction, type FinderState, finderReduce, finderStart, finderView } from '@/lib/finder-state';
import { unitPath } from '@/lib/planner';

interface StayFinderProps {
  /** The id of the heading, which the page's section is labelled by. */
  headingId: string;
  /** Keep the whole block out of sight until the planner is running (the Stay page, which lists every place itself). */
  scriptOnly?: boolean;
}

interface FinderBlockProps extends StayFinderProps {
  /** The dates check as it stands, or null before the planner has started: the plain list of places. */
  state: FinderState | null;
  dispatch?: (action: FinderAction) => void;
  /** The line that is read out. The page writes its words in (see useSpeaker). */
  status?: RefObject<HTMLParagraphElement | null>;
}

/**
 * The block as it is drawn, from the dates check it is handed. With none it
 * is the plain version: the list of places, each a plain link with its
 * lowest rate, and the date fields put away by the stylesheet.
 */
export function FinderBlock({ headingId, scriptOnly = false, state, dispatch, status }: FinderBlockProps) {
  const view = state === null ? null : finderView(state);

  const onDates = (field: 'checkIn' | 'checkOut') => (event: ChangeEvent<HTMLInputElement>) => {
    if (view === null) return;
    const dates = { checkIn: view.checkIn, checkOut: view.checkOut, [field]: event.target.value };
    // A field that is still half typed has no value, the same as before: there is nothing new to say.
    if (dates.checkIn === view.checkIn && dates.checkOut === view.checkOut) return;
    dispatch?.({ type: 'dates', ...dates });
  };
  // A date that was not read out while it was being typed is read out when its field is left (see finder-state).
  const onLeft = (): void => dispatch?.({ type: 'left' });

  return (
    <div
      className={scriptOnly ? 'pp-quick pp-quick-line' : 'pp-quick'}
      data-plan=""
      data-stay-finder=""
      data-enhanced-only={scriptOnly ? '' : undefined}
      data-enhanced={view ? '' : undefined}
    >
      <div>
        <h2 id={headingId} className="pp-title">
          <span data-plain-only="">Start with a place</span>
          <span data-enhanced-only="">Check your dates</span>
        </h2>
        <p className="pp-muted mt-2" data-plain-only="">
          {`Pick one to see its photos and its rates. The shortest stay is ${MIN_NIGHTS} nights.`}
        </p>
        <p className="pp-muted mt-2" data-enhanced-only="">
          {`Pick your dates and guests to see which places are free and the whole price. The shortest stay is ${MIN_NIGHTS} nights.`}
        </p>
        <p className="mt-2">
          <span className="pp-tag">{PRICES_LABEL}</span>
        </p>

        {/* The fields have no name and are in no form: the dates stay in this browser. */}
        <div className="pp-finder mt-3" role="group" aria-labelledby={headingId} data-enhanced-only="">
          <div className="pp-field">
            <label htmlFor="pf-in">Check-in</label>
            <input
              className="pp-input"
              id="pf-in"
              type="date"
              autoComplete="off"
              aria-describedby="pf-status"
              data-finder-in=""
              value={view?.checkIn ?? ''}
              min={view?.inMin}
              max={view?.inMax}
              onChange={onDates('checkIn')}
              onBlur={onLeft}
            />
          </div>
          <div className="pp-field">
            <label htmlFor="pf-out">Check-out</label>
            <input
              className="pp-input"
              id="pf-out"
              type="date"
              autoComplete="off"
              aria-describedby="pf-status"
              data-finder-out=""
              value={view?.checkOut ?? ''}
              min={view?.outMin}
              max={view?.outMax}
              onChange={onDates('checkOut')}
              onBlur={onLeft}
            />
          </div>
          <GuestStepper id="pf-guests" note={`Our biggest place sleeps ${MAX_GUESTS}`} guests={view?.guests ?? GUESTS_AT_REST} onStep={(by) => dispatch?.({ type: 'guests', by })} />
        </div>
        {/* Always in the page and drawn empty, so words written in later are read out. While it is empty it takes no room and is not shown. */}
        <p ref={status} className="pp-notice mt-3" id="pf-status" role="status" aria-live="polite" data-finder-status=""></p>
      </div>

      <ul className="pp-quick-list">
        {UNITS.map((home) => {
          const row = view?.rows.find((each) => each.unit.id === home.id);
          return (
            <li key={home.id}>
              <Link href={row?.href ?? unitPath(home.id)} prefetch={false} className="pp-quick-item" data-unit={home.id} data-state={row?.state}>
                <span>{home.name}</span>
                <span data-unit-text="">{row?.text ?? `From ${moneyLabel(Math.min(home.rate.low, home.rate.high))}`}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/**
 * The dates check, running. It starts in an effect, once the page is in the
 * browser: the first moment today's date and the page address can be read.
 */
function Finder({ headingId, scriptOnly }: StayFinderProps) {
  const [state, setState] = useState<FinderState | null>(null);

  const dispatch = useCallback((action: FinderAction): void => {
    setState((before) => (before === null ? before : finderReduce(before, action)));
  }, []);

  useToday((today, arrival) => {
    if (arrival === 'start') setState(finderStart(window.location.search, today));
    // A page restored from history, or left open overnight: the fields' limits move and the dates are checked again.
    else dispatch({ type: 'return', today, restored: arrival === 'restored' });
  });

  // This block has no line about sharing the link, so there is nothing to change when the address cannot be written.
  useAddress(state?.stay ?? null, state?.today ?? null);
  const status = useSpeaker<HTMLParagraphElement>(state?.spoken ?? null);

  return <FinderBlock headingId={headingId} scriptOnly={scriptOnly} state={state} dispatch={dispatch} status={status} />;
}

/**
 * "Which places are free for my dates?" on the home page and the Stay page.
 *
 * What the server sends, and what is on show until the planner starts, is
 * the list of places, each a plain link with its lowest rate (or nothing at
 * all on the Stay page, which lists every place itself). Once it is running
 * it also takes two dates and the guests, says for each place whether it is
 * free and what the whole stay costs, and each free place links to its page
 * with the dates filled in. Nothing is sent anywhere.
 */
export function StayFinder({ headingId, scriptOnly = false }: StayFinderProps) {
  return (
    <PlannerBoundary what="The dates check" plain={<FinderBlock headingId={headingId} scriptOnly={scriptOnly} state={null} />}>
      <Finder headingId={headingId} scriptOnly={scriptOnly} />
    </PlannerBoundary>
  );
}
