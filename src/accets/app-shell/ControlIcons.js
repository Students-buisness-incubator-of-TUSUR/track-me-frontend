export function ChevronIcon({ expanded = false, className = '' }) {
  return <svg className={`tm-chevron-icon ${className}`} data-state={expanded ? 'open' : 'closed'} aria-hidden="true" width="16" height="16" viewBox="0 0 20 20" fill="none">
    <path d={expanded ? 'm5 12 5-5 5 5' : 'm5 8 5 5 5-5'} stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
  </svg>;
}

export function SortIcon({ direction = null }) {
  return <svg className="tm-sort-icon" aria-hidden="true" width="16" height="16" viewBox="0 0 20 20" fill="none" data-direction={direction || 'none'}>
    {direction ? <path d={direction === 'asc' ? 'M10 16V4m-4 4 4-4 4 4' : 'M10 4v12m-4-4 4 4 4-4'} stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
      : <path d="M7 15V5m-3 3 3-3 3 3m3-3v10m-3-3 3 3 3-3" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />}
  </svg>;
}
