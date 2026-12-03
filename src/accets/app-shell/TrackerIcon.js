export default function TrackerIcon({ name }) {
  return <svg className="tm-tracker-icon" aria-hidden="true" focusable="false" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
    {name === 'plus' ? <path d="M10 4v12M4 10h12" />
      : name === 'calendar' ? <><rect x="3" y="4" width="14" height="14" rx="2" /><path d="M6 2v4m8-4v4M3 9h14m-10 4h2m3 0h1" /></>
      : name === 'video' ? <><rect x="2" y="5" width="11" height="10" rx="2" /><path d="m13 8 5-3v10l-5-3" /></>
      : name === 'document' ? <><path d="M11 2H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8Z" /><path d="M11 2v6h6M6 11h8M6 14h6" /></>
      : name === 'WITH_ISSUES' ? <><path d="M8.7 3.5a1.5 1.5 0 0 1 2.6 0l6.4 11.2A1.5 1.5 0 0 1 16.4 17H3.6a1.5 1.5 0 0 1-1.3-2.3Z" /><path d="M10 7v4m0 2.5v.2" /></>
      : name === 'OK' || name === 'MANY_ISSUES' ? <><circle cx="10" cy="10" r="7.2" />{name === 'OK' ? <path d="m6.5 10 2.3 2.3 4.7-4.7" /> : <path d="m7.5 7.5 5 5m0-5-5 5" />}</>
      : <path d="M3 10h14m-5-5 5 5-5 5" />}
  </svg>;
}
