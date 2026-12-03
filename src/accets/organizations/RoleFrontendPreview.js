import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import OrganizationsPage from './OrganizationsPage';
import OrganizationDetailsPage from './OrganizationDetailsPage';
import RegistrationRequestsPage from '../list-trackers/RegistrationRequestsPage';
import './RoleFrontendPreview.css';

// Development-only fixtures. No HTTP calls, browser persistence or simulated API responses.
const initialOrganizations = [
  { id: 'demo-university', name: 'Демонстрационный университет', email: 'university@example.org', phoneNumber: '+7 3822 70-15-00', registrationStart: '2026-01-01', registrationEnd: '2099-12-31', active: true, userCount: 3 },
  { id: 'demo-park', name: 'Демонстрационный технопарк', email: 'park@example.org', phoneNumber: '+7 3822 70-15-01', registrationStart: '2025-01-01', registrationEnd: '2025-12-31', active: false, userCount: 0 },
];
const initialRequests = [
  { id: 'demo-request-1', organizationId: 'demo-university', fullName: 'Анна Примерова', username: 'anna_demo', email: 'anna@example.org', requestedRole: 'TRACKER', submittedAt: '2026-11-16T10:00:00Z', registrationSource: 'YANDEX' },
  { id: 'demo-request-2', organizationId: 'demo-university', fullName: 'Иван Примеров', username: 'ivan_demo', email: 'ivan@example.org', requestedRole: 'ADMIN', submittedAt: '2026-11-15T10:00:00Z', registrationSource: 'EMAIL' },
];
const initialMembers = [
  { id: 'demo-super', organizationId: 'demo-university', fullName: 'Алексей Примеров', username: 'alex_demo', email: 'alex@example.org', roles: ['SUPER_ADMIN'] },
  { id: 'demo-admin', organizationId: 'demo-university', fullName: 'Мария Примерова', username: 'maria_demo', email: 'maria@example.org', roles: ['ADMIN'] },
  { id: 'demo-tracker', organizationId: 'demo-university', fullName: 'Павел Примеров', username: 'pavel_demo', email: 'pavel@example.org', roles: ['TRACKER'] },
];

export default function RoleFrontendPreview() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const [organizations, setOrganizations] = useState(initialOrganizations);
  const [requests, setRequests] = useState(initialRequests);
  const [members, setMembers] = useState(initialMembers);
  const screen = params.get('screen') || 'organizations';
  const organizationId = params.get('organization') || 'demo-university';
  const organization = organizations.find(item => item.id === organizationId);
  const organizationRequests = requests.filter(item => item.organizationId === organizationId);
  const orgMembers = members.filter(item => item.organizationId === organizationId);
  const base = '/ui-preview/roles';
  const openOrganization = item => navigate(`${base}?screen=organization&organization=${encodeURIComponent(item.id)}`);
  const update = (id, draft) => setOrganizations(previous => previous.map(item => item.id === id ? { ...item, ...draft } : item));
  const remove = id => {
    setOrganizations(previous => previous.filter(item => item.id !== id));
    setRequests(previous => previous.filter(item => item.organizationId !== id));
    setMembers(previous => previous.filter(item => item.organizationId !== id));
    navigate(base);
  };
  const approve = request => {
    setRequests(previous => previous.filter(item => item.id !== request.id));
    setMembers(previous => [...previous, { ...request, roles: [request.requestedRole] }]);
  };
  const undo = request => {
    setRequests(previous => [...previous, request]);
    setMembers(previous => previous.filter(item => item.id !== request.id));
  };
  const requestProps = { onApprove: approve, onReject: request => setRequests(previous => previous.filter(item => item.id !== request.id)), onUndo: undo };
  let content = <OrganizationsPage apiMode organizations={organizations.map(item => ({ ...item, userCount: members.filter(member => member.organizationId === item.id).length, pendingRequests: requests.filter(request => request.organizationId === item.id).length }))} onOpen={openOrganization} onCreate={draft => setOrganizations(previous => [...previous, { ...draft, id: `demo-${Date.now()}`, userCount: 0 }])} onUpdate={update} onToggle={(id, active) => update(id, { active })} onDelete={remove} deletionPreview />;
  if (screen === 'requests') content = <RegistrationRequestsPage requests={requests} {...requestProps} />;
  if (screen === 'organization') content = <OrganizationDetailsPage key={organizationId} organization={organization} requests={organizationRequests} administrators={orgMembers.filter(item => item.roles.some(role => ['ADMIN', 'SUPER_ADMIN', 'OVERLORD'].includes(role)))} trackers={orgMembers.filter(item => item.roles.includes('TRACKER'))} onUpdate={update} onToggle={(id, active) => update(id, { active })} onDelete={remove} deletionPreview onAssignRole={(id, member, role) => setMembers(previous => previous.map(item => item.id === member.id && item.organizationId === id ? { ...item, roles: [role] } : item))} {...requestProps} backTo={base} />;
  return <><aside className="tm-role-preview" aria-label="Предпросмотр интерфейса"><strong>Предпросмотр интерфейса · тестовые данные, изменения не сохраняются</strong><nav><Link to={base}>Организации оверлорда</Link><Link to={`${base}?screen=requests`}>Заявки суперадмина</Link><Link to={`${base}?screen=organization&organization=demo-university`}>Карточка организации</Link></nav></aside>
    {content}

  </>;
}
