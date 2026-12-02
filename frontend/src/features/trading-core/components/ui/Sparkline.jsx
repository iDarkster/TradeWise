import { cn } from '../../lib/cn.js';

/**
 * Minimal SVG trend line. Colour follows chart-up / chart-down tokens.
 * data: array of numbers (oldest first).
 */
export function Sparkline({
  data = [],
  label,
  trend,
  width = 96,
  height = 28,
  strokeWidth = 2,
  className,
}) {
  const points = data.map(Number).filter(Number.isFinite);
  if (points.length < 2) return null;

  const min = Math.min(...points);
  const max = Math.max(...points);
  const span = max - min || 1;
  const padding = strokeWidth + 1;
  const stepX = width / (points.length - 1);
  const coords = points.map((value, index) => [
    index * stepX,
    padding + (1 - (value - min) / span) * (height - padding * 2),
  ]);

  const line = coords
    .map(([x, y], index) => `${index === 0 ? 'M' : 'L'}${x.toFixed(2)} ${y.toFixed(2)}`)
    .join(' ');
  const area = `${line} L${width} ${height} L0 ${height} Z`;

  const direction = trend ?? (points[points.length - 1] >= points[0] ? 'up' : 'down');
  const tone = direction === 'up' ? 'text-chart-up' : 'text-chart-down';

  return (
    <svg
      role="img"
      aria-label={label ?? `Trend ${direction}`}
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="none"
      className={cn('block overflow-visible', tone, className)}
    >
      <path d={area} fill="currentColor" opacity="0.1" />
      <path
        d={line}
        fill="none"
        stroke="currentColor"
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
