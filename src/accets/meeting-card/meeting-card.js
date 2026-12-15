import React, { useContext, useEffect, useRef, useState } from 'react';
import { Link, UNSAFE_DataRouterContext, useLocation, useNavigate, useParams } from 'react-router-dom';
import { teamEntryState, teamReturnTarget } from '../../utils/team-navigation';
import RouteLeaveGuard from '../app-shell/RouteLeaveGuard';
import { useSelector } from 'react-redux';
import { getPrimaryRole } from '../../utils/user-role';
import { useWorkspaceRole } from '../organizations/OrganizationWorkspaceContext';
import { workspaceFetch as fetch } from '../../services/organization-workspace-fetch';
import { getCsrfConfigForFetch } from '../../utils/csrf-utils';
import { backendURLBackend, backendURLMeeting } from '../../services/constants';
import { toLocalDateTimeInput, validateMeetingWeekLimit } from '../../utils/date-utils';
import AppShell from '../app-shell/AppShell';
import { StatusLabel } from '../app-shell/TrackerIcon';
import Dialog from '../app-shell/Dialog';
import './meeting-card.css';
import { readAllPages } from '../../services/read-all-pages';
const statuses = {
  OK: ['Всё хорошо', 'Движемся по плану'],
  WITH_ISSUES: ['Есть проблемы', 'Есть задержки или риски'],
  MANY_ISSUES: ['Серьёзные проблемы', 'Нужна помощь программы']
};
const closedStatuses = new Set(['COMPLETED', 'FINALLY_COMPLETED', 'COMPLETED_AS_NOT_HAPPENED']);
const emptyMeeting = {
  number: '1',
  startDate: new Date().toISOString(),
  recordLink: '',
  roomLink: '',
  tasksCurrentMeeting: '',
  tasksNextMeeting: '',
  teamStatus: '',
  status: 'SCHEDULED'
};
function savedRole() {
  try {
    return getPrimaryRole(JSON.parse(localStorage.getItem('user'))?.roles);
  } catch {
    return '';
  }
}
function isWebUrl(value) {
  try {
    return ['https:', 'http:'].includes(new URL(value).protocol);
  } catch {
    return false;
  }
}
async function readResponse(response) {
  if (!response.ok) {
    let message = '';
    try {
      message = await response.text();
    } catch {/* An empty error response still has an HTTP status. */}
    try {
      message = JSON.parse(message).message || message;
    } catch {/* Plain-text errors are also supported. */}
    throw new Error(message || `Ошибка сервера: ${response.status}`);
  }
  return response.json();
}
function reportPayload(meeting, completion, reason) {
  const payload = {
    number: meeting.number, startDate: meeting.startDate, recordLink: meeting.recordLink || '',
    teamStatus: meeting.teamStatus || null, tasksCurrentMeeting: meeting.tasksCurrentMeeting || '',
    tasksNextMeeting: meeting.tasksNextMeeting || '', status: completion || meeting.status,
  };
  if (completion === 'COMPLETED_AS_NOT_HAPPENED') {
    payload.teamStatus = null;
    if (reason.trim()) payload.tasksNextMeeting = [meeting.tasksNextMeeting, `Причина: ${reason.trim()}`].filter(Boolean).join('\n\n');
  }
  return payload;
}
export default function MeetingCard() {
  const meetingHost = backendURLMeeting;
  const backendHost = backendURLBackend;
  const {
    meetingId
  } = useParams();
  const navigate = useNavigate();
  const dataRouter = useContext(UNSAFE_DataRouterContext);
  const location = useLocation();
  const {
    search
  } = location;
  const parentTeam = location.state?.teamPath || /^\/(?:teamcard|team-card|team-cards)\/[^/]+\/?(?:[?#]|$)/.test(location.state?.meetingFrom || '');
  const teamNavigation = parentTeam ? location.state?.teamReturnContext || {} : teamEntryState(location);
  const teamId = new URLSearchParams(search).get('teamId');
  const reduxUser = useSelector(state => {
    return state.user?.user;
  });
  const role = useWorkspaceRole(reduxUser ? getPrimaryRole(reduxUser.roles) : savedRole());
  function _getVariant() {
    return role === 'TRACKER' ? '/my-meetings' : '/all-team-cards';
  }
  const closeTarget = teamReturnTarget({
    from: location.state?.teamPath || location.state?.meetingFrom || (teamId ? `/teamcard/${encodeURIComponent(teamId)}` : _getVariant())
  }, role);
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
  const closed = closedStatuses.has(meeting.status);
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
      return () => {
        active = false;
      };
    }
    async function loadMeetings() {
      return readAllPages(async page => {
        const params = new URLSearchParams({
          teamCardId: teamId,
          page: String(page),
          size: '100'
        });
        const response = await fetch(`${meetingHost}/api/v1/meetings?${params}`, {
          credentials: 'include'
        });
        if (!response.ok) await readResponse(response);
        return response;
      });
    }
    const imageRequest = isNew ? Promise.resolve(null) : fetch(`${meetingHost}/api/v1/image/${meetingId}`, {
      credentials: 'include'
    }).then(response => {
      return response.ok ? response.blob() : null;
    }).catch(() => {
      return null;
    });
    const teamRequest = fetch(`${backendHost}/api/v1/team-card?id=${encodeURIComponent(teamId)}`, {
      credentials: 'include'
    }).then(readResponse).catch(() => {
      return null;
    });
    Promise.all([loadMeetings(), imageRequest, teamRequest]).then(([all, blob, info]) => {
      if (!active) return;
      setMeetings(all);
      setTeam(info);
      if (isNew) {
        const next = Math.max(0, ...all.map(item => {
          return Number.parseInt(item.number, 10) || 0;
        })) + 1;
        setMeeting({
          ...emptyMeeting,
          number: String(next),
          startDate: new Date().toISOString()
        });
        setEditing(true);
      } else {
        const current = all.find(item => {
          return item.id === meetingId;
        });
        if (!current) throw new Error('Встреча не найдена или недоступна.');
        setMeeting({
          ...emptyMeeting,
          ...current
        });
        setEditing((role === 'SUPER_ADMIN' && ['COMPLETED', 'FINALLY_COMPLETED'].includes(current.status)) || (role === 'TRACKER' && !closedStatuses.has(current.status) && new Date(current.startDate).getTime() <= Date.now()));
      }
      if (blob) setPreview(URL.createObjectURL(blob));
    }).catch(error_ => {
      if (active) setLoadError(error_.message || 'Не удалось загрузить встречу.');
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [meetingId, teamId, isNew, meetingHost, backendHost, attempt, role]);
  useEffect(() => {
    const timer = setInterval(() => {
      return setNow(Date.now());
    }, 60000);
    return () => {
      return clearInterval(timer);
    };
  }, []);
  useEffect(() => {
    if (!success) return undefined;
    const timer = setTimeout(() => {
      return setSuccess('');
    }, 5000);
    return () => {
      return clearTimeout(timer);
    };
  }, [success]);
  useEffect(() => {
    return () => {
      if (preview?.startsWith('blob:')) URL.revokeObjectURL(preview);
    };
  }, [preview]);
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
    setMeeting(previous => {
      return {
        ...previous,
        [name]: value
      };
    });
    setFieldErrors(previous => {
      return {
        ...previous,
        [name]: ''
      };
    });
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
    reader.onloadend = () => {
      if (selection === imageSelectionRef.current) setPreview(reader.result);
    };
    reader.readAsDataURL(file);
    setError('');
  }
  useEffect(() => {
    function paste(event) {
      if (!editMode || savingRef.current) return;
      const item = Array.from(event.clipboardData?.items || []).find(candidate => {
        return candidate.kind === 'file' && candidate.type.startsWith('image/');
      });
      const file = item?.getAsFile();
      if (file) {
        event.preventDefault();
        chooseImage(file);
      }
    }
    document.addEventListener('paste', paste);
    return () => {
      return document.removeEventListener('paste', paste);
    };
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
  async function uploadScreenshot(id) {
    if (!image) return;
    const form = new FormData();
    form.append('file', image);
    const uploaded = await fetch(`${meetingHost}/api/v1/image/${id}`, {
      method: 'POST', credentials: 'include', headers: getCsrfConfigForFetch(), body: form,
    });
    if (!uploaded.ok) throw new Error('Не удалось загрузить скриншот. Данные формы сохранены на экране; повторите сохранение.');
    setImage(null);
  }
  function _getVariant2() {
        return closed ? 'Изменения сохранены' : 'Черновик сохранён';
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
      if (!validation.isValid) {
        setError(validation.errorMessage);
        return;
      }
    }
    savingRef.current = true;
    setSaving(true);
    setError('');
    setSuccess('');
    try {
      let id = isNew ? savedIdRef.current : meetingId;
      if (!id) {
        const created = await readResponse(await fetch(`${meetingHost}/api/v1/create-meeting?teamCardId=${encodeURIComponent(teamId)}`, {
          method: 'POST',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            ...getCsrfConfigForFetch()
          },
          body: JSON.stringify({
            number: meeting.number,
            startDate: meeting.startDate
          })
        }));
        id = created.id;
        if (!id) throw new Error('Сервер не вернул идентификатор созданной встречи.');
        savedIdRef.current = id;
      }
      if (image) await uploadScreenshot(id);
      const payload = reportPayload(meeting, completion, reason);
      const result = await readResponse(await fetch(`${meetingHost}/api/v1/update-meeting/${id}?teamCardId=${encodeURIComponent(teamId)}`, {
        method: 'PATCH',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...getCsrfConfigForFetch()
        },
        body: JSON.stringify(payload)
      }));
      setMeeting(previous => {
        return {
          ...previous,
          ...payload,
          ...result
        };
      });
      setMeetings(previous => {
        return previous.map(item => {
          return item.id === id ? {
            ...item,
            ...payload,
            ...result
          } : item;
        });
      });
      setConfirm(null);
      dirtyRef.current = false;
      setEditing(!completion);
      setSuccess(completion ? 'Встреча закрыта' : _getVariant2());
      if (isNew) navigate(`/meeting/${id}?teamId=${encodeURIComponent(teamId)}`, {
        replace: true,
        state: location.state
      });
    } catch (error_) {
      setError(error_.message || 'Не удалось сохранить отчёт. Попробуйте ещё раз.');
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
        method: 'DELETE',
        credentials: 'include',
        headers: getCsrfConfigForFetch()
      });
      if (!response.ok) throw new Error('Не удалось удалить встречу. Попробуйте ещё раз.');
      dirtyRef.current = false;
      navigate(closeTarget, {
        state: closeState
      });
    } catch (error_) {
      setError(error_.message);
      setConfirm(null);
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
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
        method: 'PATCH',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...getCsrfConfigForFetch()
        },
        body: JSON.stringify({
          status: 'SCHEDULED'
        })
      }));
      if (result.status !== 'SCHEDULED') throw new Error('Сервер не подтвердил возврат встречи в работу. Обновите страницу перед повтором.');
      setMeeting(previous => {
        return {
          ...previous,
          ...result
        };
      });
      setMeetings(previous => {
        return previous.map(item => {
          return item.id === meetingId ? {
            ...item,
            ...result
          } : item;
        });
      });
      setConfirm(null);
      setEditing(false);
      dirtyRef.current = false;
      setSuccess('Встреча возвращена в работу');
    } catch (error_) {
      setError(error_.message || 'Не удалось вернуть встречу в работу. Попробуйте ещё раз.');
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }
  const previous = meetings.filter(item => {
    return item.id !== meetingId && new Date(item.startDate) < new Date(meeting.startDate) && item.status !== 'COMPLETED_AS_NOT_HAPPENED';
  }).sort((a, b) => {
    return new Date(b.startDate) - new Date(a.startDate);
  })[0];
  const previousTasks = previous?.tasksCurrentMeeting?.split('\n').map(task => {
    return task.trim();
  }).filter(Boolean) || [];
  const roomLink = meeting.roomLink || team?.meetingRoomLink;
  const today = new Date(meeting.startDate).toDateString() === new Date(now).toDateString();
  const dateLabel = Number.isFinite(new Date(meeting.startDate).getTime()) ? new Date(meeting.startDate).toLocaleString('ru-RU', {
    weekday: 'short',
    day: 'numeric',
    month: 'long',
    hour: '2-digit',
    minute: '2-digit'
  }) : 'Дата не указана';
  function _getVariant3() {
    return started ? 'Ждёт отчёта' : 'Запланирована';
  }
  function _getVariant4() {
    return closed ? 'Закрыта' : _getVariant3();
  }
  function _getVariant5() {
    return correctingClosedReport ? 'Состоялась' : _getVariant4();
  }
  const badge = missed ? 'Не состоялась' : _getVariant5();
  function textarea(name, label, hint) {
    function _renderContent() {
      return meeting[name] || 'Не заполнено';
    }
    function _getVariant6() {
        return fieldErrors[name] ? `${name}-error` : undefined;
      }
    function _getVariant7() {
        return name === 'tasksNextMeeting' ? 'Например: провели 7 интервью из 10…' : 'Введите задачи';
      }
    function _renderContent2() {
      return editMode ? <textarea id={name} name={name} value={meeting[name] || ''} maxLength={2048} disabled={saving} ref={element => {
        fieldsRef.current[name] = element;
      }} aria-invalid={Boolean(fieldErrors[name])} aria-describedby={_getVariant6()} onChange={event => {
        return change(name, event.target.value);
      }} placeholder={_getVariant7()} /> : <div className="tm-meeting-read-value">{_renderContent()}</div>;
    }
    function _renderContent3() {
      return hint && <small>{hint}</small>;
    }
    function _renderContent4() {
      return fieldErrors[name] && <p className="tm-meeting-field-error" id={`${name}-error`}>{fieldErrors[name]}</p>;
    }
    return <div className="tm-meeting-field">
      <label htmlFor={name}>{label}</label>
      {_renderContent2()}
      {_renderContent3()}
      {_renderContent4()}
    </div>;
  }
  function _renderContent5() {
    return role === 'TRACKER' ? 'Мои встречи' : 'Потоки';
  }
  function _renderContent6() {
    return team?.name || 'Команда';
  }
  function _renderContent7() {
    return teamId && <> / <Link to={`/teamcard/${encodeURIComponent(teamId)}`} state={teamNavigation}>{_renderContent6()}</Link></>;
  }
  function _getVariant8() {
      return loading || loadError ? 'Встреча' : `Встреча ${meeting.number}`;
    }
  function _renderContent8() {
    return isNew ? 'Новая встреча' : _getVariant8();
  }
  function _renderContent9() {
    return !loading && !loadError && team?.name && ` · ${team.name}`;
  }
  function _getVariant9() {
      return closed ? 'closed' : 'pending';
    }
  function _getVariant0() {
      return correctingClosedReport ? 'completed' : _getVariant9();
    }
  function _renderContent0() {
    let status = 'SCHEDULED';
    if (missed) status = 'NOT_HAPPENED';
    else if (correctingClosedReport) status = 'COMPLETED';
    else if (closed) status = 'CLOSED';
    else if (started) status = 'WAITING_REPORT';
    return !loading && !loadError && <StatusLabel status={status} className={`tm-meeting-badge tm-meeting-badge-${missed ? 'missed' : _getVariant0()}`}>{badge}</StatusLabel>;
  }
  function _getVariant1() {
      return loadError ? '' : dateLabel;
    }
  function _renderContent1() {
    return loading ? 'Загружаем данные' : _getVariant1();
  }
  function _renderContent10() {
    return !loading && !loadError && team?.streams?.[0]?.meetingsCount ? ` · встреча ${meeting.number} из ${team.streams[0].meetingsCount}` : '';
  }
  function _renderContent11() {
    return !closed && isWebUrl(roomLink) && today && <a className="tm-button tm-button-secondary" href={roomLink} target="_blank" rel="noreferrer">Подключиться</a>;
  }
  function _renderContent12() {
    return success && <output className="tm-meeting-success">{success}</output>;
  }
  function _renderContent13() {
    return error && !confirm && <div className="tm-meeting-error" role="alert"><span>{error}</span><button type="button" aria-label="Закрыть сообщение" onClick={() => {
        return setError('');
      }}>×</button></div>;
  }
  function _renderContent14() {
    return role === 'ADMIN' && closed && <p className="tm-meeting-info">Закрытый отчёт доступен только для просмотра.</p>;
  }
  function _renderContent15() {
    return role === 'SUPER_ADMIN' && <img src="/icons/meeting-info.svg" alt="" />;
  }
  function _getVariant10() {
      return missed ? 'Встреча отмечена как несостоявшаяся. Вы можете вернуть её в работу.' : 'Вы редактируете закрытую встречу как суперадминистратор. Сохранение обновит отчёт; статус встречи не изменится.';
    }
  function _renderContent16() {
    return role === 'SUPER_ADMIN' ? _getVariant10() : 'Встреча закрыта. Отчёт доступен только для чтения.';
  }
  function _renderContent17() {
    return closed && <p className={`tm-meeting-info ${role === 'SUPER_ADMIN' ? 'tm-meeting-info-superadmin' : ''}`}>{_renderContent15()}{_renderContent16()}</p>;
  }
  function _renderContent18() {
    return !closed && !started && !isNew && <p className="tm-meeting-info">Встреча ещё не началась. Можно подготовить черновик отчёта.</p>;
  }
  function _renderContent19() {
    return !closed && started && <p className="tm-meeting-info">Срок заполнения отчёта — {new Date(new Date(meeting.startDate).getTime() + 3 * 86400000).toLocaleString('ru-RU', {
        day: 'numeric',
        month: 'long',
        hour: '2-digit',
        minute: '2-digit'
      })}.</p>;
  }
  function _renderContent20() {
    return meeting.tasksNextMeeting && <p className="tm-meeting-missed-reason">{meeting.tasksNextMeeting}</p>;
  }
  function _renderContent21() {
    return isNew && <div className="tm-meeting-field"><label htmlFor="meeting-start">Дата и время встречи</label><input id="meeting-start" type="datetime-local" value={toLocalDateTimeInput(meeting.startDate)} disabled={!editMode || saving} onChange={event => {
        if (event.target.value) change('startDate', new Date(event.target.value).toISOString());
      }} /></div>;
  }
  function _renderContent22() {
    return fieldErrors.teamStatus && <p className="tm-meeting-field-error">{fieldErrors.teamStatus}</p>;
  }
  function _renderContent23() {
    return (started || isNew || role === 'SUPER_ADMIN' || editMode) && <>
              <fieldset className="tm-meeting-statuses"><legend>Как дела у команды?</legend>
                {Object.entries(statuses).map(([value, [label, hint]]) => {
          return <label key={value} htmlFor={`meeting-status-${value}`} aria-label={label} className={meeting.teamStatus === value ? 'is-selected' : ''}>
                  <input id={`meeting-status-${value}`} type="radio" name="teamStatus" value={value} checked={meeting.teamStatus === value} disabled={!editMode || saving} ref={element => {
              if (value === 'OK') fieldsRef.current.teamStatus = element;
            }} onChange={() => {
              return change('teamStatus', value);
            }} />
                  <span><strong><StatusLabel status={value}>{label}</StatusLabel></strong><small>{hint}</small></span></label>;
        })}
              </fieldset>
              {_renderContent22()}
            </>;
  }
  function _renderContent24() {
    return previousTasks.length > 0 && <section className="tm-meeting-previous"><h2>Задачи прошлой встречи (встреча {previous.number})</h2>
      <ul>{previousTasks.map(task => {
                return <li key={task}>{task}</li>;
        })}</ul><small>Расскажите о выполнении задач в отчёте ниже.</small></section>;
  }
  function _renderContent25() {
    return preview ? <img src={preview} alt="Скриншот встречи" /> : <><span>Перетащите изображение, выберите файл или вставьте из буфера (Ctrl+V)</span><small>PNG или JPEG · необязательно</small></>;
  }
  function _getVariant11() {
      return preview ? <img className="tm-meeting-preview" src={preview} alt="Скриншот встречи" /> : <p className="tm-meeting-read-value">Скриншот не загружен</p>;
    }
  function _renderContent26() {
    return editMode ? <><button type="button" className="tm-meeting-upload" disabled={saving} aria-label="Загрузить скриншот" onClick={() => fileRef.current?.click()} onDragOver={event => {
      return event.preventDefault();
    }} onDrop={event => {
      event.preventDefault();
      chooseImage(event.dataTransfer.files[0]);
    }}>
                  {_renderContent25()}
                </button><input id="meeting-image" ref={fileRef} type="file" hidden accept="image/png,image/jpeg" disabled={saving} onChange={event => {
        return chooseImage(event.target.files[0]);
      }} />
                </> : _getVariant11();
  }
  function _renderContent27() {
    return meeting.recordLink || 'Ссылка не указана';
  }
  function _getVariant12() {
      return isWebUrl(meeting.recordLink) ? <a href={meeting.recordLink} target="_blank" rel="noreferrer">{meeting.recordLink}</a> : <p className="tm-meeting-read-value">{_renderContent27()}</p>;
    }
  function _renderContent28() {
    return editMode ? <input id="recordLink" name="recordLink" type="url" value={meeting.recordLink || ''} placeholder="https://" disabled={saving} ref={element => {
      fieldsRef.current.recordLink = element;
    }} aria-invalid={Boolean(fieldErrors.recordLink)} onChange={event => {
      return change('recordLink', event.target.value);
    }} /> : _getVariant12();
  }
  function _renderContent29() {
    return fieldErrors.recordLink && <p className="tm-meeting-field-error">{fieldErrors.recordLink}</p>;
  }
  function _renderContent30() {
    return (started || isNew || role === 'SUPER_ADMIN' || editMode) && <>
              {textarea('tasksNextMeeting', 'Что сделано и общая информация по команде')}
              {textarea('tasksCurrentMeeting', 'Задачи к следующей встрече', 'По одной задаче в строке.')}
              <div className="tm-meeting-field"><label htmlFor="meeting-image">Скриншот встречи</label>
                {_renderContent26()}
              </div>
              <div className="tm-meeting-field"><label htmlFor="recordLink">Ссылка на запись встречи</label>
                {_renderContent28()}
                {_renderContent29()}
              </div>
            </>;
  }
  function _renderContent31() {
    return !isNew && !closed && <button type="button" className="tm-button tm-button-primary" disabled={saving || (!ended && role !== 'SUPER_ADMIN')} onClick={() => {
      return saveReport('COMPLETED');
    }}>Сохранить и закрыть встречу</button>;
  }
  function _getVariant13() {
      return closed ? 'Сохранить изменения' : 'Сохранить черновик';
    }
  function _renderContent32() {
    return saving ? 'Сохраняем…' : _getVariant13();
  }
  function _renderContent33() {
    return !isNew && !closed && <button type="button" className="tm-meeting-text-button" disabled={saving || (!ended && role !== 'SUPER_ADMIN')} onClick={() => {
      setReason('');
      setConfirm('missed');
    }}>Встреча не состоялась</button>;
  }
  function _renderContent34() {
    return correctingClosedReport && <button type="button" className="tm-button tm-button-secondary" disabled={saving} onClick={() => {
      return setAttempt(value => {
        return value + 1;
      });
    }}>Отмена</button>;
  }
  function _getVariant14() {
      return correctingClosedReport ? 'tm-button-primary' : 'tm-button-secondary';
    }
  function _renderContent35() {
    return editMode ? <>
                {_renderContent31()}
                <button type="button" className={`tm-button ${_getVariant14()}`} disabled={saving} onClick={() => {
        return saveReport();
      }}>{_renderContent32()}</button>
                {_renderContent33()}
                {_renderContent34()}
              </> : canWrite && <button type="button" className="tm-button tm-button-secondary" onClick={() => {
      return setEditing(true);
    }}>Редактировать отчёт</button>;
  }
  function _renderContent36() {
    return !started && !closed && role === 'TRACKER' && !isNew && <Link className="tm-button tm-button-secondary" to={`/teamcard/${encodeURIComponent(teamId)}`} state={teamNavigation}>Перенести встречу</Link>;
  }
  function _renderContent37() {
    return canDelete && <button type="button" className="tm-meeting-text-button tm-meeting-danger" onClick={() => {
      return setConfirm('delete');
    }}>Удалить встречу</button>;
  }
  function _renderContent38() {
    return editMode && <small>Все поля, кроме скриншота, обязательны для закрытия встречи.</small>;
  }
  function _renderContent39() {
    return role === 'SUPER_ADMIN' && missed ? <div className="tm-meeting-missed">
              <span className="tm-meeting-missed-icon"><img src="/icons/meeting-report-empty.svg" alt="" /></span>
              <h2>Отчёта нет</h2>
              <p>Если встреча на самом деле была, верните её в работу: трекер сможет заполнить отчёт.</p>
              {_renderContent20()}
              <button type="button" className="tm-button tm-button-primary" disabled={saving} onClick={() => {
        setError('');
        setConfirm('reopen');
      }}>Отменить «Не состоялась»</button>
            </div> : <>
            {_renderContent21()}
            {_renderContent23()}
            {_renderContent24()}
            {_renderContent30()}
            <div className="tm-meeting-actions-bar">
              {_renderContent35()}
              {_renderContent36()}
              {_renderContent37()}
            </div>
            {_renderContent38()}
            </>;
  }
  function _renderContent40() {
    return team?.name || 'Команда';
  }
  function _renderContent41() {
    return team?.streams?.[0]?.name && <p>Поток «{team.streams[0].name}»</p>;
  }
  function _renderContent43() {
    return team?.averageGrade != null && <p>Оценка команды: {Number(team.averageGrade).toLocaleString('ru-RU', {
        maximumFractionDigits: 2
      })}</p>;
  }
  function _renderContent44() {
    return !team && <Link to={`/teamcard/${encodeURIComponent(teamId)}`} state={teamNavigation}>Открыть карточку команды</Link>;
  }
  function _getVariant16() {
      return loadError ? <div className="tm-meeting-error" role="alert"><p>{loadError}</p><button type="button" className="tm-button tm-button-secondary" onClick={() => {
          return setAttempt(value => {
            return value + 1;
          });
        }}>Повторить</button></div> : <>
          {_renderContent14()}
          {_renderContent17()}
          {_renderContent18()}
          {_renderContent19()}
          <div className="tm-meeting-layout"><section className="tm-meeting-form" aria-label="Отчёт о встрече">
            {_renderContent39()}
          </section>
          <aside className="tm-meeting-team"><h2>{_renderContent40()}</h2>
            {_renderContent41()}
            <h3>Статусы по встречам</h3><div className="tm-meeting-history">{meetings.map(item => {
                function _getVariant15() {
                    return closedStatuses.has(item.status) ? 'Закрыта' : 'Запланирована';
                  }
                function _renderContent42() {
                  return item.status === 'COMPLETED_AS_NOT_HAPPENED' ? 'Не состоялась' : statuses[item.teamStatus]?.[0] || _getVariant15();
                }
                return <Link key={item.id} aria-current={item.id === meetingId ? 'page' : undefined} to={`/meeting/${item.id}?teamId=${encodeURIComponent(teamId)}`} state={location.state}>В{item.number} · <StatusLabel status={['COMPLETED_AS_NOT_HAPPENED', 'NOT_HAPPENED'].includes(item.status) ? item.status : item.teamStatus || item.status}>{_renderContent42()}</StatusLabel></Link>;
              })}</div>
            {_renderContent43()}
            {_renderContent44()}
          </aside></div>
        </>;
    }
  function _renderContent45() {
    return loading ? <output className="tm-meeting-loading">Загружаем встречу…</output> : _getVariant16();
  }
  function _getVariant17() {
      return confirm === 'reopen' ? <><p>Отметка «Не состоялась» будет отменена, трекер сможет заполнить отчёт.</p><p>Срок заполнения отчёта не продлевается. Если он уже истёк, встреча может снова закрыться автоматически.</p></> : <><p>Если укажете причину, она сохранится в отчёте.</p><label className="tm-meeting-field">Причина<textarea value={reason} maxLength={500} onChange={event => {
            return setReason(event.target.value);
          }} disabled={saving} /></label></>;
    }
  function _renderContent46() {
    return confirm === 'delete' ? <p>Встреча и её отчёт будут удалены. Это действие нельзя отменить.</p> : _getVariant17();
  }
  function _renderContent47() {
    return error && <p className="tm-meeting-field-error" role="alert">{error}</p>;
  }
  function _getVariant18() {
      return confirm === 'reopen' ? 'Вернуть в работу' : 'Подтвердить';
    }
  function _getVariant19() {
      return confirm === 'delete' ? 'Удалить' : _getVariant18();
    }
  function _renderContent48() {
    return saving ? 'Сохраняем…' : _getVariant19();
  }
  function _getVariant20() {
      return confirm === 'reopen' ? 'Вернуть встречу в работу?' : 'Встреча не состоялась';
    }
  function _getVariant21() {
            return confirm === 'reopen' ? reopenMeeting() : saveReport('COMPLETED_AS_NOT_HAPPENED');
          }
  function _renderContent49() {
    return confirm && <Dialog title={confirm === 'delete' ? 'Удалить встречу?' : _getVariant20()} onClose={() => {
      if (!savingRef.current) setConfirm(null);
    }}>
        {_renderContent46()}
        {_renderContent47()}
        <div className="tm-meeting-actions-bar"><button type="button" className="tm-button tm-button-secondary" disabled={saving} onClick={() => {
          return setConfirm(null);
        }}>Отмена</button>
          <button type="button" className="tm-button tm-button-primary" disabled={saving} onClick={() => {
          return confirm === 'delete' ? deleteMeeting() : _getVariant21();
        }}>{_renderContent48()}</button></div>
      </Dialog>;
  }
  return <AppShell role={role}>
    <RouteLeaveGuard when={() => {
      return dirtyRef.current;
    }} />
    <div className="tm-meeting-report">
      <nav className="tm-meeting-breadcrumbs" aria-label="Навигационная цепочка"><Link to={role === 'TRACKER' ? '/my-meetings' : '/streams'}>{_renderContent5()}</Link>
        {_renderContent7()} / Встреча {meeting.number}</nav>
      <div className="tm-page-heading"><div><h1>{_renderContent8()}{_renderContent9()} {_renderContent0()}</h1>
        <p>{_renderContent1()}{_renderContent10()}</p></div>
        <div className="tm-meeting-heading-actions">{_renderContent11()}
          <button type="button" className="tm-meeting-close" aria-label="Закрыть" onClick={() => {
            if (dataRouter || !dirtyRef.current || window.confirm('В отчёте есть несохранённые изменения. Уйти без сохранения?')) navigate(closeTarget, {
              state: closeState
            });
          }}>×</button></div>
      </div>
      {_renderContent12()}
      {_renderContent13()}
      {_renderContent45()}
      {_renderContent49()}
    </div>
  </AppShell>;
}
