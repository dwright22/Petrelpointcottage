import { PRICE_LABEL, moneyLabel, type Unit } from '@/lib/booking';

/**
 * The bar a phone keeps above the sample strip on a place's page: the lowest
 * rate and a way down to the booking box. This is its plain version. The
 * planner puts the total on it once dates are picked, in a later slice.
 */
export function StayBar({ home }: { home: Unit }) {
  const lowest = Math.min(home.rate.low, home.rate.high);
  return (
    <div className="pp-bar" data-stay-bar="">
      <p>
        <strong data-bar-main="">{`From ${moneyLabel(lowest)} a night`}</strong>
        <small data-bar-sub="">{PRICE_LABEL}</small>
      </p>
      <a href="#book" className="pp-btn pp-btn-sm" data-bar-go="">
        See rates
      </a>
    </div>
  );
}
