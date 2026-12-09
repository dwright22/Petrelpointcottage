import { AIRPORT, BUSINESS } from '@/lib/site';

/**
 * The map on the Location page. An original drawing, one inline SVG: no map
 * tiles and no outside images. The numbers match the list beside it, which
 * says the same thing in words.
 */
export function SiteMap() {
  return (
    <figure className="pp-map">
      <svg viewBox="0 80 640 360" role="img" aria-labelledby="map-title map-desc">
        <title id="map-title">{`Map of ${BUSINESS.town} and Petrel Point`}</title>
        <desc id="map-desc">
          {`The Coast Road runs east from ${AIRPORT.name} along Maren Bay to the harbour at ${BUSINESS.town}. Point Road goes south from the harbour to ${BUSINESS.name}, on the headland. Saltwind Table is on the harbour, and Almond Bay is the cove on the east side of the point.`}
        </desc>
        <rect className="pp-map-sea" y="80" width="640" height="360" />
        <path
          className="pp-map-land"
          d="M-4 -4H644V170C600 180 590 230 575 290C568 330 540 350 520 320C505 295 500 250 470 235C430 215 380 250 330 262C270 276 210 250 160 262C100 276 50 300 -4 290Z"
        />
        <path className="pp-map-wave" d="M90 340q14-10 28 0t28 0M250 372q14-10 28 0t28 0M400 318q14-10 28 0t28 0M560 392q14-10 28 0t28 0" />
        <path className="pp-map-road" d="M70 212C150 196 230 214 300 220C355 225 405 200 455 204C492 212 512 240 532 272" />
        <path className="pp-map-walk" d="M540 276C560 262 580 262 602 264" />

        <text className="pp-map-word pp-map-word-sea" x="216" y="322">
          MAREN BAY
        </text>
        <text className="pp-map-word" x="360" y="150">
          PORT MAREN
        </text>

        <circle className="pp-map-pin" cx="70" cy="212" r="17" />
        <text className="pp-map-num" x="70" y="220">
          1
        </text>
        <circle className="pp-map-pin" cx="455" cy="204" r="17" />
        <text className="pp-map-num" x="455" y="212">
          2
        </text>
        <circle className="pp-map-pin" cx="404" cy="236" r="17" />
        <text className="pp-map-num" x="404" y="244">
          3
        </text>
        <circle className="pp-map-pin-home" cx="534" cy="280" r="20" />
        <text className="pp-map-num pp-map-num-home" x="534" y="288">
          4
        </text>
        <circle className="pp-map-pin" cx="608" cy="266" r="17" />
        <text className="pp-map-num" x="608" y="274">
          5
        </text>

        <path className="pp-map-north" d="M40 404V364M30 376l10-12l10 12" />
        <text className="pp-map-word pp-map-word-sea" x="33" y="428">
          N
        </text>
      </svg>
    </figure>
  );
}
