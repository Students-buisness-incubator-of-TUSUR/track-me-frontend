import SelectBox from '../select-box/select-box';
import { ChevronIcon } from '../app-shell/ControlIcons';
import { useContext, useEffect, useId, useRef, useState } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { teamReturnTarget } from '../../utils/team-navigation';
import AppShell from '../app-shell/AppShell';
import { fetchStreams, fetchTrackers, fetchUserInfo } from '../../services/requests';
import { backendURLBackend } from '../../services/constants';
import { getCsrfConfigForFetch } from '../../utils/csrf-utils';
import { getPrimaryRole } from '../../utils/user-role';
import OrganizationWorkspaceContext, { useWorkspaceRole } from '../organizations/OrganizationWorkspaceContext';
import { workspaceFetch as fetch } from '../../services/organization-workspace-fetch';
import './team-card-create.css';
import { readAllPages as loadPages } from '../../services/read-all-pages';
const trlLevels = ['0-2', '3-5', '6-8', '9-10'];
const trackerLabel = tracker => {
  return `${tracker.fullName || tracker.username} (@${tracker.username})`;
};
function roomIsValid(value) {
  try { return ['http:', 'https:'].includes(new URL(value.trim()).protocol); } catch { return false; }
}
function marketValidationError(markets, allowedMarkets) {
  if (!markets.length) return 'Выберите хотя бы один рынок НТИ';
  if (markets.length > 3 || markets.some(id => !allowedMarkets.some(market => market.id === id))) return 'Выберите до 3 рынков из списка выбранного потока';
  return '';
}
function validateTeamForm(form, selectedStream, admin, selectedTracker, markets, allowedMarkets) {
  const invalid = {};
  if (!selectedStream) invalid.streamId = 'Выберите активный поток';
  if (!form.name.trim()) invalid.name = 'Введите название команды';
  if (admin && !selectedTracker) invalid.tracker = 'Выберите трекера из списка';
  const marketError = marketValidationError(markets, allowedMarkets);
  if (marketError) invalid.markets = marketError;
  if (!trlLevels.includes(form.readinessLevel)) invalid.readinessLevel = 'Выберите уровень TRL';
  if (!roomIsValid(form.meetingRoomLink)) invalid.meetingRoomLink = 'Введите полную ссылку на комнату: https://…';
  return invalid;
}
async function readCreatedTeam(response) {
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(body.message || (response.status === 401 ? 'Сессия истекла. Войдите ещё раз.' : 'Не удалось создать команду. Попробуйте ещё раз.'));
  }
  const result = await response.json();
  if (!result.id) throw new Error('Сервер не вернул созданную команду. Проверьте список команд перед повторной отправкой.');
  return result;
}
export default function TeamCard({
  initialStreamId = null
}) {
  const navigate = useNavigate();
  const location = useLocation();
  const prefix = useId();
  const formRef = useRef(null);
  const marketRef = useRef(null);
  const trackerRef = useRef(null);
  const [trackerOpen, setTrackerOpen] = useState(false);
  const [activeTracker, setActiveTracker] = useState(0);
  const submitting = useRef(false);
  const generation = useRef(0);
  const [currentUser, setCurrentUser] = useState(null);
  const [streams, setStreams] = useState([]);
  const [trackers, setTrackers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [form, setForm] = useState({
    name: '',
    meetingRoomLink: '',
    description: '',
    streamId: '',
    tracker: '',
    readinessLevel: ''
  });
  const [markets, setMarkets] = useState([]);
  const [errors, setErrors] = useState({});
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const workspace = useContext(OrganizationWorkspaceContext);
  const role = useWorkspaceRole(getPrimaryRole(currentUser?.roles));
  const admin = ['ADMIN', 'SUPER_ADMIN'].includes(role);
  const selectedStream = streams.find(stream => {
    return String(stream.id) === form.streamId;
  });
  const allowedMarkets = selectedStream?.ntiMarkets || [];
  const selectedTracker = trackers.find(tracker => {
    return trackerLabel(tracker) === form.tracker;
  });
  const trackerQuery = selectedTracker ? '' : form.tracker.trim().toLocaleLowerCase().replace(/^@/, '');
  const matchingTrackers = trackers.filter(tracker => {
    return trackerLabel(tracker).toLocaleLowerCase().includes(trackerQuery);
  });
  const back = teamReturnTarget(location.state, role);
  useEffect(() => {
    if (!trackerOpen) return;
    const dismiss = event => {
      if (!trackerRef.current?.contains(event.target)) setTrackerOpen(false);
    };
    document.addEventListener('pointerdown', dismiss);
    return () => {
      return document.removeEventListener('pointerdown', dismiss);
    };
  }, [trackerOpen]);
  useEffect(() => {
    if (!trackerOpen) return;
    const list = trackerRef.current?.querySelector('.tm-team-create-tracker-menu');
    const option = document.getElementById(`${prefix}-tracker-option-${activeTracker}`);
    if (!list || !option) return;
    if (option.offsetTop < list.scrollTop) list.scrollTop = option.offsetTop;else if (option.offsetTop + option.offsetHeight > list.scrollTop + list.clientHeight) list.scrollTop = option.offsetTop + option.offsetHeight - list.clientHeight;
  }, [trackerOpen, activeTracker, prefix]);
  function chooseTracker(tracker) {
    if (!tracker) return;
    change({
      target: {
        name: 'tracker',
        value: trackerLabel(tracker)
      }
    });
    setTrackerOpen(false);
  }
  function trackerKeyDown(event) {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      setTrackerOpen(false);
    } else if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
      event.preventDefault();
      setTrackerOpen(true);
      const last = matchingTrackers.length - 1;
      function _getVariant() {
          return event.key === 'ArrowDown' ? 1 : -1;
        }
      setActiveTracker(index => {
        function _getVariant2() {
          return event.key === 'End' ? Math.max(0, last) : Math.max(0, Math.min(last, index + _getVariant()));
        }
        return !trackerOpen || event.key === 'Home' ? 0 : _getVariant2();
      });
    } else if (event.key === 'Enter' && trackerOpen) {
      event.preventDefault();
      chooseTracker(matchingTrackers[activeTracker]);
    }
  }
  useEffect(() => {
    setForm(previous => {
      return {
        ...previous,
        streamId: ''
      };
    });
    setMarkets([]);
  }, [initialStreamId]);
  useEffect(() => {
    const request = ++generation.current;
    submitting.current = false;
    setSaving(false);
    setLoading(true);
    setLoadError('');
    async function load() {
      try {
        const userResponse = await fetchUserInfo({});
        if (!userResponse.ok) throw new Error('Не удалось получить данные пользователя');
        const user = await userResponse.json();
        const userRole = workspace && getPrimaryRole(user.roles) === 'OVERLORD' ? 'SUPER_ADMIN' : getPrimaryRole(user.roles);
        if (!['TRACKER', 'ADMIN', 'SUPER_ADMIN'].includes(userRole)) throw new Error('Нет доступа к созданию команды');
        if (request === generation.current) setCurrentUser(user);
        const isAdmin = ['ADMIN', 'SUPER_ADMIN'].includes(userRole);
        const [streamList, trackerList] = await Promise.all([loadPages(page => {
          return fetchStreams({
            page,
            size: 100,
            admin: isAdmin,
            sort: ['startDate,desc', 'name,asc']
          });
        }), isAdmin ? loadPages(page => {
          return fetchTrackers({
            page,
            size: 100,
            sort: ['fullName,asc'],
            filters: [{
              fieldName: 'accountNonLocked',
              type: 'EQ',
              value: true
            }]
          });
        }) : Promise.resolve([])]);
        if (request !== generation.current) return;
        const today = new Date();
        const todayKey = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
        const active = streamList.filter(stream => {
          return stream.active === true && (!stream.endDate || stream.endDate >= todayKey);
        });
        setStreams(active);
        setTrackers(trackerList.filter(tracker => {
          return tracker.enabled === true;
        }));
        setForm(previous => {
          return {
            ...previous,
            streamId: previous.streamId || (active.some(stream => {
              return String(stream.id) === String(initialStreamId);
            }) ? String(initialStreamId) : '')
          };
        });
      } catch (error_) {
        if (request === generation.current) setLoadError(error_.message || 'Не удалось загрузить данные формы');
      } finally {
        if (request === generation.current) setLoading(false);
      }
    }
    void load();
    return () => {
      generation.current += 1;
    };
  }, [initialStreamId, attempt, workspace]);
  function change(event) {
    const {
      name,
      value
    } = event.target;
    setForm(previous => {
      return {
        ...previous,
        [name]: value
      };
    });
    setErrors(previous => {
      return {
        ...previous,
        [name]: ''
      };
    });
    setError('');
    if (name === 'streamId') {
      setMarkets([]);
      if (marketRef.current) marketRef.current.open = false;
      setErrors(previous => {
        return {
          ...previous,
          markets: ''
        };
      });
    }
  }
  function toggleMarket(market) {
    const selected = markets.includes(market.id);
    if (!selected && markets.length >= 3) {
      setErrors(previous => {
        return {
          ...previous,
          markets: 'Нельзя выбрать больше 3 рынков НТИ'
        };
      });
      return;
    }
    setMarkets(previous => {
      return selected ? previous.filter(id => {
        return id !== market.id;
      }) : [...previous, market.id];
    });
    setErrors(previous => {
      return {
        ...previous,
        markets: ''
      };
    });
    setError('');
  }
  async function create(event) {
    event.preventDefault();
    if (submitting.current || loading || loadError) return;
    const invalid = validateTeamForm(form, selectedStream, admin, selectedTracker, markets, allowedMarkets);
    setErrors(invalid);
    if (Object.keys(invalid).length) {
      const first = Object.keys(invalid)[0];
      if (first === 'markets') marketRef.current?.querySelector('summary')?.focus();else formRef.current?.elements.namedItem(first)?.focus();
      return;
    }
    const request = generation.current;
    submitting.current = true;
    setSaving(true);
    setError('');
    try {
      const query = new URLSearchParams({
        streamId: selectedStream.id
      });
      if (admin) query.set('username', selectedTracker.username);
      const response = await fetch(`${backendURLBackend}/api/v1/${admin ? 'admin/' : ''}team-card?${query}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...getCsrfConfigForFetch()
        },
        credentials: 'include',
        body: JSON.stringify({
          name: form.name.trim(),
          description: form.description.trim(),
          meetingRoomLink: form.meetingRoomLink.trim(),
          ntiMarketIds: markets,
          readinessLevel: form.readinessLevel,
          trackerFullName: admin ? selectedTracker.fullName : currentUser.fullName
        })
      });
      const result = await readCreatedTeam(response);
      if (request === generation.current) navigate(`/teamcard/${result.id}`, {
        replace: true,
        state: {
          ...location.state,
          from: teamReturnTarget(location.state, role),
          streamId: selectedStream.id
        }
      });
    } catch (error_) {
      if (request === generation.current) setError(error_.message || 'Не удалось создать команду');
    } finally {
      if (request === generation.current) {
        submitting.current = false;
        setSaving(false);
      }
    }
  }
  const hintId = name => {
    return `${prefix}-${name}-hint`;
  };
  function _renderContent() {
    return admin ? 'Команды' : 'Мои команды';
  }
  function _renderContent2() {
    return admin ? 'Поля со звёздочкой обязательны' : 'Команда появится в «Мои команды», вы — её трекер';
  }
  function _renderContent3() {
    return error || 'Проверьте выделенные поля';
  }
  function _renderContent4() {
    return (error || Object.values(errors).some(Boolean)) && <div className="tm-team-create-error" role="alert">{_renderContent3()}</div>;
  }
  function _renderContent5() {
    return errors.streamId || (admin ? 'Рынки и лимит встреч берутся из потока' : 'Только активные потоки, доступные вам');
  }
  function _renderContent6() {
    return errors.name && <p className="is-error" id={hintId('name')}>{errors.name}</p>;
  }
  function _renderContent7() {
    return admin && ' *';
  }
  function _renderContent9() {
    return matchingTrackers.length ? matchingTrackers.map((tracker, index) => {
      function _renderContent8() {
        return tracker.fullName || tracker.username;
      }
      return <button type="button" key={tracker.username} id={`${prefix}-tracker-option-${index}`} aria-pressed={selectedTracker?.username === tracker.username} className={`tm-team-create-tracker-option${index === activeTracker ? ' is-active' : ''}`} onMouseDown={event => {
        return event.preventDefault();
      }} onPointerMove={() => {
        return setActiveTracker(index);
      }} onClick={() => {
        return chooseTracker(tracker);
      }}>
                  <span>{_renderContent8()}</span><small>@{tracker.username}</small>
                </button>;
    }) : <output>Трекеры не найдены</output>;
  }
  function _renderContent0() {
    return trackerOpen && <fieldset className="tm-team-create-tracker-menu" id={`${prefix}-trackers`} aria-label="Трекеры">
                {_renderContent9()}
              </fieldset>;
  }
  function _getVariant3() {
      return trackerOpen ? `${prefix}-trackers` : undefined;
    }
  function _getVariant4() {
      return trackerOpen && matchingTrackers[activeTracker] ? `${prefix}-tracker-option-${activeTracker}` : undefined;
    }
  function _renderContent1() {
    return admin ? <div className="tm-team-create-tracker" ref={trackerRef} onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setTrackerOpen(false); }}>
              <input id={`${prefix}-tracker`} name="tracker" type="search" autoComplete="off" value={form.tracker} onChange={event => {
        change(event);
        setActiveTracker(0);
        setTrackerOpen(true);
      }} onClick={() => {
        setActiveTracker(0);
        setTrackerOpen(true);
      }} onKeyDown={trackerKeyDown} placeholder="Выберите трекера или найдите по имени / логину" aria-autocomplete="list" aria-controls={_getVariant3()} aria-activedescendant={_getVariant4()} aria-invalid={Boolean(errors.tracker)} aria-describedby={hintId('tracker')} />
              <ChevronIcon expanded={trackerOpen} className="tm-team-create-tracker-chevron" />
              {_renderContent0()}
            </div> : <input id={`${prefix}-tracker`} value={`Вы — ${currentUser.fullName || currentUser.username}`} readOnly />;
  }
  function _renderContent10() {
    return errors.tracker || (admin ? 'В списке только подтверждённые активные трекеры' : 'Сменить трекера может администратор');
  }
  function _renderContent11() {
    return markets.length ? allowedMarkets.filter(market => {
      return markets.includes(market.id);
    }).map(market => {
      return market.displayName || market.name;
    }).join(', ') : 'Выберите рынки';
  }
  function _getVariant5() {
      return !allowedMarkets.length ? <p>У потока пока нет рынков НТИ</p> : allowedMarkets.map(market => {
        function _renderContent12() {
          return market.displayName || market.name;
        }
        return <label key={market.id}><input type="checkbox" checked={markets.includes(market.id)} onChange={() => {
            return toggleMarket(market);
          }} />{_renderContent12()}</label>;
      });
    }
  function _renderContent13() {
    return !selectedStream ? <p>Сначала выберите поток</p> : _getVariant5();
  }
  function _renderContent14() {
    return errors.markets || 'До 3 рынков из списка потока';
  }
  function _renderContent15() {
    return errors.readinessLevel && <p id={hintId('readinessLevel')} className="is-error">{errors.readinessLevel}</p>;
  }
  function _renderContent16() {
    return errors.meetingRoomLink || 'Трекер откроет её кнопкой «Подключиться»';
  }
  function _renderContent17() {
    return saving ? 'Создаём…' : 'Создать команду';
  }
  function _getVariant6() {
      return errors.streamId ? 'is-error' : '';
    }
  function _getVariant7() {
      return errors.name ? hintId('name') : undefined;
    }
  function _getVariant8() {
      return errors.tracker ? 'is-error' : '';
    }
  function _getVariant9() {
      return errors.markets ? 'is-error' : '';
    }
  function _getVariant0() {
      return errors.readinessLevel ? hintId('readinessLevel') : undefined;
    }
  function _getVariant1() {
      return errors.meetingRoomLink ? 'is-error' : '';
    }
  function _getVariant10() {
      return loadError ? <div className="tm-team-create-card" role="alert"><p>{loadError}</p>
        <button className="tm-team-create-button" type="button" onClick={() => {
          return setAttempt(value => {
            return value + 1;
          });
        }}>Повторить</button></div> : <form className="tm-team-create-card" ref={formRef} noValidate onSubmit={create}>
        {_renderContent4()}
        <fieldset className="tm-team-create-controls" disabled={saving}>
          <div className="tm-team-create-field"><label htmlFor={`${prefix}-stream`}>Поток *</label>
            <SelectBox id={`${prefix}-stream`} name="streamId" value={form.streamId} onChange={change} required aria-invalid={Boolean(errors.streamId)} aria-describedby={hintId('streamId')}>
              <option value="">Выберите поток</option>{streams.map(stream => {
                return <option key={stream.id} value={stream.id}>{stream.name}</option>;
              })}
            </SelectBox><p id={hintId('streamId')} className={_getVariant6()}>{_renderContent5()}</p>
          </div>
          <div className="tm-team-create-field"><label htmlFor={`${prefix}-name`}>Название команды *</label>
            <input id={`${prefix}-name`} name="name" value={form.name} onChange={change} required placeholder="Например: Нейросканер" aria-invalid={Boolean(errors.name)} aria-describedby={_getVariant7()} />
            {_renderContent6()}
          </div>
          <div className="tm-team-create-field"><label htmlFor={`${prefix}-tracker`}>Трекер{_renderContent7()}</label>
            {_renderContent1()}
            <p id={hintId('tracker')} className={_getVariant8()}>{_renderContent10()}</p>
          </div>
          <fieldset className="tm-team-create-markets"><legend>Рынки НТИ *</legend>
            <details ref={marketRef}><summary aria-describedby={hintId('markets')} aria-invalid={Boolean(errors.markets)}>
              {_renderContent11()}</summary>
              <div className="tm-team-create-market-options">{_renderContent13()}</div>
            </details><p id={hintId('markets')} className={_getVariant9()}>{_renderContent14()}</p>
          </fieldset>
          <div className="tm-team-create-field"><label htmlFor={`${prefix}-trl`}>Уровень TRL *</label>
            <SelectBox id={`${prefix}-trl`} name="readinessLevel" value={form.readinessLevel} onChange={change} required aria-invalid={Boolean(errors.readinessLevel)} aria-describedby={_getVariant0()}>
              <option value="">Выберите</option>{trlLevels.map(level => {
                return <option key={level}>{level}</option>;
              })}
            </SelectBox>{_renderContent15()}
          </div>
          <div className="tm-team-create-field"><label htmlFor={`${prefix}-room`}>Ссылка на комнату для встреч *</label>
            <input id={`${prefix}-room`} type="url" name="meetingRoomLink" value={form.meetingRoomLink} onChange={change} required placeholder="https://telemost.yandex.ru/…" aria-invalid={Boolean(errors.meetingRoomLink)} aria-describedby={hintId('meetingRoomLink')} />
            <p id={hintId('meetingRoomLink')} className={_getVariant1()}>{_renderContent16()}</p>
          </div>
          <div className="tm-team-create-field"><label htmlFor={`${prefix}-description`}>Описание</label>
            <textarea id={`${prefix}-description`} name="description" value={form.description} onChange={change} placeholder="Чем занимается команда, сколько человек" rows={4} />
          </div>
        </fieldset>
        <div className="tm-team-create-actions"><button className="tm-team-create-button tm-team-create-button-primary" type="submit" disabled={saving || !streams.length}>{_renderContent17()}</button>
          <button className="tm-team-create-button" type="button" disabled={saving} onClick={() => {
            return navigate(back, {
              state: location.state?.returnState
            });
          }}>Отмена</button></div>
      </form>;
    }
  function _renderContent18() {
    return loading ? <output className="tm-team-create-card">Загрузка данных формы…</output> : _getVariant10();
  }
  return <AppShell role={role}><div className="tm-team-create">
    <nav className="tm-team-create-breadcrumbs" aria-label="Хлебные крошки"><Link to={back} state={location.state?.returnState}>{_renderContent()}</Link><span aria-hidden="true">/</span><span>Новая команда</span></nav>
    <div className="tm-team-create-heading"><h1>Новая команда</h1><p>{_renderContent2()}</p></div>
    {_renderContent18()}
  </div></AppShell>;
}
