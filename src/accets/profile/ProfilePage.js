import { useContext, useEffect, useId, useRef, useState } from 'react';
import { Link, UNSAFE_DataRouterContext, useNavigate, useParams } from 'react-router-dom';
import { useTeamEntryState } from '../../utils/team-navigation';
import RouteLeaveGuard from '../app-shell/RouteLeaveGuard';
import Dialog from '../app-shell/Dialog';
import AppShell from '../app-shell/AppShell';
import { fetchTeams, fetchUserInfo, updateUserInfo } from '../../services/requests';
import { getPrimaryRole, getStartPage } from '../../utils/user-role';
import { isValidUsername } from '../../utils/validation';
import { readAllPages } from '../../services/read-all-pages';
import noUserPhoto from '../../files/no-user-photo.png';
import './ProfilePage.css';
import PasswordChange from './PasswordChange';
import { useWorkspaceRole } from '../organizations/OrganizationWorkspaceContext';
const roleLabels = {
  TRACKER: 'Трекер',
  ADMIN: 'Администратор',
  SUPER_ADMIN: 'Суперадминистратор',
  OVERLORD: 'Оверлорд'
};
const statusLabels = {
  OK: 'Всё хорошо',
  WITH_ISSUES: 'Есть проблемы',
  MANY_ISSUES: 'Серьёзные проблемы'
};
const editableFields = ['fullName', 'email', 'phoneNumber'];
function MeetingReminders({ checked, onChange, disabled }) {
  const hintId = useId();
  const hint = checked
    ? 'Хотите получать напоминания о запланированной встрече на email за 3 дня и за 1 день до её начала?'
    : 'Включите, чтобы получать напоминания о запланированной встрече на email за 3 дня и за 1 день до её начала.';
  return (
    <div className="tm-profile-reminders">
      <label>
        <input type="checkbox" name="meetingRemindersEnabled" checked={checked}
          onChange={onChange} disabled={disabled} aria-describedby={hintId} />
        <span>Получать напоминания о встречах на email</span>
      </label>
      <span id={hintId} role="tooltip">{hint}</span>
    </div>
  );
}

