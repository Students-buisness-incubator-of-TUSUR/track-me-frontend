import { useContext, useEffect, useId, useRef, useState } from 'react';
import { Link, UNSAFE_DataRouterContext, useNavigate, useParams } from 'react-router-dom';
import { useTeamEntryState } from '../../utils/team-navigation';
import RouteLeaveGuard from '../app-shell/RouteLeaveGuard';
import Dialog from '../app-shell/Dialog';
import AppShell from '../app-shell/AppShell';
import { fetchTeams, fetchUserInfo, updateUserInfo } from '../../services/requests';
import { getPrimaryRole, getStartPage } from '../../utils/user-role';
import { isValidUsername } from '../../utils/validation';
import noUserPhoto from '../../files/no-user-photo.png';
import './ProfilePage.css';
import PasswordChange from './PasswordChange';

const roleLabels = { TRACKER: 'Трекер', ADMIN: 'Администратор', SUPER_ADMIN: 'Суперадминистратор', OVERLORD: 'Оверлорд' };
const statusLabels = { OK: 'Всё хорошо', WITH_ISSUES: 'Есть проблемы', MANY_ISSUES: 'Серьёзные проблемы' };
const editableFields = ['fullName', 'email', 'phoneNumber'];
const cleanFields = data => ({
  fullName: (data.fullName || '').trim(),
  email: (data.email || '').trim(),
  phoneNumber: (data.phoneNumber || '').replace(/[\s()-]/g, ''),
});

async function readProfile(response) {
  if (response.status === 403) throw new Error('Нет доступа к просмотру этого профиля');
  if (response.status === 404) throw new Error('Пользователь не найден');
  if (response.status === 401) throw new Error('Сессия истекла. Войдите в аккаунт ещё раз.');
  if (!response.ok) throw new Error('Не удалось загрузить профиль');
  const data = await response.json();
  if (!data || typeof data.username !== 'string') throw new Error('Не удалось загрузить профиль');
  return data;
}

