import React, { useContext, useEffect, useRef, useState } from 'react';
import { Link, UNSAFE_DataRouterContext, useLocation, useNavigate, useParams } from 'react-router-dom';
import { teamEntryState, teamReturnTarget } from '../../utils/team-navigation';
import RouteLeaveGuard from '../app-shell/RouteLeaveGuard';
import { useSelector } from 'react-redux';
import { getPrimaryRole } from '../../utils/user-role';
import { getCsrfConfigForFetch } from '../../utils/csrf-utils';
import { getBackendUri } from '../../utils/runtime-env';
import { toLocalDateTimeInput, validateMeetingWeekLimit } from '../../utils/date-utils';
import AppShell from '../app-shell/AppShell';
import Dialog from '../app-shell/Dialog';
import './meeting-card.css';

const statuses = {
  OK: ['Всё хорошо', 'Движемся по плану'],
  WITH_ISSUES: ['Есть проблемы', 'Есть задержки или риски'],
  MANY_ISSUES: ['Серьёзные проблемы', 'Нужна помощь программы'],
};
const closedStatuses = ['COMPLETED', 'FINALLY_COMPLETED', 'COMPLETED_AS_NOT_HAPPENED'];
const emptyMeeting = { number: '1', startDate: new Date().toISOString(), recordLink: '', roomLink: '', tasksCurrentMeeting: '', tasksNextMeeting: '', teamStatus: '', status: 'SCHEDULED' };

function savedRole() {
  try { return getPrimaryRole(JSON.parse(localStorage.getItem('user'))?.roles); } catch { return ''; }
}
function isWebUrl(value) {
  try { return ['https:', 'http:'].includes(new URL(value).protocol); } catch { return false; }
}
async function readResponse(response) {
  if (!response.ok) {
    let message = '';
    try { message = await response.text(); } catch { /* An empty error response still has an HTTP status. */ }
    try { message = JSON.parse(message).message || message; } catch { /* Plain-text errors are also supported. */ }
    throw new Error(message || `Ошибка сервера: ${response.status}`);
  }
  return response.json();
}

