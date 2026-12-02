import { useEffect } from 'react';

const SUFFIX = 'TradeWise';

/** Sets `<title>` as "<title> · TradeWise" for the lifetime of the route. */
export function useDocumentTitle(title) {
  useEffect(() => {
    const clean = typeof title === 'string' ? title.trim() : '';
    document.title = clean ? `${clean} · ${SUFFIX}` : SUFFIX;
  }, [title]);
}
