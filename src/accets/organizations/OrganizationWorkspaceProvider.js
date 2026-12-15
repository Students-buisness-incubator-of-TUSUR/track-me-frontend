import { useEffect, useState } from 'react';
import { useSelector } from 'react-redux';
import { getOrganization, listOrganizations } from '../../services/organizations';
import OrganizationWorkspaceContext from './OrganizationWorkspaceContext';
import AppShell from '../app-shell/AppShell';

export default function OrganizationWorkspaceProvider({ organizationId, children }) {
  const user = useSelector(state => state.user.user);
  const [state, setState] = useState(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const scope = JSON.stringify([user?.username, organizationId]);
  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    setState(null);
    setError('');
    Promise.all([getOrganization(organizationId, controller.signal), listOrganizations(controller.signal)])
      .then(([organization, organizations]) => {
        if (organization.id !== organizationId) throw new Error('Не удалось подтвердить организацию.');
        if (!active) return;
        // Legacy list restoration must not cross organization or account boundaries.
        try {
          if (sessionStorage.getItem('trackme.workspaceScope') !== scope) {
            ['trackerPageState', 'trackme.teamGroups.collapsed'].forEach(key => sessionStorage.removeItem(key));
            ['streamId', 'streamName', 'streamSDate', 'streamEDate'].forEach(key => localStorage.removeItem(key));
            sessionStorage.setItem('trackme.workspaceScope', scope);
          }
        } catch { /* Optional browser storage must not block opening an organization. */ }
        setState({ organization, organizations, scope });
      }).catch(failure => { if (active && failure.name !== 'AbortError') setError(failure.message); });
    return () => { active = false; controller.abort(); };
  }, [organizationId, scope, attempt]);
  if (!state || state.scope !== scope) return <AppShell role="OVERLORD"><section role={error ? 'alert' : 'status'}>
    <h1>{error ? 'Не удалось открыть организацию' : 'Загружаем организацию…'}</h1>
    {error && <><p>{error}</p><button type="button" className="tm-org-button" onClick={() => setAttempt(value => value + 1)}>Повторить</button></>}
    <a href="/organizations">Все организации</a>
  </section></AppShell>;
  return <OrganizationWorkspaceContext.Provider value={state}>{children}</OrganizationWorkspaceContext.Provider>;
}
