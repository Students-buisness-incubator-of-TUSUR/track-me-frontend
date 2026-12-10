import { useLocation } from 'react-router-dom';

export function useTeamEntryState() {
  return teamEntryState(useLocation());
}

export function meetingEntryState(location) {
  return { meetingFrom: location.pathname + (location.search || '') + (location.hash || ''), meetingReturnState: location.state,
    teamReturnContext: location.state?.teamReturnContext ||
    (/^\/(?:teamcard|team-card|team-cards)\/[^/]+\/?$/.test(location.pathname)
      ? location.state || {} : teamEntryState(location)) };
}

// Keep an explicit source across detail/edit/report routes; browser history may include
// intermediate forms, or no application entry at all (a shared/direct URL).
export function teamEntryState(location, extra = {}) {
  return { from: `${location.pathname}${location.search || ''}${location.hash || ''}`, returnState: location.state, ...extra };
}

export function teamReturnTarget(state, role) {
  return returnTarget(state, role === 'TRACKER' ? '/team-cards' : '/all-team-cards');
}

export function returnTarget(state, fallback) {
  const candidate = state?.from || state?.returnTo;
  const safe = typeof candidate === 'string' && candidate.startsWith('/') && !candidate.startsWith('//') && !/[\\\r\n]/.test(candidate);
  return safe ? candidate : fallback;
}
