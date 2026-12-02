import { Link } from 'react-router-dom';
import { cn } from '../../lib/cn.js';
import { SectorIcon } from '../ui/icons.jsx';
import { PriceDelta } from '../ui/PriceDelta.jsx';

/**
 * Split bar: the green slice is the share of advancing stocks, the danger slice
 * the share of declining ones (unchanged stocks count towards neither). Widths
 * are percentages only; colours come from tokens.
 */
export function SplitBar({ advancing = 0, declining = 0 }) {
  const total = Number(advancing) + Number(declining);
  const upShare = total > 0 ? (Number(advancing) / total) * 100 : 0;

  return (
    <div
      className="h-1 w-full max-w-[180px] overflow-hidden rounded-pill bg-surface-2"
      role="img"
      aria-label={`${advancing} advancing, ${declining} declining`}
    >
      <div className="flex h-full w-full">
        <span className="h-full bg-chart-up" style={{ width: `${upShare}%` }} />
        <span className="h-full flex-1 bg-danger" />
      </div>
    </div>
  );
}

function sectorHref(sector) {
  return `/stocks?sector=${encodeURIComponent(sector)}`;
}

/** Sector performance rows; each row links to the pre-filtered screener. */
export function SectorTable({ sectors = [], className }) {
  return (
    <ul className={cn('divide-y divide-divider rounded-lg border border-default', className)}>
      {sectors.map((sector) => (
        <li key={sector.sector}>
          <Link
            to={sectorHref(sector.sector)}
            className="flex items-center gap-4 px-4 py-3.5 transition-colors hover:bg-hover"
          >
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-xs bg-surface-2 text-secondary">
              <SectorIcon className="h-4 w-4" />
            </span>

            <span className="min-w-0 flex-1">
              <span className="block truncate text-body-l text-primary">{sector.sector}</span>
              <span className="mt-1 block text-caption text-muted">
                {sector.advancing} up · {sector.declining} down
              </span>
            </span>

            <span className="hidden w-[180px] shrink-0 sm:block">
              <SplitBar advancing={sector.advancing} declining={sector.declining} />
            </span>

            <span className="w-[74px] shrink-0 text-right">
              <PriceDelta value={sector.avgChangePercent} />
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
