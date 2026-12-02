import { cn } from '../../lib/cn.js';

const defaults = 'h-4 w-4';

export function XIcon({ className = defaults }) {
  return (
    <svg viewBox="0 0 16 16" fill="none" aria-hidden="true" className={className}>
      <path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

export function CheckIcon({ className = defaults }) {
  return (
    <svg viewBox="0 0 16 16" fill="none" aria-hidden="true" className={className}>
      <path
        d="M3 8.5l3.2 3.2L13 5"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function ChevronDownIcon({ className = defaults }) {
  return (
    <svg viewBox="0 0 16 16" fill="none" aria-hidden="true" className={className}>
      <path
        d="M4 6.5L8 10.5L12 6.5"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function TriangleUpIcon({ className = defaults }) {
  return (
    <svg viewBox="0 0 10 10" aria-hidden="true" className={className}>
      <path d="M5 1.5L9 8.5H1L5 1.5Z" fill="currentColor" />
    </svg>
  );
}

export function TriangleDownIcon({ className = defaults }) {
  return (
    <svg viewBox="0 0 10 10" aria-hidden="true" className={className}>
      <path d="M5 8.5L1 1.5H9L5 8.5Z" fill="currentColor" />
    </svg>
  );
}

/** Three-state sort indicator: none | asc | desc. */
export function SortIcon({ direction = 'none', className }) {
  return (
    <span className={cn('inline-flex flex-col leading-none', className)} aria-hidden="true">
      <TriangleUpIcon
        className={cn('h-2 w-2', direction === 'asc' ? 'text-primary' : 'text-muted')}
      />
      <TriangleDownIcon
        className={cn('mt-px h-2 w-2', direction === 'desc' ? 'text-primary' : 'text-muted')}
      />
    </span>
  );
}

export function InfoIcon({ className = defaults }) {
  return (
    <svg viewBox="0 0 16 16" fill="none" aria-hidden="true" className={className}>
      <circle cx="8" cy="8" r="6.25" stroke="currentColor" strokeWidth="1.4" />
      <path d="M8 7.2v4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      <circle cx="8" cy="4.9" r="0.9" fill="currentColor" />
    </svg>
  );
}

export function WarningIcon({ className = defaults }) {
  return (
    <svg viewBox="0 0 16 16" fill="none" aria-hidden="true" className={className}>
      <path
        d="M8 2.2L14.3 13.2H1.7L8 2.2Z"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
      <path d="M8 6.4v3.2" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      <circle cx="8" cy="11.4" r="0.8" fill="currentColor" />
    </svg>
  );
}

export function InboxIcon({ className }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
      <path
        d="M4 13.5V6.5A1.5 1.5 0 015.5 5h13A1.5 1.5 0 0120 6.5v7M4 13.5h4l1.2 2h5.6l1.2-2h4M4 13.5V18a1.5 1.5 0 001.5 1.5h13A1.5 1.5 0 0020 18v-4.5"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function ChevronRightIcon({ className = defaults }) {
  return (
    <svg viewBox="0 0 16 16" fill="none" aria-hidden="true" className={className}>
      <path
        d="M6 4l4 4-4 4"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function ArrowLeftIcon({ className = defaults }) {
  return (
    <svg viewBox="0 0 16 16" fill="none" aria-hidden="true" className={className}>
      <path
        d="M13 8H3.5M7 4.5L3.5 8 7 11.5"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function PencilIcon({ className = defaults }) {
  return (
    <svg viewBox="0 0 16 16" fill="none" aria-hidden="true" className={className}>
      <path
        d="M10.8 2.7l2.5 2.5-7.4 7.4-3.1.6.6-3.1 7.4-7.4Z"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path d="M9.6 3.9l2.5 2.5" stroke="currentColor" strokeWidth="1.4" />
    </svg>
  );
}

export function GearIcon({ className = defaults }) {
  return (
    <svg viewBox="0 0 16 16" fill="none" aria-hidden="true" className={className}>
      <circle cx="8" cy="8" r="2.2" stroke="currentColor" strokeWidth="1.4" />
      <path
        d="M8 1.6v1.6M8 12.8v1.6M1.6 8h1.6M12.8 8h1.6M3.5 3.5l1.1 1.1M11.4 11.4l1.1 1.1M12.5 3.5l-1.1 1.1M4.6 11.4l-1.1 1.1"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function SunIcon({ className = defaults }) {
  return (
    <svg viewBox="0 0 16 16" fill="none" aria-hidden="true" className={className}>
      <circle cx="8" cy="8" r="3" stroke="currentColor" strokeWidth="1.4" />
      <path
        d="M8 1.4v1.3M8 13.3v1.3M1.4 8h1.3M13.3 8h1.3M3.3 3.3l.9.9M11.8 11.8l.9.9M12.7 3.3l-.9.9M4.2 11.8l-.9.9"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function MoonIcon({ className = defaults }) {
  return (
    <svg viewBox="0 0 16 16" fill="none" aria-hidden="true" className={className}>
      <path
        d="M13.2 9.5A5.6 5.6 0 016.5 2.8a5.7 5.7 0 106.7 6.7Z"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function SearchIcon({ className = defaults }) {
  return (
    <svg viewBox="0 0 16 16" fill="none" aria-hidden="true" className={className}>
      <circle cx="7" cy="7" r="4.6" stroke="currentColor" strokeWidth="1.5" />
      <path d="M10.4 10.4L14 14" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

export function BellIcon({ className = defaults }) {
  return (
    <svg viewBox="0 0 16 16" fill="none" aria-hidden="true" className={className}>
      <path
        d="M4 6.5a4 4 0 118 0c0 2.1.6 3.4 1.3 4.2.3.3.1.8-.4.8H3.1c-.5 0-.7-.5-.4-.8C3.4 9.9 4 8.6 4 6.5Z"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
      <path
        d="M6.4 13.2a1.8 1.8 0 003.2 0"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function ArrowUpIcon({ className = defaults }) {
  return (
    <svg viewBox="0 0 16 16" fill="none" aria-hidden="true" className={className}>
      <path
        d="M8 13V3.5M4 7.5L8 3.5l4 4"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function StarIcon({ className = defaults }) {
  return (
    <svg viewBox="0 0 16 16" fill="none" aria-hidden="true" className={className}>
      <path
        d="M8 2.2l1.75 3.6 3.95.55-2.85 2.8.68 3.95L8 11.24l-3.53 1.86.68-3.95-2.85-2.8 3.95-.55L8 2.2Z"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function BookmarkIcon({ className = defaults, filled = false }) {
  return (
    <svg viewBox="0 0 16 16" fill="none" aria-hidden="true" className={className}>
      <path
        d="M4 2.6h8v10.8l-4-2.6-4 2.6V2.6Z"
        fill={filled ? 'currentColor' : 'none'}
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function PlusIcon({ className = defaults }) {
  return (
    <svg viewBox="0 0 16 16" fill="none" aria-hidden="true" className={className}>
      <path d="M8 3v10M3 8h10" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

export function TrashIcon({ className = defaults }) {
  return (
    <svg viewBox="0 0 16 16" fill="none" aria-hidden="true" className={className}>
      <path
        d="M3 4.5h10M6.2 4.5V3h3.6v1.5M4.5 4.5l.6 8.2h5.8l.6-8.2"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function MoreIcon({ className = defaults }) {
  return (
    <svg viewBox="0 0 16 16" fill="none" aria-hidden="true" className={className}>
      <circle cx="3.5" cy="8" r="1.2" fill="currentColor" />
      <circle cx="8" cy="8" r="1.2" fill="currentColor" />
      <circle cx="12.5" cy="8" r="1.2" fill="currentColor" />
    </svg>
  );
}

export function ReceiptIcon({ className = defaults }) {
  return (
    <svg viewBox="0 0 16 16" fill="none" aria-hidden="true" className={className}>
      <path
        d="M4 2.5h8v11l-2-1.4-2 1.4-2-1.4-2 1.4v-11Z"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinejoin="round"
      />
      <path d="M6 5.5h4M6 8h4" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
    </svg>
  );
}

export function BookIcon({ className = defaults }) {
  return (
    <svg viewBox="0 0 16 16" fill="none" aria-hidden="true" className={className}>
      <path
        d="M2.8 3.2h4.3c.5 0 .9.4.9.9v8.7c0-.7-.6-1.3-1.3-1.3H2.8V3.2Zm10.4 0H8.9c-.5 0-.9.4-.9.9v8.7c0-.7.6-1.3 1.3-1.3h3.9V3.2Z"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function QuizIcon({ className = defaults }) {
  return (
    <svg viewBox="0 0 16 16" fill="none" aria-hidden="true" className={className}>
      <circle cx="8" cy="8" r="6.2" stroke="currentColor" strokeWidth="1.3" />
      <path
        d="M6.4 6.1a1.7 1.7 0 113 1.1c-.6.5-1.4.8-1.4 1.8"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinecap="round"
      />
      <circle cx="8" cy="11.3" r="0.75" fill="currentColor" />
    </svg>
  );
}

/** Learning category glyphs. Neutral strokes; the tile supplies the colour. */
export function CompassIcon({ className = defaults }) {
  return (
    <svg viewBox="0 0 16 16" fill="none" aria-hidden="true" className={className}>
      <circle cx="8" cy="8" r="6" stroke="currentColor" strokeWidth="1.3" />
      <path
        d="M10.4 5.6 9 9l-3.4 1.4L7 7l3.4-1.4Z"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function ScaleIcon({ className = defaults }) {
  return (
    <svg viewBox="0 0 16 16" fill="none" aria-hidden="true" className={className}>
      <path
        d="M8 2.5v11M4 13.5h8M3 5h10"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinecap="round"
      />
      <path
        d="M3 5 1.5 8.5h3L3 5Zm10 0L11.5 8.5h3L13 5Z"
        stroke="currentColor"
        strokeWidth="1.2"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function ShieldIcon({ className = defaults }) {
  return (
    <svg viewBox="0 0 16 16" fill="none" aria-hidden="true" className={className}>
      <path
        d="M8 2.2 13 4v4c0 3-2 5-5 5.7C5 13 3 11 3 8V4l5-1.8Z"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinejoin="round"
      />
      <path
        d="m6 8 1.4 1.4L10.3 6.5"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function BulbIcon({ className = defaults }) {
  return (
    <svg viewBox="0 0 16 16" fill="none" aria-hidden="true" className={className}>
      <path
        d="M8 2.2a4 4 0 0 0-2.4 7.2c.4.3.6.7.6 1.2v.9h3.6v-.9c0-.5.2-.9.6-1.2A4 4 0 0 0 8 2.2Z"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinejoin="round"
      />
      <path d="M6.5 13.6h3" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
    </svg>
  );
}

export function PieIcon({ className = defaults }) {
  return (
    <svg viewBox="0 0 16 16" fill="none" aria-hidden="true" className={className}>
      <path
        d="M8 2.3a5.7 5.7 0 1 0 5.7 5.7H8V2.3Z"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinejoin="round"
      />
      <path
        d="M9.4 2.8A5.7 5.7 0 0 1 13.2 6.6h-3.8V2.8Z"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** Neutral, unbranded sector glyph (four tiles) used by the sector list. */
export function SectorIcon({ className = defaults }) {
  return (
    <svg viewBox="0 0 16 16" fill="none" aria-hidden="true" className={className}>
      <rect x="2" y="2" width="5" height="5" rx="1.2" stroke="currentColor" strokeWidth="1.4" />
      <rect x="9" y="2" width="5" height="5" rx="1.2" stroke="currentColor" strokeWidth="1.4" />
      <rect x="2" y="9" width="5" height="5" rx="1.2" stroke="currentColor" strokeWidth="1.4" />
      <rect x="9" y="9" width="5" height="5" rx="1.2" stroke="currentColor" strokeWidth="1.4" />
    </svg>
  );
}

export function LineChartIcon({ className = defaults }) {
  return (
    <svg viewBox="0 0 16 16" fill="none" aria-hidden="true" className={className}>
      <path
        d="M2 12l3.5-4 3 2.5L14 4"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function CandlesIcon({ className = defaults }) {
  return (
    <svg viewBox="0 0 16 16" fill="none" aria-hidden="true" className={className}>
      <path d="M4.5 3v10M11.5 2v12" stroke="currentColor" strokeWidth="1.2" />
      <rect x="3" y="5" width="3" height="5" rx="0.6" stroke="currentColor" strokeWidth="1.4" />
      <rect x="10" y="4.5" width="3" height="6" rx="0.6" stroke="currentColor" strokeWidth="1.4" />
    </svg>
  );
}

export function ArrowRightIcon({ className = defaults }) {
  return (
    <svg viewBox="0 0 16 16" fill="none" aria-hidden="true" className={className}>
      <path
        d="M3 8h9.5M9 4.5L12.5 8 9 11.5"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function EyeIcon({ className = defaults }) {
  return (
    <svg viewBox="0 0 16 16" fill="none" aria-hidden="true" className={className}>
      <path
        d="M1.6 8S3.9 3.9 8 3.9 14.4 8 14.4 8 12.1 12.1 8 12.1 1.6 8 1.6 8Z"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
      <circle cx="8" cy="8" r="2.1" stroke="currentColor" strokeWidth="1.4" />
    </svg>
  );
}

export function EyeOffIcon({ className = defaults }) {
  return (
    <svg viewBox="0 0 16 16" fill="none" aria-hidden="true" className={className}>
      <path
        d="M6.2 4.3A6.4 6.4 0 018 4.1c4.1 0 6.4 3.9 6.4 3.9a12 12 0 01-1.9 2.4M4.2 5.2A12 12 0 001.6 8s2.3 4.1 6.4 4.1c1 0 1.9-.2 2.7-.6"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path d="M2.5 2.5l11 11" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  );
}

export function PercentIcon({ className = defaults }) {
  return (
    <svg viewBox="0 0 16 16" fill="none" aria-hidden="true" className={className}>
      <path d="M13 3L3 13" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      <circle cx="4.6" cy="4.6" r="2.1" stroke="currentColor" strokeWidth="1.3" />
      <circle cx="11.4" cy="11.4" r="2.1" stroke="currentColor" strokeWidth="1.3" />
    </svg>
  );
}

export function MegaphoneIcon({ className = defaults }) {
  return (
    <svg viewBox="0 0 16 16" fill="none" aria-hidden="true" className={className}>
      <path
        d="M2.5 6.5v3a1 1 0 001 1h1.6L10 13.4V2.6L5.1 5.5H3.5a1 1 0 00-1 1Z"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinejoin="round"
      />
      <path
        d="M11.8 5.4a3.4 3.4 0 010 5.2M13.4 3.9a5.6 5.6 0 010 8.2"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function TargetIcon({ className = defaults }) {
  return (
    <svg viewBox="0 0 16 16" fill="none" aria-hidden="true" className={className}>
      <circle cx="8" cy="8" r="5.6" stroke="currentColor" strokeWidth="1.3" />
      <circle cx="8" cy="8" r="2.6" stroke="currentColor" strokeWidth="1.3" />
      <circle cx="8" cy="8" r="0.9" fill="currentColor" />
    </svg>
  );
}

export function TrophyIcon({ className = defaults }) {
  return (
    <svg viewBox="0 0 16 16" fill="none" aria-hidden="true" className={className}>
      <path
        d="M5 2.5h6v3.2a3 3 0 0 1-6 0V2.5Z"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinejoin="round"
      />
      <path
        d="M5 3.6H3.3v1.1A2.2 2.2 0 0 0 5.5 6.9M11 3.6h1.7v1.1a2.2 2.2 0 0 1-2.2 2.2M8 8.7v3.1M5.6 13.4h4.8"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function MedalIcon({ className = defaults }) {
  return (
    <svg viewBox="0 0 16 16" fill="none" aria-hidden="true" className={className}>
      <circle cx="8" cy="9.6" r="3.7" stroke="currentColor" strokeWidth="1.3" />
      <path
        d="M5.4 6.4 4 2.2h3L8 5.1l1-2.9h3l-1.4 4.2"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M6.8 8.6l.8 1.5 1.6.2-1.2 1.1.3 1.6-1.5-.8-1.5.8.3-1.6-1.2-1.1 1.6-.2.8-1.5Z"
        fill="currentColor"
      />
    </svg>
  );
}

export function FlameIcon({ className = defaults }) {
  return (
    <svg viewBox="0 0 16 16" fill="none" aria-hidden="true" className={className}>
      <path
        d="M8.2 1.6c.4 2.2-1.2 2.9-1.2 4.4 0 .8.5 1.3 1.1 1.3.8 0 1.2-.7 1.1-1.6 1.5 1.1 2.4 2.7 2.4 4.4a4 4 0 0 1-8 0c0-2 1.1-3.5 2.4-4.7.8-.7 1.6-1.6 2.2-3.8Z"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function BoltIcon({ className = defaults }) {
  return (
    <svg viewBox="0 0 16 16" fill="none" aria-hidden="true" className={className}>
      <path
        d="M9.2 1.8 3.8 9h3.6l-.6 5.2L12.2 7H8.6l.6-5.2Z"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function CrownIcon({ className = defaults }) {
  return (
    <svg viewBox="0 0 16 16" fill="none" aria-hidden="true" className={className}>
      <path
        d="M2.4 5.2 5 7.4 8 3.4l3 4 2.6-2.2-1 7.1H3.4l-1-7.1Z"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function RocketIcon({ className = defaults }) {
  return (
    <svg viewBox="0 0 16 16" fill="none" aria-hidden="true" className={className}>
      <path
        d="M8.8 2.2c2 .2 3.8 2 4 4l-4.4 4.4-4-4L8.8 2.2Z"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinejoin="round"
      />
      <path
        d="M4.8 11.2 2.6 13.4M6.2 6.8a1.2 1.2 0 1 0 1.7-1.7 1.2 1.2 0 0 0-1.7 1.7Z"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function SeedlingIcon({ className = defaults }) {
  return (
    <svg viewBox="0 0 16 16" fill="none" aria-hidden="true" className={className}>
      <path d="M8 13.5V7.5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
      <path
        d="M8 7.5C8 5.3 6.4 4 4 4c0 2.2 1.6 3.5 4 3.5ZM8 7.5C8 5.8 9.3 4.7 11.4 4.7c0 1.8-1.3 2.8-3.4 2.8Z"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function BooksIcon({ className = defaults }) {
  return (
    <svg viewBox="0 0 16 16" fill="none" aria-hidden="true" className={className}>
      <rect x="2" y="3" width="3.4" height="10" rx="0.6" stroke="currentColor" strokeWidth="1.2" />
      <rect
        x="6.3"
        y="3"
        width="3.4"
        height="10"
        rx="0.6"
        stroke="currentColor"
        strokeWidth="1.2"
      />
      <path d="M11.2 3.8l2.9 9.3" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
    </svg>
  );
}

export function LockIcon({ className = defaults }) {
  return (
    <svg viewBox="0 0 16 16" fill="none" aria-hidden="true" className={className}>
      <rect
        x="3.4"
        y="7"
        width="9.2"
        height="6.4"
        rx="1.4"
        stroke="currentColor"
        strokeWidth="1.3"
      />
      <path
        d="M5.6 7V5.2a2.4 2.4 0 0 1 4.8 0V7"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function WalletIcon({ className = defaults }) {
  return (
    <svg viewBox="0 0 16 16" fill="none" aria-hidden="true" className={className}>
      <rect
        x="1.8"
        y="4"
        width="12.4"
        height="9"
        rx="1.8"
        stroke="currentColor"
        strokeWidth="1.3"
      />
      <path d="M1.8 6.6h12.4" stroke="currentColor" strokeWidth="1.3" />
      <circle cx="11.2" cy="9.9" r="1" fill="currentColor" />
    </svg>
  );
}
