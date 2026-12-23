import { memo, useId } from 'react';
import { Mark } from './Mark';

// Precompute the two fans of curves once. Only their parent moves on entry.
const threads = Array.from({ length: 19 }, (_, i) => {
  const t = i / 18;
  return [
    'M0 ' + (80 - t * 16),
    'C128 ' + (206 - 102 * t) + ' 173 ' + (-34 + 87 * t) + ' 268 ' + (67 + 47 * t),
    'S356 ' + (82 - 60 * t) + ' 428 ' + (84 - 10 * t),
    'C530 ' + (106 + 52 * t) + ' 527 ' + (58 - 72 * t) + ' 638 ' + (72 - 39 * t),
    'S755 ' + (180 - 65 * t) + ' 860 ' + (64 + 42 * t),
  ].join(' ');
});

export default memo(function WelcomeArt({ compact = false }: { compact?: boolean }) {
  const id = useId();
  return (
    <div className="welcome-art" aria-hidden="true">
      <svg className="signal" viewBox="0 0 860 172" fill="none" preserveAspectRatio="none">
        <defs>
          <linearGradient id={id}>
            <stop stopColor="var(--complement)" stopOpacity="0" />
            <stop offset=".22" stopColor="var(--complement)" />
            <stop offset=".42" stopColor="var(--accent)" stopOpacity=".75" />
            <stop offset=".5" stopColor="var(--accent)" stopOpacity={compact ? 1 : 0} />
            <stop offset=".68" stopColor="var(--accent)" />
            <stop offset=".83" stopColor="var(--accent-end)" />
            <stop offset="1" stopColor="var(--accent)" stopOpacity="0" />
          </linearGradient>
        </defs>
        <g stroke={'url(#' + id + ')'}>
          {threads.map((d, index) => (
            <path key={index} d={d} opacity={0.12 + 0.49 * (index / 18) ** 2} vectorEffect="non-scaling-stroke" />
          ))}
        </g>
        <g fill="var(--complement)">
          <circle cx="186" cy="61" r="2.5" />
          <circle cx="308" cy="39" r="2" />
          <circle cx="249" cy="139" r="1.7" />
        </g>
        <g fill="var(--accent)">
          <circle cx="557" cy="121" r="2.3" />
          <circle cx="676" cy="44" r="2.7" />
          <circle cx="739" cy="76" r="1.6" />
        </g>
      </svg>
      {!compact && <div className="welcome-emblem"><Mark /></div>}
    </div>
  );
});
