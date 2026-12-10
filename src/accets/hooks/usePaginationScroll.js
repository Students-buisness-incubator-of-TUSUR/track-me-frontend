import { useLayoutEffect, useRef } from 'react';

// Native scrolling handles both the document and any scrollable ancestors.
// Only a page change is pending; initial mounts and same-page refreshes stay put.
export default function usePaginationScroll(page, ready) {
  const start = useRef(null);
  const previousPage = useRef(page);
  const pending = useRef(false);
  useLayoutEffect(() => {
    if (previousPage.current !== page) {
      previousPage.current = page;
      pending.current = true;
    }
    if (!pending.current || !ready || !start.current) return;
    pending.current = false;
    start.current.scrollIntoView?.({ block: 'start', inline: 'nearest', behavior: 'instant' });
  }, [page, ready]);
  return start;
}
