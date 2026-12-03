import { useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import AppShell from '../app-shell/AppShell';
import Dialog from '../app-shell/Dialog';
import { getPrimaryRole } from '../../utils/user-role';
import OrganizationsPage, { OrganizationContacts } from './OrganizationsPage';
import RegistrationRequestsPage from '../list-trackers/RegistrationRequestsPage';
import './OrganizationDetailsPage.css';
import OrganizationWorkspace from './OrganizationWorkspace';

const tabs = [['requests', 'Заявки'], ['administrators', 'Администраторы'], ['trackers', 'Трекеры']];
const dateLabel = value => /^\d{4}-\d{2}-\d{2}$/.test(value || '') ? value.split('-').reverse().join('.') : 'не указан';

// All data and operations are scoped by the owner. Never reuse unscoped user/stream API calls here.
export default function OrganizationDetailsPage({ organization = null, requests = null, administrators = null,
  trackers = null, onUpdate, onApprove, onReject, onUndo, onAssignRole, onDelete, onToggle, deletionPreview = false,
  currentUsername = '', onOpenWorkspace, backTo = '/organizations', apiMode = false, onSetUserEnabled }) {
  const [params, setParams] = useSearchParams();
  const visibleTabs = apiMode ? [['workspace', 'Потоки и команды'], ['administrators', 'Администраторы'], ['trackers', 'Трекеры']] : tabs;
  const tab = visibleTabs.some(([key]) => key === params.get('tab')) ? params.get('tab') : apiMode ? 'workspace' : 'requests';
  const [contact, setContact] = useState(false);
  const [editing, setEditing] = useState(false);
  const [workspaceError, setWorkspaceError] = useState('');
  const [opening, setOpening] = useState(false);
  const [promotion, setPromotion] = useState(null);
  const [promoting, setPromoting] = useState(false);
  const [promotionError, setPromotionError] = useState('');
  const [notice, setNotice] = useState('');
  const operation = useRef(false);
  const members = tab === 'administrators' ? administrators : trackers;
  const values = { requests, administrators, trackers };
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
    } catch (failure) { setPromotionError(failure?.message || 'Не удалось назначить роль. Попробуйте ещё раз.'); }
    finally { operation.current = false; setPromoting(false); }
  }

  function openPromotion(member, role) {
    setPromotion({ member, role });
    setPromotionError('');
  }

  return <AppShell role="OVERLORD"><section className="tm-organization-detail">
    <nav className="tm-org-breadcrumb" aria-label="Хлебные крошки"><Link to={backTo}>Организации</Link><span>/</span><span>{organization?.name || 'Организация'}</span></nav>
    {!organization ? <div className="tm-org-unavailable" role="status"><h1>Организация пока недоступна</h1><p>Данные организации ещё не подключены.</p></div> : <>
      <header className="tm-org-detail-heading"><div><div className="tm-org-detail-title"><h1>{organization.name}</h1><span className={`tm-org-detail-status${active ? ' is-active' : ''}`}>{active ? 'Активна' : 'Неактивна'}</span></div>
        {apiMode ? <p>Срок действия: {organization.registrationEnd ? `до ${dateLabel(organization.registrationEnd)}` : 'бессрочно'}</p> : <><p>Регистрация: {dateLabel(organization.registrationStart)} – {dateLabel(organization.registrationEnd)}</p><p>{[organization.email, organization.phoneNumber].filter(Boolean).join(' · ') || 'Контакты не указаны'}</p></>}
      </div><div className="tm-org-detail-actions">{!apiMode && <><button className="tm-org-button tm-org-primary" disabled={!onOpenWorkspace || opening} onClick={openWorkspace}>Открыть организацию</button><button className="tm-org-button" onClick={() => setContact(true)}>Связаться</button></>}<button className="tm-org-button" onClick={() => setEditing(true)}>Изменить</button></div></header>
      {workspaceError && <p className="tm-org-error" role="alert">{workspaceError}</p>}
      {notice && <p role="status">{notice}</p>}
      <nav className="tm-directory-tabs" aria-label="Разделы организации">{visibleTabs.map(([key, label]) => <button key={key} aria-current={tab === key ? 'page' : undefined} className={tab === key ? 'is-active' : ''} onClick={() => setParams(previous => { const next = new URLSearchParams(previous); next.set('tab', key); return next; })}>{label}{Array.isArray(values[key]) ? ` · ${values[key].length}` : ''}</button>)}</nav>
      {tab === 'workspace' ? <OrganizationWorkspace key={organization.id} organization={organization} /> : tab === 'requests' ? <><p className="tm-org-detail-info"><img src="/icons/meeting-info.svg" alt="" width="20" height="20" />Подтвердить может суперадминистратор организации или вы как оверлорд.</p><RegistrationRequestsPage key={organization.id} embedded role="OVERLORD" requests={requests} onApprove={onApprove} onReject={onReject} onUndo={onUndo} /></> :
        <div className="tm-org-panel">{!Array.isArray(members) ? <p role="status">Список пользователей пока недоступен.</p> : members.length === 0 ? <p>Пользователей пока нет.</p> : <ul className="tm-org-members">{members.map(member => {
          const memberRole = getPrimaryRole(member.roles);
          return <li key={member.id} className="tm-org-member-row"><div className="tm-org-member-identity"><strong>{member.fullName || member.username}</strong><p>{[member.email, member.username ? `@${member.username}` : ''].filter(Boolean).join(' · ')}</p></div><span className="tm-org-member-role">{memberRole === 'OVERLORD' ? 'Оверлорд' : memberRole === 'SUPER_ADMIN' ? 'Суперадминистратор' : tab === 'administrators' ? 'Администратор' : 'Трекер'}</span>
            {['TRACKER', 'ADMIN', 'SUPER_ADMIN'].includes(memberRole) && member.username !== currentUsername && <details className="tm-org-member-menu"><summary aria-label={`Действия: ${member.fullName || member.username}`}>Действия</summary><div>
              {memberRole === 'ADMIN' && <button className="tm-org-button" disabled={!onAssignRole} onClick={() => openPromotion(member, 'SUPER_ADMIN')}>Сделать суперадминистратором</button>}
              {apiMode && <button className="tm-org-button" disabled={!onSetUserEnabled} onClick={() => { setPromotion({ member, kind: 'enabled', enabled: !member.enabled }); setPromotionError(''); }}>{member.enabled ? 'Отключить пользователя' : 'Активировать пользователя'}</button>}
              {!apiMode && <button className="tm-org-button" disabled={!onAssignRole} onClick={() => openPromotion(member, 'OVERLORD')}>Сделать оверлордом</button>}
            </div></details>}
          </li>;
        })}</ul>}</div>}
      {contact && <OrganizationContacts organization={organization} onClose={() => setContact(false)} />}
      {editing && <OrganizationsPage apiMode={apiMode} embedded organizations={[organization]} initialEditor={organization} onUpdate={onUpdate} onToggle={onToggle} onDelete={onDelete} deletionPreview={deletionPreview} onEditorClose={() => setEditing(false)} />}
      {promotion && <Dialog title={promotion.kind === 'enabled' ? `${promotion.enabled ? 'Активировать' : 'Отключить'} пользователя ${promotion.member.fullName || promotion.member.username}?` : `Сделать ${promotion.member.fullName || promotion.member.username} ${promotion.role === 'OVERLORD' ? 'оверлордом' : 'суперадминистратором'}?`} className="tm-org-dialog" onClose={() => { if (!operation.current) setPromotion(null); }}>
        <p>{promotion.kind === 'enabled' ? 'Изменится доступ пользователя к системе. Организация и его команды не удаляются.' : promotion.role === 'OVERLORD' ? 'Он получит доступ ко всем организациям и сможет назначать суперадминистраторов и оверлордов.' : `Он сможет подтверждать администраторов и трекеров организации «${organization.name}». Зарегистрироваться суперадминистратором нельзя — роль назначаете только вы.`}</p>
        {promotionError && <p className="tm-org-error" role="alert">{promotionError}</p>}
        <div className="tm-org-form-actions"><button className="tm-org-button" disabled={promoting} onClick={() => setPromotion(null)}>Отмена</button><button className="tm-org-button tm-org-primary" disabled={promoting || (promotion.kind === 'enabled' ? !onSetUserEnabled : !onAssignRole)} onClick={promote}>{promoting ? 'Сохранение…' : promotion.kind === 'enabled' ? 'Подтвердить' : 'Назначить'}</button></div>
      </Dialog>}
    </>}
  </section></AppShell>;
}
