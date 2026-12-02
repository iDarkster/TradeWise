import { useState } from 'react';
import { cn } from '../../lib/cn.js';
import { safeWebsiteUrl } from '../../lib/website.js';
import { Card } from '../../components/ui/Card.jsx';

/** Company description with a 4-line clamp and a sanitised website link. */
export function AboutCard({ name, description, website }) {
  const [expanded, setExpanded] = useState(false);
  const href = safeWebsiteUrl(website);

  if (!description && !href) return null;

  return (
    <Card>
      <h2 className="text-h4 text-primary">About {name}</h2>

      {description ? (
        <>
          <p
            id="about-description"
            className={cn(
              'mt-3 whitespace-pre-line text-body text-secondary',
              !expanded && 'line-clamp-4',
            )}
          >
            {description}
          </p>
          <button
            type="button"
            aria-expanded={expanded}
            aria-controls="about-description"
            onClick={() => setExpanded((value) => !value)}
            className="mt-2 rounded-xs text-body-s font-medium text-link-alt hover:underline"
          >
            {expanded ? 'Read less' : 'Read more'}
          </button>
        </>
      ) : null}

      {href ? (
        <a
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-3 inline-block text-body-s font-medium text-link-alt hover:underline"
        >
          Visit website
          <span className="sr-only"> (opens in a new tab)</span>
        </a>
      ) : null}
    </Card>
  );
}
