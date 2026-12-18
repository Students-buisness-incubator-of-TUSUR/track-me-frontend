import { useContext, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import AppShell from '../app-shell/AppShell';
import Dialog from '../app-shell/Dialog';
import { getPrimaryRole, isActiveMember } from '../../utils/user-role';
import OrganizationsPage, { OrganizationContacts } from './OrganizationsPage';
import RegistrationRequestsPage from '../list-trackers/RegistrationRequestsPage';
import './OrganizationDetailsPage.css';
import ConnectedRegistrationRequests from '../list-trackers/ConnectedRegistrationRequests';
import { RegistrationRequestsContext } from '../list-trackers/RegistrationRequestsContext';
import { workspacePath } from './OrganizationWorkspaceContext';

const tabs = [['requests', 'Заявки'], ['administrators', 'Администраторы'], ['trackers', 'Трекеры']];
const dateLabel = value => /^\d{4}-\d{2}-\d{2}$/.test(value || '') ? value.split('-').reverse().join('.') : 'не указан';

function OrganizationHeading({ organization, apiMode, active, onOpenWorkspace, opening, openWorkspace, setContact, setEditing }) {
  const expiration = organization.registrationEnd ? `до ${dateLabel(organization.registrationEnd)}` : 'бессрочно';
  return <header className="tm-org-detail-heading"><div><div className="tm-org-detail-title"><h1>{organization.name}</h1><span className={`tm-org-detail-status${active ? ' is-active' : ''}`}>{active ? 'Активна' : 'Неактивна'}</span></div>
        {apiMode ? <p>Срок действия: {expiration}</p> : <><p>Регистрация: {dateLabel(organization.registrationStart)} – {dateLabel(organization.registrationEnd)}</p><p>{[organization.email, organization.phoneNumber].filter(Boolean).join(' · ') || 'Контакты не указаны'}</p></>}
      </div><div className="tm-org-detail-actions">{apiMode ? <a className="tm-org-button tm-org-primary" href={workspacePath(organization.id)}>Открыть организацию</a> : <><button className="tm-org-button tm-org-primary" disabled={!onOpenWorkspace || opening} onClick={openWorkspace}>Открыть организацию</button><button className="tm-org-button" onClick={() => setContact(true)}>Связаться</button></>}<button className="tm-org-button" onClick={() => setEditing(true)}>Изменить</button></div></header>;
}

function OrganizationMembers({ members, currentUsername, apiMode, onAssignRole, onSetUserEnabled, openPromotion, setPromotion, setPromotionError }) {
  if (!Array.isArray(members)) return <output>Список пользователей пока недоступен.</output>;
  if (!members.length) return <p>Пользователей пока нет.</p>;
  return <ul className="tm-org-members">{members.map(member => {
          const memberRole = getPrimaryRole(member.roles);
          return <li key={member.id} className="tm-org-member-row">
            <div className="tm-org-member-identity">
              <strong>{member.fullName || member.username}</strong>
              <p>{[member.email, member.username ? `@${member.username}` : '', member.phoneNumber].filter(Boolean).join(' · ')}</p>
            </div>
            {['TRACKER', 'ADMIN', 'SUPER_ADMIN'].includes(memberRole) && member.username !== currentUsername && <details className="tm-org-member-menu"><summary aria-label={`Действия: ${member.fullName || member.username}`}>Действия</summary><div>
              {memberRole === 'ADMIN' && <button className="tm-org-button" disabled={!onAssignRole} onClick={() => openPromotion(member, 'SUPER_ADMIN')}>Сделать суперадминистратором</button>}
              {apiMode && <button className="tm-org-button" disabled={!onSetUserEnabled} onClick={() => { setPromotion({ member, kind: 'enabled', enabled: !member.enabled }); setPromotionError(''); }}>{member.enabled ? 'Отключить пользователя' : 'Активировать пользователя'}</button>}
              {!apiMode && <button className="tm-org-button" disabled={!onAssignRole} onClick={() => openPromotion(member, 'OVERLORD')}>Сделать оверлордом</button>}
            </div></details>}
          </li>;
        })}</ul>;
}

function promotionTitle(promotion) {
  const name = promotion.member.fullName || promotion.member.username;
  if (promotion.kind === 'enabled') {
    const action = promotion.enabled ? 'Активировать' : 'Отключить';
    return `${action} пользователя ${name}?`;
  }
  const role = promotion.role === 'OVERLORD' ? 'оверлордом' : 'суперадминистратором';
  return `Сделать ${name} ${role}?`;
}

function promotionDescription(promotion, name) {
  if (promotion.kind === 'enabled') return 'Изменится доступ пользователя к системе. Организация и его команды не удаляются.';
  if (promotion.role === 'OVERLORD') return 'Он получит доступ ко всем организациям и сможет назначать суперадминистраторов и оверлордов.';
  return `Он сможет подтверждать администраторов и трекеров организации «${name}». Зарегистрироваться суперадминистратором нельзя — роль назначаете только вы.`;
}

function PromotionDialog({ promotion, organization, promoting, promotionError, onSetUserEnabled, onAssignRole, operation, setPromotion, promote }) {
  const actionLabel = promotion.kind === 'enabled' ? 'Подтвердить' : 'Назначить';
  return <Dialog title={promotionTitle(promotion)} className="tm-org-dialog" onClose={() => { if (!operation.current) setPromotion(null); }}>
        <p>{promotionDescription(promotion, organization.name)}</p>
        {promotionError && <p className="tm-org-error" role="alert">{promotionError}</p>}
        <div className="tm-org-form-actions"><button className="tm-org-button" disabled={promoting} onClick={() => setPromotion(null)}>Отмена</button><button className="tm-org-button tm-org-primary" disabled={promoting || (promotion.kind === 'enabled' ? !onSetUserEnabled : !onAssignRole)} onClick={promote}>{promoting ? 'Сохранение…' : actionLabel}</button></div>
      </Dialog>;
}

// All data and operations are scoped by the owner. Never reuse unscoped user/stream API calls here.
export default function OrganizationDetailsPage({ organization = null, requests = null, administrators = null,
  trackers = null, onUpdate, onApprove, onReject, onUndo, onAssignRole, onDelete, onToggle, deletionPreview = false,
  currentUsername = '', onOpenWorkspace, backTo = '/organizations', apiMode = false, onSetUserEnabled }) {
  const [params, setParams] = useSearchParams();
  const liveRequests = useContext(RegistrationRequestsContext);
  const disabledSuperadmins = apiMode ? administrators?.filter(member => member.enabled === false && getPrimaryRole(member.roles) === 'SUPER_ADMIN') : [];
  const visibleTabs = disabledSuperadmins?.length ? [...tabs, ['disabled-superadmins', 'Отключённые суперадминистраторы']] : tabs;
  const defaultTab = 'requests';
  const tab = visibleTabs.some(([key]) => key === params.get('tab')) ? params.get('tab') : defaultTab;
  const [contact, setContact] = useState(false);
  const [editing, setEditing] = useState(false);
  const [workspaceError, setWorkspaceError] = useState('');
  const [opening, setOpening] = useState(false);
  const [promotion, setPromotion] = useState(null);
  const [promoting, setPromoting] = useState(false);
  const [promotionError, setPromotionError] = useState('');
  const [notice, setNotice] = useState('');
  const operation = useRef(false);
  const visibleMember = member => isActiveMember(member) || (!apiMode && member.enabled == null);
  const values = { requests: apiMode ? liveRequests?.requests : requests,
    administrators: administrators?.filter(visibleMember), trackers: trackers?.filter(visibleMember),
    'disabled-superadmins': disabledSuperadmins };
  const members = values[tab];
  const active = organization?.active !== false && (!organization?.registrationEnd || organization.registrationEnd >= new Date().toLocaleDateString('sv-SE'));

  async function openWorkspace() {
    if (!onOpenWorkspace || opening) return;
    setOpening(true);
    setWorkspaceError('');
    try { await onOpenWorkspace(organization); }
    catch (error) { setWorkspaceError(error?.message || 'Не удалось открыть организацию.'); }
    finally { setOpening(false); }
  }

  async function promote() {
    if (operation.current || !promotion || (promotion.kind === 'enabled' ? !onSetUserEnabled : !onAssignRole)) return;
    operation.current = true;
    setPromoting(true);
    setPromotionError('');
    try {
      const result = promotion.kind === 'enabled' ? await onSetUserEnabled(organization.id, promotion.member, promotion.enabled) : await onAssignRole(organization.id, promotion.member, promotion.role);
      if (result === false || result?.ok === false) throw new Error('Не удалось назначить роль.');
      setNotice(promotion.kind === 'enabled' ? 'Статус пользователя изменён' : 'Роль пользователя изменена');
      setPromotion(null);
    } catch (error) { setPromotionError(error?.message || 'Не удалось назначить роль. Попробуйте ещё раз.'); }
    finally { operation.current = false; setPromoting(false); }
  }

  function openPromotion(member, role) {
    setPromotion({ member, role });
    setPromotionError('');
  }

  return <AppShell role="OVERLORD"><section className="tm-organization-detail">
    <nav className="tm-org-breadcrumb" aria-label="Хлебные крошки"><Link to={backTo}>Организации</Link><span>/</span><span>{organization?.name || 'Организация'}</span></nav>
    {!organization ? <output className="tm-org-unavailable"><h1>Организация пока недоступна</h1><p>Данные организации ещё не подключены.</p></output> : <>
      <OrganizationHeading organization={organization} apiMode={apiMode} active={active} onOpenWorkspace={onOpenWorkspace} opening={opening} openWorkspace={openWorkspace} setContact={setContact} setEditing={setEditing} />
      {workspaceError && <p className="tm-org-error" role="alert">{workspaceError}</p>}
      {notice && <output>{notice}</output>}
      <nav className="tm-directory-tabs" aria-label="Разделы организации">{visibleTabs.map(([key, label]) => <button key={key} aria-current={tab === key ? 'page' : undefined} className={tab === key ? 'is-active' : ''} onClick={() => setParams(previous => { const next = new URLSearchParams(previous); next.set('tab', key); return next; })}>{label}{Array.isArray(values[key]) ? ` · ${values[key].length}` : ''}</button>)}</nav>
      {tab === 'requests' && <><p className="tm-org-detail-info"><img src="/icons/meeting-info.svg" alt="" width="20" height="20" />Подтвердить может суперадминистратор организации или вы как оверлорд.</p>{apiMode ? <ConnectedRegistrationRequests embedded /> : <RegistrationRequestsPage key={organization.id} embedded role="OVERLORD" requests={requests} onApprove={onApprove} onReject={onReject} onUndo={onUndo} />}</>}
      {['administrators', 'trackers', 'disabled-superadmins'].includes(tab) && <div className="tm-org-panel"><OrganizationMembers members={members} currentUsername={currentUsername} apiMode={apiMode} onAssignRole={onAssignRole} onSetUserEnabled={onSetUserEnabled} openPromotion={openPromotion} setPromotion={setPromotion} setPromotionError={setPromotionError} /></div>}
      {contact && <OrganizationContacts organization={organization} onClose={() => setContact(false)} />}
      {editing && <OrganizationsPage apiMode={apiMode} embedded organizations={[organization]} initialEditor={organization} onUpdate={onUpdate} onToggle={onToggle} onDelete={onDelete} deletionPreview={deletionPreview} onEditorClose={() => setEditing(false)} />}
      {promotion && <PromotionDialog promotion={promotion} organization={organization} promoting={promoting} promotionError={promotionError} onSetUserEnabled={onSetUserEnabled} onAssignRole={onAssignRole} operation={operation} setPromotion={setPromotion} promote={promote} />}
    </>}
  </section></AppShell>;
}
