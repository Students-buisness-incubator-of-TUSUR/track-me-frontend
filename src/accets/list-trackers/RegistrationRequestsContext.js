import { createContext, useCallback, useEffect, useRef, useState, useMemo } from 'react';
import { loadRegistrationRequests, resolveRegistrationRequest } from '../../services/registration-requests';
import { getPrimaryRole } from '../../utils/user-role';

export const RegistrationRequestsContext = createContext(null);
export function RegistrationRequestsProvider({ user, children, onResolved, refreshKey = 0, runMemberAction }) {
  const enabled = getPrimaryRole(user?.roles) === 'SUPER_ADMIN' && Boolean(user?.organizationId);
  const scope = enabled ? `${user.username}:${user.organizationId}` : '';
  const organizationId = user?.organizationId;
  const [state, setState] = useState({ scope: '', requests: null, error: '', loading: false });
  const generation = useRef(0);
  const latestRefresh = useRef(null);
  const identity = useRef(scope);
  identity.current = scope;
  const operation = useRef(false);
  const refresh = useCallback(async () => {
    const current = ++generation.current;
    if (!scope) { setState({ scope, requests: null, error: '', loading: false }); return; }
    const resolved = new Set();
    latestRefresh.current = { scope, resolved };
    setState(previous => ({ scope, requests: previous.scope === scope ? previous.requests : null, error: '', loading: true }));
    try {
      const requests = await loadRegistrationRequests(organizationId);
      if (generation.current === current) setState({ scope, requests: requests.filter(request => !resolved.has(request.id)), error: '', loading: false });
    } catch (error) {
      if (generation.current === current) setState({ scope, requests: null, error: error.message || 'Не удалось загрузить заявки.', loading: false });
    }
  }, [scope, organizationId]);
  useEffect(() => { refresh(); return () => { generation.current += 1; }; }, [refresh, refreshKey]);
  useEffect(() => {
    if (!scope) return undefined;
    const update = () => { if (document.visibilityState !== 'hidden') refresh(); };
    window.addEventListener('focus', update);
    return () => window.removeEventListener('focus', update);
  }, [scope, refresh]);
  const perform = useCallback(async (kind, request) => {
    if (operation.current) throw new Error('Дождитесь завершения предыдущего действия.');
    if (!scope || request.organizationId !== organizationId) throw new Error('Заявка относится к другой организации.');
    operation.current = true;
    const resolve = async () => {
      await resolveRegistrationRequest(request, kind);
      if (identity.current === scope) {
        // Keep the latest refresh: it may contain another member's activation or promotion.
        // Exclude this processed request even if that refresh read it before resolution.
        if (latestRefresh.current?.scope === scope) latestRefresh.current.resolved.add(request.id);
        setState(previous => ({ ...previous, error: '', requests: (previous.requests || []).filter(item => item.id !== request.id) }));
        onResolved?.(request, kind);
      }
    };
    try {
      if (runMemberAction) await runMemberAction(request.username, resolve);
      else await resolve();
    } finally { operation.current = false; }
  }, [scope, organizationId, onResolved, runMemberAction]);
  const value = useMemo(() => ({ ...(state.scope === scope ? state : { requests: null, error: '', loading: Boolean(scope) }),
    scope, refresh, approve: request => perform('approve', request), reject: request => perform('reject', request) }), [state, scope, refresh, perform]);
  return <RegistrationRequestsContext.Provider value={value}>{children}</RegistrationRequestsContext.Provider>;
}