export default function MeetingCard() {
  const base = getBackendUri()?.trim() || window.location.origin;
  const meetingHost = `${base}/meeting`;
  const backendHost = `${base}/backend`;
  const { meetingId } = useParams();
  const navigate = useNavigate();
  const dataRouter = useContext(UNSAFE_DataRouterContext);
  const location = useLocation();
  const { search } = location;
  const parentTeam = location.state?.teamPath || /^\/(?:teamcard|team-card|team-cards)\/[^/]+\/?(?:[?#]|$)/.test(location.state?.meetingFrom || '');
  const teamNavigation = parentTeam ? location.state?.teamReturnContext || {} : teamEntryState(location);
  const teamId = new URLSearchParams(search).get('teamId');
  const reduxUser = useSelector(state => state.user?.user);
  const role = reduxUser ? getPrimaryRole(reduxUser.roles) : savedRole();
  const closeTarget = teamReturnTarget({ from: location.state?.teamPath || location.state?.meetingFrom ||
    (teamId ? `/teamcard/${encodeURIComponent(teamId)}` : role === 'TRACKER' ? '/my-meetings' : '/all-team-cards') }, role);
  const closeState = location.state?.teamPath ? teamNavigation : location.state?.meetingReturnState;
  const isNew = meetingId === 'new';
  const [meeting, setMeeting] = useState(emptyMeeting);
  const [team, setTeam] = useState(null);
  const [meetings, setMeetings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [editing, setEditing] = useState(isNew);
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [success, setSuccess] = useState('');
  const [image, setImage] = useState(null);
  const [preview, setPreview] = useState(null);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const savedIdRef = useRef(null);
  const dirtyRef = useRef(false);
  const imageSelectionRef = useRef(0);
  const fileRef = useRef(null);
  const fieldsRef = useRef({});
  const [confirm, setConfirm] = useState(null);
  const [reason, setReason] = useState('');
  const [now, setNow] = useState(Date.now());
  const closed = closedStatuses.includes(meeting.status);
  const missed = meeting.status === 'COMPLETED_AS_NOT_HAPPENED';
  const correctingClosedReport = role === 'SUPER_ADMIN' && closed && !missed;
  const started = new Date(meeting.startDate).getTime() <= now;
  // Preserve the working service's start-time check: the DTO exposes no actual end time.
  const ended = started;
  const canWrite = role === 'SUPER_ADMIN' || (['TRACKER', 'ADMIN'].includes(role) && !closed && (role === 'ADMIN' || !team?.passive));
  const editMode = editing && canWrite && !loading && !loadError;
  const canDelete = ['ADMIN', 'SUPER_ADMIN'].includes(role) && !isNew && !loading && !loadError;

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadError('');
    savedIdRef.current = null;
    dirtyRef.current = false;
    imageSelectionRef.current += 1;
    setImage(null);
    setPreview(null);
    setError('');
    setSuccess('');
    if (!teamId) {
      setLoadError('Не указана команда встречи.');
      setLoading(false);
      return () => { active = false; };
    }
    async function loadMeetings() {
      const all = [];
      let page = 0;
      let total = 1;
      do {
        const params = new URLSearchParams({ teamCardId: teamId, page: String(page), size: '100' });
        const data = await readResponse(await fetch(`${meetingHost}/api/v1/meetings?${params}`, { credentials: 'include' }));
        all.push(...(data.content || []));
        total = data.page?.totalPages || 1;
        page += 1;
      } while (page < total);
      return all;
    }
    const imageRequest = isNew ? Promise.resolve(null) : fetch(`${meetingHost}/api/v1/image/${meetingId}`, { credentials: 'include' })
      .then(response => response.ok ? response.blob() : null).catch(() => null);
    const teamRequest = fetch(`${backendHost}/api/v1/team-card?id=${encodeURIComponent(teamId)}`, { credentials: 'include' })
      .then(readResponse).catch(() => null);
    Promise.all([loadMeetings(), imageRequest, teamRequest]).then(([all, blob, info]) => {
      if (!active) return;
      setMeetings(all);
      setTeam(info);
      if (isNew) {
        const next = Math.max(0, ...all.map(item => Number.parseInt(item.number, 10) || 0)) + 1;
        setMeeting({ ...emptyMeeting, number: String(next), startDate: new Date().toISOString() });
        setEditing(true);
      } else {
        const current = all.find(item => item.id === meetingId);
        if (!current) throw new Error('Встреча не найдена или недоступна.');
        setMeeting({ ...emptyMeeting, ...current });
        setEditing((role === 'SUPER_ADMIN' && ['COMPLETED', 'FINALLY_COMPLETED'].includes(current.status)) ||
          (role === 'TRACKER' && !closedStatuses.includes(current.status) && new Date(current.startDate).getTime() <= Date.now()));
      }
      if (blob) setPreview(URL.createObjectURL(blob));
    }).catch(failure => { if (active) setLoadError(failure.message || 'Не удалось загрузить встречу.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [meetingId, teamId, isNew, meetingHost, backendHost, attempt, role]);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    if (!success) return undefined;
    const timer = setTimeout(() => setSuccess(''), 5000);
    return () => clearTimeout(timer);
  }, [success]);
  useEffect(() => () => { if (preview?.startsWith('blob:')) URL.revokeObjectURL(preview); }, [preview]);
  useEffect(() => {
    function beforeUnload(event) {
      if (!dirtyRef.current) return;
      event.preventDefault();
      event.returnValue = '';
    }
    function leavingByLink(event) {
      if (!dirtyRef.current || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      const anchor = event.target.closest?.('a[href]');
      if (!anchor || anchor.target === '_blank' || anchor.hasAttribute('download')) return;
      if (!window.confirm('В отчёте есть несохранённые изменения. Уйти без сохранения?')) {
        event.preventDefault();
        event.stopPropagation();
      }
    }
    window.addEventListener('beforeunload', beforeUnload);
    if (!dataRouter) document.addEventListener('click', leavingByLink, true);
    return () => {
      window.removeEventListener('beforeunload', beforeUnload);
      document.removeEventListener('click', leavingByLink, true);
    };
  }, [dataRouter]);

  function change(name, value) {
    dirtyRef.current = true;
    setMeeting(previous => ({ ...previous, [name]: value }));
    setFieldErrors(previous => ({ ...previous, [name]: '' }));
    setError('');
    setSuccess('');
  }
  function chooseImage(file) {
    if (!editMode || savingRef.current || !file) return;
    if (!['image/png', 'image/jpeg'].includes(file.type)) {
      setError('Для скриншота выберите PNG или JPEG.');
      return;
    }
    setImage(file);
    dirtyRef.current = true;
    const selection = ++imageSelectionRef.current;
    const reader = new FileReader();
    reader.onloadend = () => { if (selection === imageSelectionRef.current) setPreview(reader.result); };
    reader.readAsDataURL(file);
    setError('');
  }
  useEffect(() => {
    function paste(event) {
      if (!editMode || savingRef.current) return;
      const item = Array.from(event.clipboardData?.items || []).find(candidate => candidate.kind === 'file' && candidate.type.startsWith('image/'));
      const file = item?.getAsFile();
      if (file) { event.preventDefault(); chooseImage(file); }
    }
    document.addEventListener('paste', paste);
    return () => document.removeEventListener('paste', paste);
    // The listener must follow the editing permission, not every textarea keystroke.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editMode]);

  function validate(completion) {
    const errors = {};
    if (meeting.recordLink && !isWebUrl(meeting.recordLink)) errors.recordLink = 'Введите ссылку, начинающуюся с https:// или http://.';
    if (completion === 'COMPLETED' || (!completion && role === 'SUPER_ADMIN' && ['COMPLETED', 'FINALLY_COMPLETED'].includes(meeting.status))) {
      if (!statuses[meeting.teamStatus]) errors.teamStatus = 'Выберите статус команды.';
      // Keep historical API semantics: current = next tasks; next = work done / current report.
      if (!meeting.tasksNextMeeting?.trim()) errors.tasksNextMeeting = 'Укажите, что сделано на встрече.';
      if (!meeting.tasksCurrentMeeting?.trim()) errors.tasksCurrentMeeting = 'Укажите задачи к следующей встрече.';
      if (!meeting.recordLink?.trim()) errors.recordLink = 'Добавьте ссылку на запись.';
    }
    if (isNew && !Number.isFinite(new Date(meeting.startDate).getTime())) errors.startDate = 'Укажите дату встречи.';
    setFieldErrors(errors);
    const first = Object.keys(errors)[0];
    if (first) {
      setError('Проверьте отмеченные поля.');
      fieldsRef.current[first]?.focus();
      return false;
    }
    return true;
  }

  async function saveReport(completion = null) {
    if (savingRef.current || !canWrite || loading || loadError) return;
    if (completion && role !== 'SUPER_ADMIN' && !ended) {
      setError('Закрыть встречу можно после запланированного времени начала.');
      return;
    }
    if (!validate(completion)) return;
    if (isNew) {
      const validation = validateMeetingWeekLimit(meetings, meeting.startDate, true);
      if (!validation.isValid) { setError(validation.errorMessage); return; }
    }
    savingRef.current = true;
    setSaving(true);
    setError('');
    setSuccess('');
    try {
      let id = isNew ? savedIdRef.current : meetingId;
      if (!id) {
        const created = await readResponse(await fetch(`${meetingHost}/api/v1/create-meeting?teamCardId=${encodeURIComponent(teamId)}`, {
          method: 'POST', credentials: 'include',
          headers: { 'Content-Type': 'application/json', ...getCsrfConfigForFetch() },
          body: JSON.stringify({ number: meeting.number, startDate: meeting.startDate }),
        }));
        id = created.id;
        if (!id) throw new Error('Сервер не вернул идентификатор созданной встречи.');
        savedIdRef.current = id;
      }
      if (image) {
        const form = new FormData();
        form.append('file', image);
        const uploaded = await fetch(`${meetingHost}/api/v1/image/${id}`, {
          method: 'POST', credentials: 'include', headers: getCsrfConfigForFetch(), body: form,
        });
        if (!uploaded.ok) throw new Error('Не удалось загрузить скриншот. Данные формы сохранены на экране; повторите сохранение.');
        setImage(null);
      }
      const payload = {
        number: meeting.number, startDate: meeting.startDate, recordLink: meeting.recordLink || '',
        teamStatus: completion === 'COMPLETED_AS_NOT_HAPPENED' ? null : meeting.teamStatus || null,
        tasksCurrentMeeting: meeting.tasksCurrentMeeting || '',
        tasksNextMeeting: completion === 'COMPLETED_AS_NOT_HAPPENED' && reason.trim()
          ? [meeting.tasksNextMeeting, `Причина: ${reason.trim()}`].filter(Boolean).join('\n\n') : meeting.tasksNextMeeting || '',
        status: completion || meeting.status,
      };
      const result = await readResponse(await fetch(`${meetingHost}/api/v1/update-meeting/${id}?teamCardId=${encodeURIComponent(teamId)}`, {
        method: 'PATCH', credentials: 'include',
        headers: { 'Content-Type': 'application/json', ...getCsrfConfigForFetch() }, body: JSON.stringify(payload),
      }));
      setMeeting(previous => ({ ...previous, ...payload, ...result }));
      setMeetings(previous => previous.map(item => item.id === id ? { ...item, ...payload, ...result } : item));
      setConfirm(null);
      dirtyRef.current = false;
      setEditing(!completion);
      setSuccess(completion ? 'Встреча закрыта' : closed ? 'Изменения сохранены' : 'Черновик сохранён');
      if (isNew) navigate(`/meeting/${id}?teamId=${encodeURIComponent(teamId)}`, { replace: true, state: location.state });
    } catch (failure) {
      setError(failure.message || 'Не удалось сохранить отчёт. Попробуйте ещё раз.');
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  async function deleteMeeting() {
    if (!canDelete || savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    try {
      const response = await fetch(`${meetingHost}/api/v1/delete-meeting/${meetingId}?teamCardId=${encodeURIComponent(teamId)}`, {
        method: 'DELETE', credentials: 'include', headers: getCsrfConfigForFetch(),
      });
      if (!response.ok) throw new Error('Не удалось удалить встречу. Попробуйте ещё раз.');
      dirtyRef.current = false;
      navigate(closeTarget, { state: closeState });
    } catch (failure) { setError(failure.message); setConfirm(null); }
    finally { savingRef.current = false; setSaving(false); }
  }

  async function reopenMeeting() {
    if (role !== 'SUPER_ADMIN' || !missed || savingRef.current || loading || loadError) return;
    savingRef.current = true;
    setSaving(true);
    setError('');
    try {
      // ponytail: the API can reopen but has no deadline override; retain the original date
      // and disclose the automatic-close risk until a report-deadline field is available.
      const result = await readResponse(await fetch(`${meetingHost}/api/v1/update-meeting/${meetingId}?teamCardId=${encodeURIComponent(teamId)}`, {
        method: 'PATCH', credentials: 'include',
        headers: { 'Content-Type': 'application/json', ...getCsrfConfigForFetch() },
        body: JSON.stringify({ status: 'SCHEDULED' }),
      }));
      if (result.status !== 'SCHEDULED') throw new Error('Сервер не подтвердил возврат встречи в работу. Обновите страницу перед повтором.');
      setMeeting(previous => ({ ...previous, ...result }));
      setMeetings(previous => previous.map(item => item.id === meetingId ? { ...item, ...result } : item));
      setConfirm(null);
      setEditing(false);
      dirtyRef.current = false;
      setSuccess('Встреча возвращена в работу');
    } catch (failure) {
      setError(failure.message || 'Не удалось вернуть встречу в работу. Попробуйте ещё раз.');
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  const previous = meetings.filter(item => item.id !== meetingId && new Date(item.startDate) < new Date(meeting.startDate) && item.status !== 'COMPLETED_AS_NOT_HAPPENED')
    .sort((a, b) => new Date(b.startDate) - new Date(a.startDate))[0];
  const previousTasks = previous?.tasksCurrentMeeting?.split('\n').map(task => task.trim()).filter(Boolean) || [];
  const roomLink = meeting.roomLink || team?.meetingRoomLink;
  const today = new Date(meeting.startDate).toDateString() === new Date(now).toDateString();
  const dateLabel = Number.isFinite(new Date(meeting.startDate).getTime()) ? new Date(meeting.startDate).toLocaleString('ru-RU', { weekday: 'short', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }) : 'Дата не указана';
  const badge = missed ? 'Не состоялась' : correctingClosedReport ? 'Состоялась' : closed ? 'Закрыта' : started ? 'Ждёт отчёта' : 'Запланирована';

  function textarea(name, label, hint) {
    return <div className="tm-meeting-field">
      <label htmlFor={name}>{label}</label>
      {editMode ? <textarea id={name} name={name} value={meeting[name] || ''} maxLength={2048} disabled={saving}
        ref={element => { fieldsRef.current[name] = element; }}
        aria-invalid={Boolean(fieldErrors[name])} aria-describedby={fieldErrors[name] ? `${name}-error` : undefined}
        onChange={event => change(name, event.target.value)} placeholder={name === 'tasksNextMeeting' ? 'Например: провели 7 интервью из 10…' : 'Введите задачи'} />
        : <div className="tm-meeting-read-value">{meeting[name] || 'Не заполнено'}</div>}
      {hint && <small>{hint}</small>}
      {fieldErrors[name] && <p className="tm-meeting-field-error" id={`${name}-error`}>{fieldErrors[name]}</p>}
    </div>;
  }

  return <AppShell role={role}>
    <RouteLeaveGuard when={() => dirtyRef.current} />
    <div className="tm-meeting-report">
      <nav className="tm-meeting-breadcrumbs" aria-label="Навигационная цепочка"><Link to={role === 'TRACKER' ? '/my-meetings' : '/streams'}>{role === 'TRACKER' ? 'Мои встречи' : 'Потоки'}</Link>
        {teamId && <> / <Link to={`/teamcard/${encodeURIComponent(teamId)}`} state={teamNavigation}>{team?.name || 'Команда'}</Link></>} / Встреча {meeting.number}</nav>
      <div className="tm-page-heading"><div><h1>{isNew ? 'Новая встреча' : loading || loadError ? 'Встреча' : `Встреча ${meeting.number}`}{!loading && !loadError && team?.name && ` · ${team.name}`} {!loading && !loadError && <span className={`tm-meeting-badge tm-meeting-badge-${missed ? 'missed' : correctingClosedReport ? 'completed' : closed ? 'closed' : 'pending'}`}>{badge}</span>}</h1>
        <p>{loading ? 'Загружаем данные' : loadError ? '' : dateLabel}{!loading && !loadError && team?.streams?.[0]?.meetingsCount ? ` · встреча ${meeting.number} из ${team.streams[0].meetingsCount}` : ''}</p></div>
        <div className="tm-meeting-heading-actions">{!closed && isWebUrl(roomLink) && today && <a className="tm-button tm-button-secondary" href={roomLink} target="_blank" rel="noreferrer">Подключиться</a>}
          <button type="button" className="tm-meeting-close" aria-label="Закрыть" onClick={() => { if (dataRouter || !dirtyRef.current || window.confirm('В отчёте есть несохранённые изменения. Уйти без сохранения?')) navigate(closeTarget, { state: closeState }); }}>×</button></div>
      </div>
      {success && <p className="tm-meeting-success" role="status">{success}</p>}
      {error && !confirm && <div className="tm-meeting-error" role="alert"><span>{error}</span><button type="button" aria-label="Закрыть сообщение" onClick={() => setError('')}>×</button></div>}
      {loading ? <div className="tm-meeting-loading" role="status">Загружаем встречу…</div>
        : loadError ? <div className="tm-meeting-error" role="alert"><p>{loadError}</p><button type="button" className="tm-button tm-button-secondary" onClick={() => setAttempt(value => value + 1)}>Повторить</button></div>
        : <>
          {role === 'ADMIN' && closed && <p className="tm-meeting-info">Закрытый отчёт доступен только для просмотра.</p>}
          {closed && <p className={`tm-meeting-info ${role === 'SUPER_ADMIN' ? 'tm-meeting-info-superadmin' : ''}`}>{role === 'SUPER_ADMIN' && <img src="/icons/meeting-info.svg" alt="" />}{role === 'SUPER_ADMIN'
            ? missed ? 'Встреча отмечена как несостоявшаяся. Вы можете вернуть её в работу.' : 'Вы редактируете закрытую встречу как суперадминистратор. Сохранение обновит отчёт; статус встречи не изменится.'
            : 'Встреча закрыта. Отчёт доступен только для чтения.'}</p>}
          {!closed && !started && !isNew && <p className="tm-meeting-info">Встреча ещё не началась. Можно подготовить черновик отчёта.</p>}
          {!closed && started && <p className="tm-meeting-info">Срок заполнения отчёта — {new Date(new Date(meeting.startDate).getTime() + 3 * 86400000).toLocaleString('ru-RU', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}.</p>}
          <div className="tm-meeting-layout"><section className="tm-meeting-form" aria-label="Отчёт о встрече">
            {role === 'SUPER_ADMIN' && missed ? <div className="tm-meeting-missed">
              <span className="tm-meeting-missed-icon"><img src="/icons/meeting-report-empty.svg" alt="" /></span>
              <h2>Отчёта нет</h2>
              <p>Если встреча на самом деле была, верните её в работу: трекер сможет заполнить отчёт.</p>
              {meeting.tasksNextMeeting && <p className="tm-meeting-missed-reason">{meeting.tasksNextMeeting}</p>}
              <button type="button" className="tm-button tm-button-primary" disabled={saving} onClick={() => { setError(''); setConfirm('reopen'); }}>Отменить «Не состоялась»</button>
            </div> : <>
            {isNew && <div className="tm-meeting-field"><label htmlFor="meeting-start">Дата и время встречи</label><input id="meeting-start" type="datetime-local"
              value={toLocalDateTimeInput(meeting.startDate)} disabled={!editMode || saving} onChange={event => { if (event.target.value) change('startDate', new Date(event.target.value).toISOString()); }} /></div>}
            {(started || isNew || role === 'SUPER_ADMIN' || editMode) && <>
              <fieldset className="tm-meeting-statuses"><legend>Как дела у команды?</legend>
                {Object.entries(statuses).map(([value, [label, hint]]) => <label key={value} className={meeting.teamStatus === value ? 'is-selected' : ''}>
                  <input type="radio" name="teamStatus" value={value} checked={meeting.teamStatus === value} disabled={!editMode || saving}
                    ref={element => { if (value === 'OK') fieldsRef.current.teamStatus = element; }} onChange={() => change('teamStatus', value)} />
                  <span><strong>{label}</strong><small>{hint}</small></span></label>)}
              </fieldset>
              {fieldErrors.teamStatus && <p className="tm-meeting-field-error">{fieldErrors.teamStatus}</p>}
            </>}
            {previousTasks.length > 0 && <section className="tm-meeting-previous"><h2>Задачи прошлой встречи (встреча {previous.number})</h2>
              <ul>{previousTasks.map((task, index) => <li key={index}>{task}</li>)}</ul><small>Расскажите о выполнении задач в отчёте ниже.</small></section>}
            {(started || isNew || role === 'SUPER_ADMIN' || editMode) && <>
              {textarea('tasksNextMeeting', 'Что сделано и общая информация по команде')}
              {textarea('tasksCurrentMeeting', 'Задачи к следующей встрече', 'По одной задаче в строке.')}
              <div className="tm-meeting-field"><label htmlFor="meeting-image">Скриншот встречи</label>
                {editMode ? <label className="tm-meeting-upload" tabIndex={0} role="button" aria-label="Загрузить скриншот"
                  onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); if (!saving) fileRef.current?.click(); } }}
                  onDragOver={event => event.preventDefault()} onDrop={event => { event.preventDefault(); chooseImage(event.dataTransfer.files[0]); }}>
                  {preview ? <img src={preview} alt="Скриншот встречи" /> : <><span>Перетащите изображение, выберите файл или вставьте из буфера (Ctrl+V)</span><small>PNG или JPEG · необязательно</small></>}
                  <input id="meeting-image" ref={fileRef} type="file" accept="image/png,image/jpeg" disabled={saving} onChange={event => chooseImage(event.target.files[0])} />
                </label> : preview ? <img className="tm-meeting-preview" src={preview} alt="Скриншот встречи" /> : <p className="tm-meeting-read-value">Скриншот не загружен</p>}
              </div>
              <div className="tm-meeting-field"><label htmlFor="recordLink">Ссылка на запись встречи</label>
                {editMode ? <input id="recordLink" name="recordLink" type="url" value={meeting.recordLink || ''} placeholder="https://" disabled={saving}
                  ref={element => { fieldsRef.current.recordLink = element; }} aria-invalid={Boolean(fieldErrors.recordLink)} onChange={event => change('recordLink', event.target.value)} />
                  : isWebUrl(meeting.recordLink) ? <a href={meeting.recordLink} target="_blank" rel="noreferrer">{meeting.recordLink}</a> : <p className="tm-meeting-read-value">{meeting.recordLink || 'Ссылка не указана'}</p>}
                {fieldErrors.recordLink && <p className="tm-meeting-field-error">{fieldErrors.recordLink}</p>}
              </div>
            </>}
            <div className="tm-meeting-actions-bar">
              {editMode ? <>
                {!isNew && !closed && <button type="button" className="tm-button tm-button-primary" disabled={saving || (!ended && role !== 'SUPER_ADMIN')} onClick={() => saveReport('COMPLETED')}>Сохранить и закрыть встречу</button>}
                <button type="button" className={`tm-button ${correctingClosedReport ? 'tm-button-primary' : 'tm-button-secondary'}`} disabled={saving} onClick={() => saveReport()}>{saving ? 'Сохраняем…' : closed ? 'Сохранить изменения' : 'Сохранить черновик'}</button>
                {!isNew && !closed && <button type="button" className="tm-meeting-text-button" disabled={saving || (!ended && role !== 'SUPER_ADMIN')} onClick={() => { setReason(''); setConfirm('missed'); }}>Встреча не состоялась</button>}
                {correctingClosedReport && <button type="button" className="tm-button tm-button-secondary" disabled={saving} onClick={() => setAttempt(value => value + 1)}>Отмена</button>}
              </> : canWrite && <button type="button" className="tm-button tm-button-secondary" onClick={() => setEditing(true)}>Редактировать отчёт</button>}
              {!started && !closed && role === 'TRACKER' && !isNew && <Link className="tm-button tm-button-secondary" to={`/teamcard/${encodeURIComponent(teamId)}`} state={teamNavigation}>Перенести встречу</Link>}
              {canDelete && <button type="button" className="tm-meeting-text-button tm-meeting-danger" onClick={() => setConfirm('delete')}>Удалить встречу</button>}
            </div>
            {editMode && <small>Все поля, кроме скриншота, обязательны для закрытия встречи.</small>}
            </>}
          </section>
          <aside className="tm-meeting-team"><h2>{team?.name || 'Команда'}</h2>
            {team?.streams?.[0]?.name && <p>Поток «{team.streams[0].name}»</p>}
            <h3>Статусы по встречам</h3><div className="tm-meeting-history">{meetings.map(item => <Link key={item.id} aria-current={item.id === meetingId ? 'page' : undefined}
              to={`/meeting/${item.id}?teamId=${encodeURIComponent(teamId)}`} state={location.state}>В{item.number} · {item.status === 'COMPLETED_AS_NOT_HAPPENED' ? 'Не состоялась' : statuses[item.teamStatus]?.[0] || (closedStatuses.includes(item.status) ? 'Закрыта' : 'Запланирована')}</Link>)}</div>
            {team?.averageGrade != null && <p>Оценка команды: {Number(team.averageGrade).toLocaleString('ru-RU', { maximumFractionDigits: 2 })}</p>}
            {!team && <Link to={`/teamcard/${encodeURIComponent(teamId)}`} state={teamNavigation}>Открыть карточку команды</Link>}
          </aside></div>
        </>}
      {confirm && <Dialog title={confirm === 'delete' ? 'Удалить встречу?' : confirm === 'reopen' ? 'Вернуть встречу в работу?' : 'Встреча не состоялась'} onClose={() => { if (!savingRef.current) setConfirm(null); }}>
        {confirm === 'delete' ? <p>Встреча и её отчёт будут удалены. Это действие нельзя отменить.</p>
          : confirm === 'reopen' ? <><p>Отметка «Не состоялась» будет отменена, трекер сможет заполнить отчёт.</p><p>Срок заполнения отчёта не продлевается. Если он уже истёк, встреча может снова закрыться автоматически.</p></>
          : <><p>Если укажете причину, она сохранится в отчёте.</p><label className="tm-meeting-field">Причина<textarea value={reason} maxLength={500} onChange={event => setReason(event.target.value)} disabled={saving} /></label></>}
        {error && <p className="tm-meeting-field-error" role="alert">{error}</p>}
        <div className="tm-meeting-actions-bar"><button type="button" className="tm-button tm-button-secondary" disabled={saving} onClick={() => setConfirm(null)}>Отмена</button>
          <button type="button" className="tm-button tm-button-primary" disabled={saving} onClick={() => confirm === 'delete' ? deleteMeeting() : confirm === 'reopen' ? reopenMeeting() : saveReport('COMPLETED_AS_NOT_HAPPENED')}>{saving ? 'Сохраняем…' : confirm === 'delete' ? 'Удалить' : confirm === 'reopen' ? 'Вернуть в работу' : 'Подтвердить'}</button></div>
      </Dialog>}
    </div>
  </AppShell>;
}
