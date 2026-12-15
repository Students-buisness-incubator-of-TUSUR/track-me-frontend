import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useSelector } from 'react-redux';
import OrganizationsPage from './OrganizationsPage';
import OrganizationDetailsPage from './OrganizationDetailsPage';
import AppShell from '../app-shell/AppShell';
import { RegistrationRequestsProvider } from '../list-trackers/RegistrationRequestsContext';
import { createOrganization, deleteOrganization, getOrganization, listOrganizations, listOrganizationUsers,
  promoteOrganizationAdmin, setOrganizationUserEnabled, toggleOrganization, updateOrganization } from '../../services/organizations';

export default function ConnectedOrganizations() {
  const { organizationId } = useParams();
  const user = useSelector(state => state.user.user);
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [users, setUsers] = useState(null);
  const [userError, setUserError] = useState('');
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [requestsRevision, setRequestsRevision] = useState(0);
  const generation = useRef(0);
  const memberChanges = useRef(new Map());
  const memberOperations = useRef(new Set());
  useEffect(() => {
    const current = ++generation.current;
    memberChanges.current = new Map();
    const controller = new AbortController();
    setData(null); setUsers(null); setError(''); setUserError('');
    (organizationId ? getOrganization(organizationId, controller.signal) : listOrganizations(controller.signal))
      .then(value => { if (generation.current === current) setData(value); })
      .catch(error_ => { if (generation.current === current && error_.name !== 'AbortError') setError(error_.message); });
    if (organizationId) listOrganizationUsers(organizationId)
      .then(value => { if (generation.current === current) setUsers(value.map(item => ({ ...item, ...memberChanges.current.get(item.username) }))); })
      .catch(() => { if (generation.current === current) setUserError('Не удалось загрузить пользователей организации.'); });
    return () => { generation.current += 1; controller.abort(); };
  }, [organizationId, attempt]);

  const accept = value => {
    setData(previous => Array.isArray(previous) ? [...previous.filter(item => item.id !== value.id), value].sort((a, b) => a.name.localeCompare(b.name, 'ru')) : value);
  };
  const acceptMemberChange = member => {
    memberChanges.current.set(member.username, { ...memberChanges.current.get(member.username), ...member });
    setUsers(previous => previous?.map(item => item.username === member.username ? { ...item, ...member } : item) ?? null);
  };
  async function runMemberAction(username, action) {
    const key = JSON.stringify([organizationId, username]);
    if (memberOperations.current.has(key)) throw new Error('Дождитесь завершения предыдущего действия с этим пользователем.');
    memberOperations.current.add(key);
    try { return await action(); }
    finally { memberOperations.current.delete(key); }
  }
  async function update(id, draft) { const current = generation.current; const result = await updateOrganization(id, draft); if (generation.current === current) accept(result); }
  async function toggle(id, active) { const current = generation.current; const result = await toggleOrganization(id, active); if (generation.current === current) accept(result); }
  async function remove(id, confirmation) {
    const current = generation.current;
    await deleteOrganization(id, confirmation);
    if (generation.current !== current) return;
    if (organizationId) navigate('/organizations', { replace: true });
    else setData(previous => previous?.filter(item => item.id !== id) ?? null);
  }
  const matchesRoute = data && (organizationId ? data.id === organizationId : Array.isArray(data));
  const renderedGeneration = generation.current;
  if (!matchesRoute) return <AppShell role="OVERLORD"><section className="tm-org-unavailable" role={error ? 'alert' : 'status'}>
    <h1>{error ? 'Не удалось загрузить организации' : 'Загружаем организации…'}</h1>{error && <><p>{error}</p><button className="tm-org-button" onClick={() => setAttempt(value => value + 1)}>Повторить</button></>}
  </section></AppShell>;
  return organizationId ? <RegistrationRequestsProvider user={{ ...user, roles: ['SUPER_ADMIN'], organizationId }} refreshKey={requestsRevision} runMemberAction={runMemberAction}
    onResolved={(request, kind) => {
      if (generation.current === renderedGeneration) acceptMemberChange({ username: request.username, enabled: kind === 'approve', accountNonLocked: kind === 'approve' });
    }}><OrganizationDetailsPage key={organizationId} apiMode organization={data} currentUsername={user?.username} administrators={users?.filter(item => item.roles?.some(role => ['ADMIN', 'SUPER_ADMIN'].includes(role.replace(/^ROLE_/, '')))) ?? null} trackers={users?.filter(item => item.roles?.some(role => role.replace(/^ROLE_/, '') === 'TRACKER')) ?? null} onUpdate={update} onToggle={toggle} onDelete={remove}
    onSetUserEnabled={(id, member, enabled) => runMemberAction(member.username, async () => {
      const current = generation.current;
      const updated = await setOrganizationUserEnabled(id, member, enabled);
      if (generation.current !== current) return;
      acceptMemberChange(updated);
      setRequestsRevision(value => value + 1);
    })}
    onAssignRole={(id, member, role) => runMemberAction(member.username, async () => {
      const current = generation.current;
      const updated = await promoteOrganizationAdmin(id, member, role);
      if (generation.current !== current) return;
      acceptMemberChange(updated);
      setRequestsRevision(value => value + 1);
    })} />
    {userError && <div className="tm-global-error" role="alert">{userError} <button onClick={() => setAttempt(value => value + 1)}>Повторить</button></div>}</RegistrationRequestsProvider> :
    <OrganizationsPage apiMode organizations={data} onCreate={async draft => { const current = generation.current; const created = await createOrganization(draft); if (generation.current === current) accept(created); }} onUpdate={update} onToggle={toggle} onDelete={remove} />;
}
