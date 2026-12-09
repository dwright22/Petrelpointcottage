'use client';

import type { MouseEvent } from 'react';
import { useStay } from './StayProvider';
import { PRICE_LABEL, moneyLabel, type Unit } from '@/lib/booking';
import { barTarget, boxView } from '@/lib/box-state';

/**
 * The bar a phone keeps above the sample strip on a place's page. Until the
 * planner starts it is the lowest rate and a link down to the booking box.
 * Once it is running it carries the total for the dates picked, and its
 * button goes to the next thing to do: the box, then the name field, then
 * the sample confirmation.
 *
 * It is always a real link to the box, so it works with no script and if
 * the planner stops.
 */
export function StayBar({ home }: { home: Unit }) {
  const stay = useStay();
  const words = stay ? boxView(stay.box).bar : { main: `From ${moneyLabel(Math.min(home.rate.low, home.rate.high))} a night`, sub: PRICE_LABEL, action: 'See rates' };

  const go = (event: MouseEvent<HTMLAnchorElement>): void => {
    // With no price yet the link goes to the box, as it does with no script.
    if (!stay || barTarget(stay.box) === null) return;
    event.preventDefault();
    stay.dispatch({ type: 'bar' });
  };

  return (
    <div className="pp-bar" data-stay-bar="">
      <p>
        <strong data-bar-main="">{words.main}</strong>
        <small data-bar-sub="">{words.sub}</small>
      </p>
      <a href="#book" className="pp-btn pp-btn-sm" data-bar-go="" onClick={go}>
        {words.action}
      </a>
    </div>
  );
}