export default function ProfilePage() {
  const teamNavigation = useTeamEntryState();
  const { username } = useParams();
  const navigate = useNavigate();
  const dataRouter = useContext(UNSAFE_DataRouterContext);
  const [pendingNavigation, setPendingNavigation] = useState('');
  const fieldPrefix = useId();
  const formRef = useRef(null);
  const generation = useRef(0);
  const busy = useRef(false);
  const [currentUser, setCurrentUser] = useState(null);
  const [userData, setUserData] = useState(null);
  const [draft, setDraft] = useState({});
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [fieldErrors, setFieldErrors] = useState({});
  const [saveError, setSaveError] = useState('');
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');
  const [teams, setTeams] = useState(null);
  const [teamsError, setTeamsError] = useState(false);
  const [teamAttempt, setTeamAttempt] = useState(0);
  const role = getPrimaryRole(currentUser?.roles);
  const ownProfile = Boolean(currentUser && userData && currentUser.username === userData.username);
  const targetRole = getPrimaryRole(userData?.roles);
  const original = cleanFields(userData || {});
  const changes = cleanFields(draft);
  const dirty = editableFields.some(name => original[name] !== changes[name]);
  const targetUsername = userData?.username;
  const teamPage = role === 'TRACKER' ? '/team-cards' : `/all-team-cards?username=${encodeURIComponent(targetUsername || '')}`;
  const activeTeams = (teams || []).filter(team => team.enabled !== false && !team.passive);
  // Keep the legacy profile counter: active cards are identified by enabled.
  const activeTeamCount = (teams || []).filter(team => team.enabled === true).length;
  const canViewTeams = Boolean(targetRole && role !== 'OVERLORD' && (ownProfile || ['ADMIN', 'SUPER_ADMIN'].includes(role)));
  useEffect(() => {
    if (!ownProfile || !dirty) return;
    const beforeUnload = event => { event.preventDefault(); event.returnValue = ''; };
    const beforeNavigate = event => {
      const link = event.target.closest?.('a[href]');
      if (!link || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || link.target === '_blank' || link.hasAttribute('download')) return;
      const url = new URL(link.href, window.location.href);
      if (url.origin !== window.location.origin || url.href === window.location.href) return;
      event.preventDefault();
      event.stopPropagation();
      setPendingNavigation(`${url.pathname}${url.search}${url.hash}`);
    };
    window.addEventListener('beforeunload', beforeUnload);
    if (!dataRouter) document.addEventListener('click', beforeNavigate, true);
    return () => { window.removeEventListener('beforeunload', beforeUnload); document.removeEventListener('click', beforeNavigate, true); };
  }, [ownProfile, dirty, dataRouter]);

  useEffect(() => {
    const request = ++generation.current;
    busy.current = false;
    setLoading(true);
    setLoadError('');
    setSaveError('');
    setFieldErrors({});
    setNotice('');
    setUserData(null);
    setSaving(false);
    async function load() {
      try {
        if (username && !isValidUsername(username)) throw new Error('Некорректное имя пользователя');
        const user = await readProfile(await fetchUserInfo({}));
        if (generation.current !== request) return;
        setCurrentUser(user);
        const target = !username || username === user.username
          ? user : await readProfile(await fetchUserInfo({ username: encodeURIComponent(username) }));
        if (generation.current !== request) return;
        setUserData(target);
        setDraft(target);
      } catch (error) {
        if (generation.current === request) setLoadError(error.message || 'Не удалось загрузить профиль');
      } finally {
        if (generation.current === request) setLoading(false);
      }
    }
    load();
    return () => { generation.current += 1; };
  }, [username, attempt]);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(''), 5000);
    return () => clearTimeout(timer);
  }, [notice]);

  useEffect(() => {
    let active = true;
    setTeams(null);
    setTeamsError(false);
    if (!targetUsername || !targetRole) return;
    if (role === 'OVERLORD' || (!ownProfile && !['ADMIN', 'SUPER_ADMIN'].includes(role))) return;
    async function loadTeams() {
      try {
        const result = [];
        let page = 0;
        let totalPages = 1;
        do {
          const response = await fetchTeams({ page, size: 100,
            filters: [{ fieldName: 'username', type: 'EQ', value: targetUsername }],
            admin: ['ADMIN', 'SUPER_ADMIN'].includes(role) });
          if (!response.ok) throw new Error('Не удалось загрузить команды');
          const data = await response.json();
          result.push(...(data.content || []));
          totalPages = data.page?.totalPages || data.totalPages || 1;
          page += 1;
        } while (active && page < totalPages);
        if (active) setTeams([...new Map(result.map(team => [team.id, team])).values()]);
      } catch {
        if (active) setTeamsError(true);
      }
    }
    loadTeams();
    return () => { active = false; };
  }, [targetUsername, targetRole, ownProfile, role, teamAttempt]);

  function change(event) {
    const { name, value } = event.target;
    setDraft(previous => ({ ...previous, [name]: value }));
    setFieldErrors(previous => ({ ...previous, [name]: '' }));
    setSaveError('');
    setNotice('');
  }

  async function save(event) {
    event.preventDefault();
    if (!ownProfile || !dirty || busy.current) return;
    const errors = {};
    if (!changes.fullName) errors.fullName = 'Укажите ФИО';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(changes.email)) errors.email = 'Введите корректную почту';
    if (!/^\+?\d{10,15}$/.test(changes.phoneNumber)) errors.phoneNumber = 'Введите телефон: от 10 до 15 цифр';
    setFieldErrors(errors);
    setSaveError('');
    if (Object.keys(errors).length) {
      formRef.current?.elements.namedItem(Object.keys(errors)[0])?.focus();
      return;
    }
    const request = generation.current;
    busy.current = true;
    setSaving(true);
    setNotice('');
    try {
      const response = await updateUserInfo({ newUserData: {
        ...changes,
        avatarUrl: userData.avatarUrl || noUserPhoto,
      } });
      if (!response.ok) {
        const body = await response.json().catch(() => ({}));
        throw new Error(body.message || 'Не удалось сохранить данные. Попробуйте ещё раз.');
      }
      const fresh = await readProfile(await fetchUserInfo({})).catch(() => {
        throw new Error('Данные отправлены, но проверить сохранение не удалось. Повторите загрузку профиля.');
      });
      if (generation.current !== request) return;
      setCurrentUser(fresh);
      setUserData(fresh);
      setDraft(fresh);
      setNotice('Изменения сохранены');
    } catch (error) {
      if (generation.current === request) setSaveError(error.message || 'Не удалось сохранить данные');
    } finally {
      if (generation.current === request) {
        busy.current = false;
        setSaving(false);
      }
    }
  }

  return <AppShell role={role}>
    <RouteLeaveGuard when={ownProfile && dirty} />
    <div className="tm-profile">
      <div className="tm-profile-heading">
        <div><h1>{username && !ownProfile ? 'Профиль пользователя' : 'Профиль'}</h1>
          {userData && <p>{roleLabels[targetRole] || targetRole}{userData.enabled === false ? ' · Неактивен' : ''}</p>}</div>
        {!loading && !ownProfile && <Link className="tm-profile-button" to={getStartPage(currentUser?.roles)}>На главную</Link>}
      </div>
      {loading ? <div className="tm-profile-loading" role="status">Загрузка профиля…</div>
        : loadError ? <div className="tm-profile-card tm-profile-load-error" role="alert">
          <h2>Не получилось открыть профиль</h2><p>{loadError}</p>
          <button className="tm-profile-button tm-profile-button-primary" type="button" onClick={() => setAttempt(value => value + 1)}>Повторить</button>
          <Link className="tm-profile-text-link" to="/after-login">На главную</Link>
        </div> : userData && <div className={`tm-profile-grid${canViewTeams ? '' : ' tm-profile-grid-single'}`}>
          <div className="tm-profile-main">
            <section className="tm-profile-card">
              <h2>Личные данные</h2>
              {userData.organizationName && <p>Организация: <strong>{userData.organizationName}</strong></p>}
              {notice && <p className="tm-profile-success" role="status">{notice}</p>}
              <form ref={formRef} onSubmit={save} noValidate>
                {(saveError || Object.values(fieldErrors).some(Boolean)) && <div className="tm-profile-error" role="alert">
                  {saveError || 'Проверьте выделенные поля'}
                </div>}
                <div className="tm-profile-fields">
                  {[
                    { name: 'fullName', label: 'ФИО', type: 'text', required: true, autoComplete: 'name' },
                    { name: 'email', label: 'Почта', type: 'email', required: true, autoComplete: 'email', hint: 'Сюда приходят письма и ссылка для восстановления пароля' },
                    { name: 'username', label: 'Имя пользователя', type: 'text', hint: 'По этому имени вы входите в TrackMe. Изменить его в профиле нельзя.' },
                    { name: 'phoneNumber', label: 'Телефон', type: 'tel', required: true, autoComplete: 'tel' },
                  ].map(field => <div className="tm-profile-field" key={field.name}>
                    <label htmlFor={`${fieldPrefix}-${field.name}`}>{field.label}{field.required && ' *'}</label>
                    <input id={`${fieldPrefix}-${field.name}`} name={field.name} type={field.type}
                      autoComplete={field.autoComplete} required={field.required}
                      value={draft[field.name] || ''} onChange={change}
                      readOnly={!ownProfile || field.name === 'username'} disabled={saving}
                      aria-invalid={Boolean(fieldErrors[field.name])}
                      aria-describedby={fieldErrors[field.name] || field.hint ? `${fieldPrefix}-${field.name}-hint` : undefined} />
                    {(fieldErrors[field.name] || field.hint) && <p id={`${fieldPrefix}-${field.name}-hint`}
                      className={fieldErrors[field.name] ? 'tm-profile-field-error' : 'tm-profile-hint'}>{fieldErrors[field.name] || field.hint}</p>}
                  </div>)}
                </div>
                {ownProfile && <div className="tm-profile-form-actions">
                  <button className="tm-profile-button tm-profile-button-primary" type="submit" disabled={!dirty || saving}>{saving ? 'Сохраняем…' : 'Сохранить'}</button>
                  {dirty && <button className="tm-profile-button" type="button" disabled={saving}
                    onClick={() => { setDraft(userData); setFieldErrors({}); setSaveError(''); }}>Отменить изменения</button>}
                </div>}
              </form>
            </section>
          </div>
          {canViewTeams && <aside className="tm-profile-card tm-profile-teams">
            <h2>{ownProfile ? 'Мои команды' : 'Команды пользователя'}{teams && <span>{activeTeams.length}</span>}</h2>
            {teams !== null && !teamsError && <dl className="tm-profile-team-counts" aria-label="Статистика команд"><div><dt>Всего команд</dt><dd>{teams.length}</dd></div><div><dt>Активных команд</dt><dd>{activeTeamCount}</dd></div></dl>}
            {teamsError ? <div role="alert"><p>Не удалось загрузить команды</p>
              <button className="tm-profile-button" type="button" onClick={() => setTeamAttempt(value => value + 1)}>Повторить</button></div>
              : teams === null ? <p role="status">Загрузка команд…</p>
              : activeTeams.length ? <ul>{activeTeams.slice(0, 5).map(team => <li key={team.id}>
                  <Link to={`/teamcard/${team.id}`} state={teamNavigation}><strong>{team.name}</strong>
                    {statusLabels[team.status] && <span className={`tm-profile-team-status tm-profile-team-status-${team.status}`}>{statusLabels[team.status]}</span>}
                  </Link>
                  {team.meetingsCompletedCount != null && <p>Встречи: {team.meetingsCompletedCount}{team.streams?.[0]?.meetingsCount ? ` из ${team.streams[0].meetingsCount}` : ''}</p>}
                </li>)}</ul>
              : <p>Активных команд пока нет</p>}
            <Link className="tm-profile-text-link" to={teamPage} state={teamNavigation}>{ownProfile ? 'Все мои команды' : 'Все команды пользователя'} <span aria-hidden="true">→</span></Link>
          </aside>}
        </div>}
      {!loading && !loadError && ownProfile && <PasswordChange username={userData.username} />}
    </div>
    {pendingNavigation && <Dialog title="Сохранить изменения?" onClose={() => setPendingNavigation('')}>
      <p>В профиле есть несохранённые изменения. Если уйти сейчас, они пропадут.</p>
      <div className="tm-profile-form-actions"><button type="button" className="tm-profile-button tm-profile-button-primary" onClick={() => setPendingNavigation('')}>Остаться в профиле</button>
        <button type="button" className="tm-profile-button" onClick={() => { const target = pendingNavigation; setPendingNavigation(''); navigate(target); }}>Уйти без сохранения</button></div>
    </Dialog>}
  </AppShell>;
}

