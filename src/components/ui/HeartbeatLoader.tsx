import { useId } from 'react';

import { cx } from './primitives';

/** Drawing size; the line is stretched to the full width (strokes keep their thickness). */
const WIDTH = 1200;
const HEIGHT = 28;
const MID = HEIGHT / 2;
/** How tall each beat is, so the row reads like a real trace rather than a copy. */
const BEATS = [1, 0.65, 0.9, 0.55, 1, 0.75, 0.6, 0.95];
const BEAT_WIDTH = WIDTH / BEATS.length;

/** One beat: flat, a small P wave, the spike up and down, a T wave, flat. */
function beat(scale: number): string {
  const up = (n: number) => -n * scale;
  const flat = 30;
  const drawn = 4 + 4 + 8 + 3 + 5 + 6 + 5 + 3 + 10 + 6 + 6;
  return [
    `h${flat}`,
    `l4 ${up(3)} 4 ${-up(3)}`, // P wave
    'h8',
    `l3 ${up(-3)}`, // Q dip
    `l5 ${up(11) - up(-3)}`, // R spike up
    `l6 ${up(-10) - up(11)}`, // S spike down
    `l5 ${up(3) - up(-10)}`,
    `l3 ${-up(3)}`,
    'h10',
    `l6 ${up(4)} 6 ${-up(4)}`, // T wave
    `h${BEAT_WIDTH - flat - drawn}`,
  ].join(' ');
}

const TRACE = `M0 ${MID} ${BEATS.map(beat).join(' ')}`;

/**
 * A heartbeat (ECG) line that shows a page is loading: a faint row of beats,
 * spiking up and down, along which blue-to-teal traces keep running. It shows in
 * the middle of the visible part of the page, over the skeleton, and fades in and
 * out with `active`. It says nothing on screen: `label` is read to screen
 * readers. Put it first in a .ui-busy-host (see ui.css).
 */
export function HeartbeatLoader({
  active,
  label = 'Loading',
  className,
}: {
  active: boolean;
  label?: string;
  className?: string;
}) {
  const gradient = `heartbeat-${useId().replace(/:/g, '')}`;
  return (
    // ui-busy-keep: stays as it is while the page around it shows its skeleton.
    <div className={cx('ui-heartbeat ui-busy-keep', active && 'is-active', className)}>
      {active && <span className="sr-only" role="progressbar" aria-label={label} />}
      <svg
        className="ui-heartbeat-pulse"
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <defs>
          <linearGradient
            id={gradient}
            gradientUnits="userSpaceOnUse"
            x1="0"
            x2={WIDTH}
            y1="0"
            y2="0"
          >
            <stop offset="0" stopColor="#2563eb" />
            <stop offset="0.5" stopColor="#0ea5e9" />
            <stop offset="1" stopColor="#14b8a6" />
          </linearGradient>
        </defs>
        <path
          className="ui-heartbeat-base"
          d={TRACE}
          pathLength={100}
          vectorEffect="non-scaling-stroke"
        />
        <path
          className="ui-heartbeat-trace"
          d={TRACE}
          pathLength={100}
          stroke={`url(#${gradient})`}
          vectorEffect="non-scaling-stroke"
        />
      </svg>
      <span className="sr-only" role="status" aria-live="polite">
        {active ? label : ''}
      </span>
    </div>
  );
}