const cleanFields = data => {
  return {
    fullName: (data.fullName || '').trim(),
    email: (data.email || '').trim(),
    phoneNumber: (data.phoneNumber || '').replace(/[\s()-]/g, '')
  };
};
async function readProfile(response) {
  if (response.status === 403) throw new Error('Нет доступа к просмотру этого профиля');
  if (response.status === 404) throw new Error('Пользователь не найден');
  if (response.status === 401) throw new Error('Сессия истекла. Войдите в аккаунт ещё раз.');
  if (!response.ok) throw new Error('Не удалось загрузить профиль');
  const data = await response.json();
  if (!data || typeof data.username !== 'string') throw new Error('Не удалось загрузить профиль');
  return data;
}
async function readOwnProfile() {
  return readProfile(await fetchUserInfo({}));
}
export default function ProfilePage() {
  const teamNavigation = useTeamEntryState();
  const {
    username
  } = useParams();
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
  const role = useWorkspaceRole(getPrimaryRole(currentUser?.roles));
  const ownProfile = Boolean(currentUser && userData && currentUser.username === userData.username);
  const targetRole = getPrimaryRole(userData?.roles);
  const original = cleanFields(userData || {});
  const changes = cleanFields(draft);
  const profileChanged = editableFields.some(name => {
    return original[name] !== changes[name];
  });
  const canEditReminders = ownProfile && ['TRACKER', 'ADMIN'].includes(targetRole);
  const remindersEnabled = draft.meetingRemindersEnabled ?? true;
  const remindersChanged = canEditReminders && remindersEnabled !== (userData.meetingRemindersEnabled ?? true);
  const dirty = profileChanged || remindersChanged;
  const targetUsername = userData?.username;
  const teamPage = role === 'TRACKER' ? '/team-cards' : `/all-team-cards?username=${encodeURIComponent(targetUsername || '')}`;
  const activeTeams = (teams || []).filter(team => {
    return team.enabled !== false && !team.passive;
  });
  // Keep the legacy profile counter: active cards are identified by enabled.
  const activeTeamCount = (teams || []).filter(team => {
    return team.enabled === true;
  }).length;
  const canViewTeams = Boolean(targetRole && role !== 'OVERLORD' && (ownProfile || ['ADMIN', 'SUPER_ADMIN'].includes(role)));
  useEffect(() => {
    if (!ownProfile || !dirty) return;
    const beforeUnload = event => {
      event.preventDefault();
      event.returnValue = '';
    };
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
    return () => {
      window.removeEventListener('beforeunload', beforeUnload);
      document.removeEventListener('click', beforeNavigate, true);
    };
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
        const user = await readOwnProfile();
        if (generation.current !== request) return;
        setCurrentUser(user);
        const target = !username || username === user.username ? user : await readProfile(await fetchUserInfo({
          username: encodeURIComponent(username)
        }));
        if (generation.current !== request) return;
        setUserData(target);
        setDraft(target);
      } catch (error) {
        if (generation.current === request) setLoadError(error.message || 'Не удалось загрузить профиль');
      } finally {
        if (generation.current === request) setLoading(false);
      }
    }
    void load();
    return () => {
      generation.current += 1;
    };
  }, [username, attempt]);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => {
      return setNotice('');
    }, 5000);
    return () => {
      return clearTimeout(timer);
    };
  }, [notice]);
  useEffect(() => {
    let active = true;
    setTeams(null);
    setTeamsError(false);
    if (!targetUsername || !targetRole) return;
    if (role === 'OVERLORD' || (!ownProfile && !['ADMIN', 'SUPER_ADMIN'].includes(role))) return;
    async function loadTeams() {
      try {
        const result = await readAllPages(page => {
          if (!active) throw new DOMException('Загрузка отменена', 'AbortError');
          return fetchTeams({
            page,
            size: 100,
            filters: [{
              fieldName: 'username',
              type: 'EQ',
              value: targetUsername
            }],
            admin: ['ADMIN', 'SUPER_ADMIN'].includes(role)
          });
        });
        if (active) setTeams([...new Map(result.map(team => {
          return [team.id, team];
        })).values()]);
      } catch {
        if (active) setTeamsError(true);
      }
    }
    void loadTeams();
    return () => {
      active = false;
    };
  }, [targetUsername, targetRole, ownProfile, role, teamAttempt]);
  function change(event) {
    const { name, type, value, checked } = event.target;
    const nextValue = type === 'checkbox' ? checked : value;
    setDraft(previous => {
      return {
        ...previous,
        [name]: nextValue
      };
    });
    setFieldErrors(previous => {
      return {
        ...previous,
        [name]: ''
      };
    });
    setSaveError('');
    setNotice('');
  }
  function validateProfile() {
    const errors = {};
    if (!changes.fullName) errors.fullName = 'Укажите ФИО';
    const emailParts = changes.email.split('@');
    const domain = emailParts[1] || '';
    if (emailParts.length !== 2 || !emailParts[0] || /\s/.test(changes.email) || domain.lastIndexOf('.') <= 0 || domain.endsWith('.')) errors.email = 'Введите корректную почту';
    if (!/^\+?\d{10,15}$/.test(changes.phoneNumber)) errors.phoneNumber = 'Введите телефон: от 10 до 15 цифр';
    return errors;
  }
  async function save(event) {
    event.preventDefault();
    if (!ownProfile || !dirty || busy.current) return;
    const errors = validateProfile();
    const firstError = Object.keys(errors)[0];
    // Only the updated SSO accepts a reminder-only request for an incomplete profile.
    const remindersOnly = Boolean(firstError) && !profileChanged && typeof userData.meetingRemindersEnabled === 'boolean';
    setFieldErrors(remindersOnly ? {} : errors);
    setSaveError('');
    if (firstError && !remindersOnly) {
      formRef.current?.elements.namedItem(firstError)?.focus();
      return;
    }
    const request = generation.current;
    busy.current = true;
    setSaving(true);
    setNotice('');
    try {
      const sentProfile = remindersOnly ? {} : { ...changes, avatarUrl: userData.avatarUrl || noUserPhoto };
      const newUserData = remindersChanged ? { ...sentProfile, meetingRemindersEnabled: remindersEnabled } : sentProfile;
      const response = await updateUserInfo({ newUserData });
      if (!response.ok) {
        const body = await response.json().catch(() => {
          return {};
        });
        throw new Error(body.message || 'Не удалось сохранить данные. Попробуйте ещё раз.');
      }
      const fresh = await readOwnProfile().catch(() => {
        // The profile was accepted, but only a successful read can confirm the reminder setting.
        if (generation.current === request && !remindersOnly) {
          setUserData(previous => ({ ...previous, ...sentProfile }));
          setDraft(previous => ({ ...previous, ...sentProfile }));
        }
        throw new Error('Данные отправлены, но проверить сохранение не удалось. Повторите загрузку профиля.');
      });
      if (generation.current !== request) return;
      setCurrentUser(fresh);
      setUserData(fresh);
      setDraft(fresh);
      if (remindersChanged && fresh.meetingRemindersEnabled !== remindersEnabled) {
        throw new Error('Не удалось подтвердить сохранение настройки напоминаний. Попробуйте ещё раз.');
      }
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
  function _renderContent() {
    return username && !ownProfile ? 'Профиль пользователя' : 'Профиль';
  }
  function _renderContent2() {
    return roleLabels[targetRole] || targetRole;
  }
  function _renderContent3() {
    return userData.enabled === false ? ' · Неактивен' : '';
  }
  function _renderContent4() {
    return userData && <p>{_renderContent2()}{_renderContent3()}</p>;
  }
  function _renderContent5() {
    return !loading && !ownProfile && <Link className="tm-profile-button" to={getStartPage(currentUser?.roles)}>На главную</Link>;
  }
  function _renderContent6() {
    return userData.organizationName && <p>Организация: <strong>{userData.organizationName}</strong></p>;
  }
  function _renderContent7() {
    return notice && <output className="tm-profile-success">{notice}</output>;
  }
  function _renderContent8() {
    return saveError || 'Проверьте выделенные поля';
  }
  function _renderContent9() {
    return (saveError || Object.values(fieldErrors).some(Boolean)) && <div className="tm-profile-error" role="alert">
                  {_renderContent8()}
                </div>;
  }
  function _renderContent11() {
    return saving ? 'Сохраняем…' : 'Сохранить';
  }
  function _renderContent12() {
    return dirty && <button className="tm-profile-button" type="button" disabled={saving} onClick={() => {
      setDraft(userData);
      setFieldErrors({});
      setSaveError('');
    }}>Отменить изменения</button>;
  }
  function _renderContent13() {
    return ownProfile && <div className="tm-profile-form-actions">
                  <button className="tm-profile-button tm-profile-button-primary" type="submit" disabled={!dirty || saving}>{_renderContent11()}</button>
                  {_renderContent12()}
                </div>;
  }
  function _renderContent14() {
    return ownProfile ? 'Мои команды' : 'Команды пользователя';
  }
  function _renderContent15() {
    return teams && <span>{activeTeams.length}</span>;
  }
  function _renderContent16() {
    return teams !== null && !teamsError && <dl className="tm-profile-team-counts" aria-label="Статистика команд"><div><dt>Всего команд</dt><dd>{teams.length}</dd></div><div><dt>Активных команд</dt><dd>{activeTeamCount}</dd></div></dl>;
  }
  function _getVariant() {
      return activeTeams.length ? <ul>{activeTeams.slice(0, 5).map(team => {
          function _renderContent17() {
            return statusLabels[team.status] && <span className={`tm-profile-team-status tm-profile-team-status-${team.status}`}>{statusLabels[team.status]}</span>;
          }
          function _renderContent18() {
            return team.streams?.[0]?.meetingsCount ? ` из ${team.streams[0].meetingsCount}` : '';
          }
          function _renderContent19() {
            return team.meetingsCompletedCount != null && <p>Встречи: {team.meetingsCompletedCount}{_renderContent18()}</p>;
          }
          return <li key={team.id}>
                  <Link to={`/teamcard/${team.id}`} state={teamNavigation}><strong>{team.name}</strong>
                    {_renderContent17()}
                  </Link>
                  {_renderContent19()}
                </li>;
        })}</ul> : <p>Активных команд пока нет</p>;
    }
  function _getVariant2() {
      return teams === null ? <output>Загрузка команд…</output> : _getVariant();
    }
  function _renderContent20() {
    return teamsError ? <div role="alert"><p>Не удалось загрузить команды</p>
              <button className="tm-profile-button" type="button" onClick={() => {
        return setTeamAttempt(value => {
          return value + 1;
        });
      }}>Повторить</button></div> : _getVariant2();
  }
  function _renderContent21() {
    return ownProfile ? 'Все мои команды' : 'Все команды пользователя';
  }
  function _renderContent22() {
    return canViewTeams && <aside className="tm-profile-card tm-profile-teams">
            <h2>{_renderContent14()}{_renderContent15()}</h2>
            {_renderContent16()}
            {_renderContent20()}
            <Link className="tm-profile-text-link" to={teamPage} state={teamNavigation}>{_renderContent21()} <span aria-hidden="true">→</span></Link>
          </aside>;
  }
  function _getVariant3() {
      return canViewTeams ? '' : ' tm-profile-grid-single';
    }
  function _getVariant4() {
      return loadError ? <div className="tm-profile-card tm-profile-load-error" role="alert">
          <h2>Не получилось открыть профиль</h2><p>{loadError}</p>
          <button className="tm-profile-button tm-profile-button-primary" type="button" onClick={() => {
          return setAttempt(value => {
            return value + 1;
          });
        }}>Повторить</button>
          <Link className="tm-profile-text-link" to="/after-login">На главную</Link>
        </div> : userData && <div className={`tm-profile-grid${_getVariant3()}`}>
          <div className="tm-profile-main">
            <section className="tm-profile-card">
              <h2>Личные данные</h2>
              {_renderContent6()}
              {_renderContent7()}
              <form ref={formRef} onSubmit={save} noValidate>
                {_renderContent9()}
                <div className="tm-profile-fields">
                  {[{
                  name: 'fullName',
                  label: 'ФИО',
                  type: 'text',
                  required: true,
                  autoComplete: 'name'
                }, {
                  name: 'email',
                  label: 'Почта',
                  type: 'email',
                  required: true,
                  autoComplete: 'email',
                  hint: 'Сюда приходят письма и ссылка для восстановления пароля'
                }, {
                  name: 'username',
                  label: 'Имя пользователя',
                  type: 'text',
                  hint: 'По этому имени вы входите в TrackMe. Изменить его в профиле нельзя.'
                }, {
                  name: 'phoneNumber',
                  label: 'Телефон',
                  type: 'tel',
                  required: true,
                  autoComplete: 'tel'
                }].map(field => {
                  function _renderContent0() {
                    return field.required && ' *';
                  }
                  function _renderContent1() {
                    return fieldErrors[field.name] || field.hint;
                  }
                  function _renderContent10() {
                    return (fieldErrors[field.name] || field.hint) && <p id={`${fieldPrefix}-${field.name}-hint`} className={fieldErrors[field.name] ? 'tm-profile-field-error' : 'tm-profile-hint'}>{_renderContent1()}</p>;
                  }
                  return <div className="tm-profile-field" key={field.name}>
                    <label htmlFor={`${fieldPrefix}-${field.name}`}>{field.label}{_renderContent0()}</label>
                    <input id={`${fieldPrefix}-${field.name}`} name={field.name} type={field.type} autoComplete={field.autoComplete} required={field.required} value={draft[field.name] || ''} onChange={change} readOnly={!ownProfile || field.name === 'username'} disabled={saving} aria-invalid={Boolean(fieldErrors[field.name])} aria-describedby={fieldErrors[field.name] || field.hint ? `${fieldPrefix}-${field.name}-hint` : undefined} />
                    {_renderContent10()}
                  </div>;
                })}
                </div>
                {canEditReminders && <MeetingReminders checked={remindersEnabled} onChange={change} disabled={saving} />}
                {_renderContent13()}
              </form>
            </section>
          </div>
          {_renderContent22()}
        </div>;
    }
  function _renderContent23() {
    return loading ? <output className="tm-profile-loading">Загрузка профиля…</output> : _getVariant4();
  }
  function _renderContent24() {
    return !loading && !loadError && ownProfile && <PasswordChange username={userData.username} />;
  }
  function _renderContent25() {
    return pendingNavigation && <Dialog title="Сохранить изменения?" onClose={() => {
      return setPendingNavigation('');
    }}>
      <p>В профиле есть несохранённые изменения. Если уйти сейчас, они пропадут.</p>
      <div className="tm-profile-form-actions"><button type="button" className="tm-profile-button tm-profile-button-primary" onClick={() => {
          return setPendingNavigation('');
        }}>Остаться в профиле</button>
        <button type="button" className="tm-profile-button" onClick={() => {
          const target = pendingNavigation;
          setPendingNavigation('');
          navigate(target);
        }}>Уйти без сохранения</button></div>
    </Dialog>;
  }
  return <AppShell role={role}>
    <RouteLeaveGuard when={ownProfile && dirty} />
    <div className="tm-profile">
      <div className="tm-profile-heading">
        <div><h1>{_renderContent()}</h1>
          {_renderContent4()}</div>
        {_renderContent5()}
      </div>
      {_renderContent23()}
      {_renderContent24()}
    </div>
    {_renderContent25()}
  </AppShell>;
}

