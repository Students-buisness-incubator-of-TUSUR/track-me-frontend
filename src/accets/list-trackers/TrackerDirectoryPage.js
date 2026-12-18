import SelectBox from '../select-box/select-box';
import RoleFilter from './RoleFilter';
import { useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import AppShell from '../app-shell/AppShell';
import Dialog from '../app-shell/Dialog';
import { fetchAdministrators, fetchSuperAdministrators, fetchTrackers, fetchTeams, fetchStreams, fetchUserTeams } from '../../services/requests';
import OrganizationWorkspaceContext from '../organizations/OrganizationWorkspaceContext';
import { backendURLBackend, backendURLSSO } from '../../services/constants';
import { getCsrfConfigForFetch } from '../../utils/csrf-utils';
import './TrackerDirectoryPage.css';
import { readAllPages as readPages } from '../../services/read-all-pages';
import usePaginationScroll from '../hooks/usePaginationScroll';
import { getPrimaryRole, isActiveMember } from '../../utils/user-role';
import { RegistrationRequestsContext } from './RegistrationRequestsContext';
import { workspaceFetch as fetch } from '../../services/organization-workspace-fetch';

const blockedRoles = [['SUPER_ADMIN', 'Суперадминистраторы'], ['ADMIN', 'Администраторы'],
  ['TRACKER', 'Трекеры'], ['OVERLORD', 'Оверлорды']];
const roleRank = new Map(blockedRoles.map(([key], index) => [key, index]));
const rank = user => roleRank.get(getPrimaryRole(user.roles)) ?? blockedRoles.length;

function BlockedRoleFilter({ users, matching, value, onChange }) {
  const roles = new Set(users.map(user => getPrimaryRole(user.roles)));
  const filters = [['', 'Все'], ...blockedRoles.filter(([key]) => roles.has(key) || key === value)];
  const counts = new Map();
  for (const user of matching) {
    const key = getPrimaryRole(user.roles);
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  return <RoleFilter label="Фильтр заблокированных по роли" mobileLabel="Роль"
    filters={filters} value={value} onChange={onChange} countFor={key => key ? counts.get(key) || 0 : matching.length} />;
}

function blockedUsers(lists) {
  const unique = new Map();
  for (const user of lists.flat()) {
    const previous = unique.get(user.username);
    if (!previous || rank(user) < rank(previous)) unique.set(user.username, user);
  }
  return [...unique.values()].sort((a, b) => rank(a) - rank(b) ||
    (a.fullName || a.username).localeCompare(b.fullName || b.username, 'ru'));
}

export async function loadDirectory(locked, category = 'trackers', role = 'ADMIN', inactive = false) {
  const categories = locked && ['SUPER_ADMIN', 'OVERLORD'].includes(role)
    ? ['trackers', 'administrators'] : [category];
  if (locked && role === 'OVERLORD') categories.push('superAdmins');
  const catalogs = { trackers: fetchTrackers, administrators: fetchAdministrators, superAdmins: fetchSuperAdministrators };
  // ponytail: client search joins complete, paginated user/team lists for current deployment sizes.
  // Move search and team counts into a directory endpoint when those lists become large.
  const [users, teams, streams] = await Promise.allSettled([
    Promise.all(categories.map(async userCategory => {
      const fetchUsers = catalogs[userCategory];
      return readPages(async page => {
        const response = await fetchUsers({ page, size: 100, sort: ['fullName,asc'],
          filters: [{ fieldName: 'accountNonLocked', type: 'EQ', value: !locked }] });
        if (response.status === 403) {
          const error = new Error(userCategory === 'administrators'
            ? 'Список администраторов доступен только суперадминистратору.' : 'Нет доступа к списку пользователей.');
          error.code = 'forbidden';
          throw error;
        }
        return response;
      });
    })).then(lists => locked ? blockedUsers(lists) : lists[0]),
    readPages(page => fetchTeams({ page, size: 100, admin: true, filters: [] })),
    readPages(page => fetchStreams({ page, size: 100, admin: true })),
  ]);
  if (users.status === 'rejected') throw users.reason;
  const matchesState = inactive ? user => user.enabled === false && user.accountNonLocked !== false : isActiveMember;
  const members = locked ? users.value : users.value.filter(matchesState);
  return { users: members, teams: teams.status === 'fulfilled' ? teams.value : null,
    streams: streams.status === 'fulfilled' ? streams.value : null };
}

async function executeDirectoryAction(type, user, target, candidates) {
  const transferring = type === 'transfer';
  const endpointAction = type === 'block' ? 'disable' : type;
  const path = type === 'delete' ? '' : `/${endpointAction}`;
  const url = transferring ? `${backendURLBackend}/api/v1/admin/team-cards/reassign`
    : `${backendURLSSO}/api/v1/users${path}?${new URLSearchParams({ username: user.username })}`;
  const response = await fetch(url, {
    method: type === 'delete' ? 'DELETE' : 'POST', credentials: 'include',
    headers: { 'Content-Type': 'application/json', ...getCsrfConfigForFetch() },
    ...(transferring ? { body: JSON.stringify({ fromUsername: user.username, toUsername: target,
      toUserFullName: candidates.find(item => item.username === target)?.fullName || target }) } : {}),
  });
  if (!response.ok) throw new Error('Не удалось выполнить действие. Попробуйте ещё раз.');
  if (transferring) {
    const verification = await fetchUserTeams(user.username);
    if (!verification.ok || (await verification.json()).length !== 0) {
      throw new Error('Запрос отправлен, но передачу всех команд подтвердить не удалось. Обновите список перед повтором.');
    }
  }
  return transferring;
}

const deletableUser = (user, locked) => locked || user.enabled === false || user.accountNonLocked === false;
const userRoleLabels = { TRACKER: 'Трекер', ADMIN: 'Администратор', SUPER_ADMIN: 'Суперадминистратор', OVERLORD: 'Оверлорд' };

const actionLabels = { enable: 'Активировать', disable: 'Отключить', block: 'Заблокировать',
  unlock: 'Разблокировать', delete: 'Удалить пользователя', transfer: 'Передать команды' };

function accountAction(user, locked) {
  if (locked) return 'unlock';
  return user.enabled ? 'disable' : 'block';
}

function actionUnavailable(action, teams, error, target) {
  if (['delete', 'transfer'].includes(action.type) && (!teams || error)) return true;
  if (action.type === 'delete') return teams.length > 0;
  return action.type === 'transfer' && (!target || !teams.length);
}

function DirectoryActionDialog({ role, action, actionTeams, actionError, target, candidates, busy, closeAction, setTarget, submitAction }) {
  return <Dialog title={actionLabels[action.type]} onClose={closeAction}>
      <div className="tm-directory-dialog"><p><strong>{action.user.fullName || action.user.username}</strong></p>
        {['delete', 'transfer'].includes(action.type) && actionTeams === null && !actionError && <output>Проверяем команды…</output>}
        {action.type === 'delete' && actionTeams?.length > 0 && <><p>У пользователя есть команды. Перед удалением передайте их другому трекеру.</p><ul>{actionTeams.map(team => <li key={team.id}>{team.name}</li>)}</ul></>}
        {action.type === 'delete' && actionTeams?.length === 0 && <p>Удалить аккаунт? Это действие нельзя отменить.</p>}
        {action.type === 'transfer' && actionTeams && <><p>Команд для передачи: {actionTeams.length}</p>{actionTeams.length > 0 && <label>Новый трекер<SelectBox value={target} onChange={event => setTarget(event.target.value)} disabled={busy}><option value="">Выберите трекера</option>{candidates.map(user => <option key={user.username} value={user.username}>{user.fullName || user.username} ({user.username})</option>)}</SelectBox></label>}</>}
        {action.type === 'disable' && <p>Отключить доступ пользователя?</p>}
        {action.type === 'block' && <p>Заблокировать отключённый аккаунт?</p>}
        {action.type === 'enable' && <p>Активировать аккаунт пользователя?</p>}
        {action.type === 'unlock' && <p>Снять блокировку? Если аккаунт останется неактивным, активируйте его во вкладке «{role === 'ADMIN' ? 'Неактивированные' : 'Заявки'}».</p>}
        {actionError && <p role="alert" className="tm-directory-error">{actionError}</p>}
        <div className="tm-directory-dialog-actions"><button type="button" className="tm-button tm-button-secondary" disabled={busy} onClick={closeAction}>Отмена</button>
          <button type="button" className="tm-button" disabled={busy || actionUnavailable(action, actionTeams, actionError, target)} onClick={submitAction}>{busy ? 'Сохраняем…' : actionLabels[action.type]}</button></div>
      </div>
    </Dialog>;
}

function DirectoryContent({ loading, error, filtered, hasFilters, onRetry, data, visible, administrators, canManageUser, locked, openAction, currentPage, pageCount, update }) {
  if (loading) return <output className="tm-directory-state">Загружаем пользователей…</output>;
  if (error) return <div className="tm-directory-state" role="alert"><p>{error}</p><button className="tm-button" onClick={onRetry}>Повторить</button></div>;
  if (!filtered.length) return <div className="tm-directory-state"><h2>{hasFilters ? 'Ничего не найдено' : 'Пользователей пока нет'}</h2>{hasFilters && <p>Измените поисковый запрос или фильтр</p>}</div>;
  const roleLabel = administrators ? 'Администратор' : 'Трекер';
  const userLabel = locked ? 'Пользователь' : roleLabel;
  return <><table className="tm-directory-table"><thead><tr><th>{userLabel}</th><th>Почта</th><th>Команд</th><th><span className="tm-directory-sr">Действия</span></th></tr></thead><tbody>
            {visible.map(user => <tr key={user.username}><td data-label={userLabel}><Link className="tm-directory-name" to={`/profile/${encodeURIComponent(user.username)}`}>{user.fullName || user.username}</Link><small>{user.username}</small>{locked && <span className="tm-directory-role">Роль: {userRoleLabels[getPrimaryRole(user.roles)] || 'не указана'}</span>}</td>
              <td data-label="Почта">{user.email || '—'}</td><td data-label="Команд">{data.teams ? new Set(data.teams.filter(team => team.username === user.username).map(team => team.id)).size : '—'}</td>
              <td className="tm-directory-action-cell">{canManageUser(user) && <details className="tm-directory-actions"><summary aria-label={`Действия: ${user.fullName || user.username}`}>···</summary><div>
                <Link to={`/profile/${encodeURIComponent(user.username)}`}>Открыть профиль</Link>
                {!locked && <button type="button" onClick={event => openAction('transfer', user, event)}>Передать команды</button>}
                {!locked && user.enabled === false && <button type="button" onClick={event => openAction('enable', user, event)}>Активировать</button>}
                <button type="button" onClick={event => openAction(accountAction(user, locked), user, event)}>{actionLabels[accountAction(user, locked)]}</button>
                {(locked || user.enabled === false || user.accountNonLocked === false) && <button type="button" className="is-danger" onClick={event => openAction('delete', user, event)}>Удалить пользователя</button>}
              </div></details>}</td></tr>)}
          </tbody></table>
          <div className="tm-directory-pagination"><span>Показаны {currentPage * 16 + 1}–{Math.min((currentPage + 1) * 16, filtered.length)} из {filtered.length}</span><div><button type="button" disabled={!currentPage} onClick={() => update('page', String(currentPage - 1))}>Назад</button><span>{currentPage + 1} / {pageCount}</span><button type="button" disabled={currentPage + 1 >= pageCount} onClick={() => update('page', String(currentPage + 1))}>Далее</button></div></div></>;
}

function DirectoryTabs({ role, registrationRequests, administrators, locked, inactive, update }) {
  return <nav className="tm-directory-tabs" aria-label="Категории пользователей">
        {role === 'SUPER_ADMIN' && <Link to="/registration-requests">Заявки{registrationRequests?.requests?.length > 0 ? ` · ${registrationRequests.requests.length}` : ''}</Link>}
        {administrators ? <Link to="/list-trackers">Трекеры</Link> : <button type="button" className={!locked && !inactive ? 'is-active' : ''} aria-current={!locked && !inactive ? 'page' : undefined} onClick={() => update('tab', '')}>Трекеры</button>}
        {role === 'ADMIN' && !administrators && <button type="button" className={inactive ? 'is-active' : ''} aria-current={inactive ? 'page' : undefined} onClick={() => update('tab', 'inactive')}>Неактивированные</button>}
        {(administrators || role === 'SUPER_ADMIN') && (administrators ? <button type="button" className={!locked ? 'is-active' : ''} aria-current={!locked ? 'page' : undefined} onClick={() => update('tab', '')}>Администраторы</button> : <Link to="/list-admins">Администраторы</Link>)}
        <button type="button" className={locked ? 'is-active' : ''} aria-current={locked ? 'page' : undefined} onClick={() => update('tab', 'locked')}>Заблокированные</button>
      </nav>;
}

export default function TrackerDirectoryPage({ role = 'ADMIN', category = 'trackers', currentUsername = '' }) {
  const registrationRequests = useContext(RegistrationRequestsContext);
  const administrators = category === 'administrators';
  const [params, setParams] = useSearchParams();
  const locked = params.get('tab') === 'locked';
  const inactive = role === 'ADMIN' && !administrators && params.get('tab') === 'inactive';
  const directoryRole = useContext(OrganizationWorkspaceContext) ? 'OVERLORD' : role;
  const selectedRole = locked ? params.get('role') || '' : '';
  const query = params.get('q') || '';
  const streamId = params.get('stream') || '';
  const hasFilters = Boolean(query || streamId || selectedRole);
  const page = Math.max(0, Number.parseInt(params.get('page'), 10) || 0);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [action, setAction] = useState(null);
  const [actionTeams, setActionTeams] = useState(null);
  const [actionError, setActionError] = useState('');
  const [target, setTarget] = useState('');
  const [candidates, setCandidates] = useState([]);
  const [busy, setBusy] = useState(false);
  const operation = useRef(false);
  const generation = useRef(0);
  const [notice, setNotice] = useState('');
  const canManageUser = user => user.username !== currentUsername && getPrimaryRole(user.roles) !== 'SUPER_ADMIN' && getPrimaryRole(user.roles) !== 'OVERLORD';

  function update(key, value) {
    const next = new URLSearchParams(params);
    if (key === 'tab') next.delete('role');
    if (value) next.set(key, value); else next.delete(key);
    if (key !== 'page') next.delete('page');
    setParams(next, { replace: true });
  }

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    loadDirectory(locked, category, directoryRole, inactive).then(value => { if (active) setData(value); })
      .catch(error_ => { if (active) { setData(null); setError(error_.code === 'forbidden' ? error_.message : 'Не удалось загрузить пользователей. Попробуйте ещё раз.'); } })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [locked, inactive, attempt, category, directoryRole]);

  useEffect(() => () => { generation.current += 1; }, []);

  const matching = useMemo(() => (data?.users || []).filter(user => {
    const text = [user.fullName, user.email, user.username].filter(Boolean).join(' ').toLocaleLowerCase('ru');
    const matchesStream = !streamId || (data?.teams || []).some(team => team.username === user.username &&
      team.streams?.some(stream => String(stream.id) === streamId));
    return text.includes(query.trim().toLocaleLowerCase('ru')) && matchesStream;
  }), [data, query, streamId]);
  const filtered = selectedRole ? matching.filter(user => getPrimaryRole(user.roles) === selectedRole) : matching;
  const pageCount = Math.max(1, Math.ceil(filtered.length / 16));
  const currentPage = Math.min(page, pageCount - 1);
  const listStart = usePaginationScroll(page, !loading && !error);
  const visible = filtered.slice(currentPage * 16, (currentPage + 1) * 16);

  function closeAction() {
    if (operation.current) return;
    generation.current += 1;
    setAction(null);
    setActionError('');
  }

  async function openAction(type, user, event) {
    if (!canManageUser(user)) return;
    if (type === 'delete' && !locked && user.enabled !== false && user.accountNonLocked !== false) return;
    event.currentTarget.closest('details')?.removeAttribute('open');
    const request = ++generation.current;
    setAction({ type, user });
    setActionTeams(null);
    setActionError('');
    setTarget('');
    setCandidates([]);
    if (!['delete', 'transfer'].includes(type)) return;
    try {
      const response = await fetchUserTeams(user.username);
      if (!response.ok) throw new Error('Не удалось загрузить команды пользователя.');
      const teams = await response.json();
      if (!Array.isArray(teams)) throw new Error('Некорректный список команд пользователя.');
      if (generation.current !== request) return;
      setActionTeams(teams);
      if (type === 'transfer') {
        const users = await readPages(page => fetchTrackers({ page, size: 100, sort: ['fullName,asc'], filters: [
          { fieldName: 'accountNonLocked', type: 'EQ', value: true },
        ] }));
        if (generation.current === request) setCandidates(users.filter(item => item.enabled && item.username !== user.username));
      }
    } catch {
      if (generation.current === request) setActionError('Не удалось загрузить данные для этого действия. Закройте окно и попробуйте ещё раз.');
    }
  }

  async function submitAction() {
    if (!action || operation.current) return;
    const { type, user } = action;
    if (!canManageUser(user)) return;
    if (actionUnavailable(action, actionTeams, actionError, target)) return;
    if (type === 'delete' && !deletableUser(user, locked)) return;
    operation.current = true;
    setBusy(true);
    setActionError('');
    const request = generation.current;
    try {
      const transferring = await executeDirectoryAction(type, user, target, candidates);
      const fresh = await loadDirectory(locked, category, directoryRole, inactive).catch(() => {
        throw new Error('Запрос отправлен, но обновить список не удалось. Закройте окно и обновите страницу.');
      });
      if (generation.current !== request) return;
      setData(fresh);
      registrationRequests?.refresh();
      setAction(null);
      setNotice(transferring ? 'Команды переданы' : 'Список пользователей обновлён');
    } catch (error_) {
      if (generation.current === request) setActionError(error_.message || 'Не удалось выполнить действие');
    } finally {
      operation.current = false;
      setBusy(false);
    }
  }

  return <AppShell role={role}>
    <section className="tm-directory tm-pagination-start" ref={listStart}>
      <div className="tm-page-heading"><div><h1>Пользователи</h1></div></div>
      <DirectoryTabs role={role} registrationRequests={registrationRequests} administrators={administrators} locked={locked} inactive={inactive} update={update} />
      {locked && !loading && data && <BlockedRoleFilter users={data.users} matching={matching}
        value={selectedRole} onChange={value => update('role', value)} />}
      <div className="tm-directory-filters">
        <label><span className="tm-directory-sr">Поиск по имени, почте или нику</span><input type="search" value={query} placeholder="Поиск по имени, почте или нику" onChange={event => update('q', event.target.value)} /></label>
        {data?.streams && data?.teams && <label><span className="tm-directory-sr">Поток</span><SelectBox value={streamId} onChange={event => update('stream', event.target.value)}><option value="">Поток: все</option>
          {data.streams.map(stream => <option key={stream.id} value={stream.id}>{stream.name}</option>)}</SelectBox></label>}
        {hasFilters && <button type="button" className="tm-directory-reset" onClick={() => { const next = new URLSearchParams(); if (locked || inactive) next.set('tab', params.get('tab'));
          setParams(next); }}>Сбросить</button>}
      </div>
      {notice && <output className="tm-directory-notice">{notice}</output>}
      {!loading && data && (!data.teams || !data.streams) && <p className="tm-directory-error" role="alert">Не удалось загрузить часть данных списка. <button type="button" onClick={() => setAttempt(value => value + 1)}>Повторить</button></p>}
      <div className="tm-directory-panel" aria-busy={loading}><DirectoryContent loading={loading} error={error} filtered={filtered} hasFilters={hasFilters} onRetry={() => setAttempt(value => value + 1)} data={data} visible={visible} administrators={administrators} canManageUser={canManageUser} locked={locked} openAction={openAction} currentPage={currentPage} pageCount={pageCount} update={update} /></div>
    </section>
    {action && <DirectoryActionDialog role={role} action={action} actionTeams={actionTeams} actionError={actionError} target={target} candidates={candidates} busy={busy} closeAction={closeAction} setTarget={setTarget} submitAction={submitAction} />}
  </AppShell>;
}
