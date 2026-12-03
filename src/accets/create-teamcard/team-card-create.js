import SelectBox from '../select-box/select-box';
import { ChevronIcon } from '../app-shell/ControlIcons';
import { useEffect, useId, useRef, useState } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { teamReturnTarget } from '../../utils/team-navigation';
import AppShell from '../app-shell/AppShell';
import { fetchStreams, fetchTrackers, fetchUserInfo } from '../../services/requests';
import { backendURLBackend } from '../../services/constants';
import { getCsrfConfigForFetch } from '../../utils/csrf-utils';
import { getPrimaryRole } from '../../utils/user-role';
import './team-card-create.css';

const trlLevels = ['0-2', '3-5', '6-8', '9-10'];
const trackerLabel = tracker => `${tracker.fullName || tracker.username} (@${tracker.username})`;

async function loadPages(request) {
  const items = [];
  let page = 0;
  let totalPages = 1;
  do {
    const response = await request(page);
    if (!response.ok) throw new Error('Не удалось загрузить данные формы');
    const data = await response.json();
    items.push(...(data.content || []));
    totalPages = data.page?.totalPages || data.totalPages || 1;
    page += 1;
  } while (page < totalPages);
  return items;
}

export default function TeamCard({ initialStreamId = null }) {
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
  const [form, setForm] = useState({ name: '', meetingRoomLink: '', description: '', streamId: '', tracker: '', readinessLevel: '' });
  const [markets, setMarkets] = useState([]);
  const [errors, setErrors] = useState({});
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const role = getPrimaryRole(currentUser?.roles);
  const admin = ['ADMIN', 'SUPER_ADMIN'].includes(role);
  const selectedStream = streams.find(stream => String(stream.id) === form.streamId);
  const allowedMarkets = selectedStream?.ntiMarkets || [];
  const selectedTracker = trackers.find(tracker => trackerLabel(tracker) === form.tracker);
  const trackerQuery = selectedTracker ? '' : form.tracker.trim().toLocaleLowerCase().replace(/^@/, '');
  const matchingTrackers = trackers.filter(tracker => trackerLabel(tracker).toLocaleLowerCase().includes(trackerQuery));
  const back = teamReturnTarget(location.state, role);

  useEffect(() => {
    if (!trackerOpen) return;
    const dismiss = event => { if (!trackerRef.current?.contains(event.target)) setTrackerOpen(false); };
    document.addEventListener('pointerdown', dismiss);
    return () => document.removeEventListener('pointerdown', dismiss);
  }, [trackerOpen]);

  useEffect(() => {
    if (!trackerOpen) return;
    const list = trackerRef.current?.querySelector('[role="listbox"]');
    const option = document.getElementById(`${prefix}-tracker-option-${activeTracker}`);
    if (!list || !option) return;
    if (option.offsetTop < list.scrollTop) list.scrollTop = option.offsetTop;
    else if (option.offsetTop + option.offsetHeight > list.scrollTop + list.clientHeight) list.scrollTop = option.offsetTop + option.offsetHeight - list.clientHeight;
  }, [trackerOpen, activeTracker, prefix]);

  function chooseTracker(tracker) {
    if (!tracker) return;
    change({ target: { name: 'tracker', value: trackerLabel(tracker) } });
    setTrackerOpen(false);
  }

  function trackerKeyDown(event) {
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); setTrackerOpen(false); }
    else if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
      event.preventDefault();
      setTrackerOpen(true);
      const last = matchingTrackers.length - 1;
      setActiveTracker(index => !trackerOpen || event.key === 'Home' ? 0 : event.key === 'End' ? Math.max(0, last)
        : Math.max(0, Math.min(last, index + (event.key === 'ArrowDown' ? 1 : -1))));
    } else if (event.key === 'Enter' && trackerOpen) {
      event.preventDefault();
      chooseTracker(matchingTrackers[activeTracker]);
    }
  }

  useEffect(() => {
    setForm(previous => ({ ...previous, streamId: '' }));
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
        const userRole = getPrimaryRole(user.roles);
        if (!['TRACKER', 'ADMIN', 'SUPER_ADMIN'].includes(userRole)) throw new Error('Нет доступа к созданию команды');
        if (request === generation.current) setCurrentUser(user);
        const isAdmin = ['ADMIN', 'SUPER_ADMIN'].includes(userRole);
        const [streamList, trackerList] = await Promise.all([
          loadPages(page => fetchStreams({ page, size: 100, admin: isAdmin, sort: ['startDate,desc', 'name,asc'] })),
          isAdmin ? loadPages(page => fetchTrackers({ page, size: 100, sort: ['fullName,asc'],
            filters: [{ fieldName: 'accountNonLocked', type: 'EQ', value: true }] })) : Promise.resolve([]),
        ]);
        if (request !== generation.current) return;
        const today = new Date();
        const todayKey = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
        const active = streamList.filter(stream => stream.active === true && (!stream.endDate || stream.endDate >= todayKey));
        setStreams(active);
        setTrackers(trackerList.filter(tracker => tracker.enabled === true));
        setForm(previous => ({ ...previous,
          streamId: previous.streamId || (active.some(stream => String(stream.id) === String(initialStreamId)) ? String(initialStreamId) : ''),
        }));
      } catch (failure) {
        if (request === generation.current) setLoadError(failure.message || 'Не удалось загрузить данные формы');
      } finally {
        if (request === generation.current) setLoading(false);
      }
    }
    load();
    return () => { generation.current += 1; };
  }, [initialStreamId, attempt]);

  function change(event) {
    const { name, value } = event.target;
    setForm(previous => ({ ...previous, [name]: value }));
    setErrors(previous => ({ ...previous, [name]: '' }));
    setError('');
    if (name === 'streamId') {
      setMarkets([]);
      if (marketRef.current) marketRef.current.open = false;
      setErrors(previous => ({ ...previous, markets: '' }));
    }
  }

  function toggleMarket(market) {
    const selected = markets.includes(market.id);
    if (!selected && markets.length >= 3) {
      setErrors(previous => ({ ...previous, markets: 'Нельзя выбрать больше 3 рынков НТИ' }));
      return;
    }
    setMarkets(previous => selected ? previous.filter(id => id !== market.id) : [...previous, market.id]);
    setErrors(previous => ({ ...previous, markets: '' }));
    setError('');
  }

  async function create(event) {
    event.preventDefault();
    if (submitting.current || loading || loadError) return;
    const invalid = {};
    if (!selectedStream) invalid.streamId = 'Выберите активный поток';
    if (!form.name.trim()) invalid.name = 'Введите название команды';
    if (admin && !selectedTracker) invalid.tracker = 'Выберите трекера из списка';
    if (!markets.length) invalid.markets = 'Выберите хотя бы один рынок НТИ';
    else if (markets.length > 3 || markets.some(id => !allowedMarkets.some(market => market.id === id))) {
      invalid.markets = 'Выберите до 3 рынков из списка выбранного потока';
    }
    if (!trlLevels.includes(form.readinessLevel)) invalid.readinessLevel = 'Выберите уровень TRL';
    try {
      const room = new URL(form.meetingRoomLink.trim());
      if (!['http:', 'https:'].includes(room.protocol)) throw new Error();
    } catch { invalid.meetingRoomLink = 'Введите полную ссылку на комнату: https://…'; }
    setErrors(invalid);
    if (Object.keys(invalid).length) {
      const first = Object.keys(invalid)[0];
      if (first === 'markets') marketRef.current?.querySelector('summary')?.focus();
      else formRef.current?.elements.namedItem(first)?.focus();
      return;
    }
    const request = generation.current;
    submitting.current = true;
    setSaving(true);
    setError('');
    try {
      const query = new URLSearchParams({ streamId: selectedStream.id });
      if (admin) query.set('username', selectedTracker.username);
      const response = await fetch(`${backendURLBackend}/api/v1/${admin ? 'admin/' : ''}team-card?${query}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', ...getCsrfConfigForFetch() },
        credentials: 'include', body: JSON.stringify({
          name: form.name.trim(), description: form.description.trim(), meetingRoomLink: form.meetingRoomLink.trim(),
          ntiMarketIds: markets, readinessLevel: form.readinessLevel,
          trackerFullName: admin ? selectedTracker.fullName : currentUser.fullName,
        }),
      });
      if (!response.ok) {
        const body = await response.json().catch(() => ({}));
        throw new Error(body.message || (response.status === 401 ? 'Сессия истекла. Войдите ещё раз.' : 'Не удалось создать команду. Попробуйте ещё раз.'));
      }
      const result = await response.json();
      if (!result.id) throw new Error('Сервер не вернул созданную команду. Проверьте список команд перед повторной отправкой.');
      if (request === generation.current) navigate(`/teamcard/${result.id}`, { replace: true, state: { ...location.state, from: teamReturnTarget(location.state, role), streamId: selectedStream.id } });
    } catch (failure) {
      if (request === generation.current) setError(failure.message || 'Не удалось создать команду');
    } finally {
      if (request === generation.current) {
        submitting.current = false;
        setSaving(false);
      }
    }
  }

  const hintId = name => `${prefix}-${name}-hint`;
  return <AppShell role={role}><div className="tm-team-create">
    <nav className="tm-team-create-breadcrumbs" aria-label="Хлебные крошки"><Link to={back} state={location.state?.returnState}>{admin ? 'Команды' : 'Мои команды'}</Link><span aria-hidden="true">/</span><span>Новая команда</span></nav>
    <div className="tm-team-create-heading"><h1>Новая команда</h1><p>{admin ? 'Поля со звёздочкой обязательны' : 'Команда появится в «Мои команды», вы — её трекер'}</p></div>
    {loading ? <div className="tm-team-create-card" role="status">Загрузка данных формы…</div>
      : loadError ? <div className="tm-team-create-card" role="alert"><p>{loadError}</p>
        <button className="tm-team-create-button" type="button" onClick={() => setAttempt(value => value + 1)}>Повторить</button></div>
      : <form className="tm-team-create-card" ref={formRef} noValidate onSubmit={create}>
        {(error || Object.values(errors).some(Boolean)) && <div className="tm-team-create-error" role="alert">{error || 'Проверьте выделенные поля'}</div>}
        <fieldset className="tm-team-create-controls" disabled={saving}>
          <div className="tm-team-create-field"><label htmlFor={`${prefix}-stream`}>Поток *</label>
            <SelectBox id={`${prefix}-stream`} name="streamId" value={form.streamId} onChange={change} required aria-invalid={Boolean(errors.streamId)} aria-describedby={hintId('streamId')}>
              <option value="">Выберите поток</option>{streams.map(stream => <option key={stream.id} value={stream.id}>{stream.name}</option>)}
            </SelectBox><p id={hintId('streamId')} className={errors.streamId ? 'is-error' : ''}>{errors.streamId || (admin ? 'Рынки и лимит встреч берутся из потока' : 'Только активные потоки, доступные вам')}</p>
          </div>
          <div className="tm-team-create-field"><label htmlFor={`${prefix}-name`}>Название команды *</label>
            <input id={`${prefix}-name`} name="name" value={form.name} onChange={change} required placeholder="Например: Нейросканер" aria-invalid={Boolean(errors.name)} aria-describedby={errors.name ? hintId('name') : undefined} />
            {errors.name && <p className="is-error" id={hintId('name')}>{errors.name}</p>}
          </div>
          <div className="tm-team-create-field"><label htmlFor={`${prefix}-tracker`}>Трекер{admin && ' *'}</label>
            {admin ? <div className="tm-team-create-tracker" ref={trackerRef}>
              <input id={`${prefix}-tracker`} name="tracker" role="combobox" autoComplete="off" value={form.tracker}
                onChange={event => { change(event); setActiveTracker(0); setTrackerOpen(true); }}
                onClick={() => { setActiveTracker(0); setTrackerOpen(true); }} onKeyDown={trackerKeyDown}
                onBlur={() => setTrackerOpen(false)} placeholder="Выберите трекера или найдите по имени / логину"
                aria-autocomplete="list" aria-expanded={trackerOpen} aria-controls={trackerOpen ? `${prefix}-trackers` : undefined}
                aria-activedescendant={trackerOpen && matchingTrackers[activeTracker] ? `${prefix}-tracker-option-${activeTracker}` : undefined}
                aria-invalid={Boolean(errors.tracker)} aria-describedby={hintId('tracker')} />
              <ChevronIcon expanded={trackerOpen} className="tm-team-create-tracker-chevron" />
              {trackerOpen && <div className="tm-team-create-tracker-menu" id={`${prefix}-trackers`} role="listbox" aria-label="Трекеры">
                {matchingTrackers.length ? matchingTrackers.map((tracker, index) => <div key={tracker.username}
                  id={`${prefix}-tracker-option-${index}`} role="option" aria-selected={selectedTracker?.username === tracker.username}
                  className={`tm-team-create-tracker-option${index === activeTracker ? ' is-active' : ''}`}
                  onMouseDown={event => event.preventDefault()} onPointerMove={() => setActiveTracker(index)} onClick={() => chooseTracker(tracker)}>
                  <span>{tracker.fullName || tracker.username}</span><small>@{tracker.username}</small>
                </div>) : <p role="status">Трекеры не найдены</p>}
              </div>}
            </div>
              : <input id={`${prefix}-tracker`} value={`Вы — ${currentUser.fullName || currentUser.username}`} readOnly />}
            <p id={hintId('tracker')} className={errors.tracker ? 'is-error' : ''}>{errors.tracker || (admin ? 'В списке только подтверждённые активные трекеры' : 'Сменить трекера может администратор')}</p>
          </div>
          <fieldset className="tm-team-create-markets"><legend>Рынки НТИ *</legend>
            <details ref={marketRef}><summary aria-describedby={hintId('markets')} aria-invalid={Boolean(errors.markets)}>
              {markets.length ? allowedMarkets.filter(market => markets.includes(market.id)).map(market => market.displayName || market.name).join(', ') : 'Выберите рынки'}</summary>
              <div className="tm-team-create-market-options">{!selectedStream ? <p>Сначала выберите поток</p>
                : !allowedMarkets.length ? <p>У потока пока нет рынков НТИ</p>
                : allowedMarkets.map(market => <label key={market.id}><input type="checkbox" checked={markets.includes(market.id)} onChange={() => toggleMarket(market)} />{market.displayName || market.name}</label>)}</div>
            </details><p id={hintId('markets')} className={errors.markets ? 'is-error' : ''}>{errors.markets || 'До 3 рынков из списка потока'}</p>
          </fieldset>
          <div className="tm-team-create-field"><label htmlFor={`${prefix}-trl`}>Уровень TRL *</label>
            <SelectBox id={`${prefix}-trl`} name="readinessLevel" value={form.readinessLevel} onChange={change} required aria-invalid={Boolean(errors.readinessLevel)} aria-describedby={errors.readinessLevel ? hintId('readinessLevel') : undefined}>
              <option value="">Выберите</option>{trlLevels.map(level => <option key={level}>{level}</option>)}
            </SelectBox>{errors.readinessLevel && <p id={hintId('readinessLevel')} className="is-error">{errors.readinessLevel}</p>}
          </div>
          <div className="tm-team-create-field"><label htmlFor={`${prefix}-room`}>Ссылка на комнату для встреч *</label>
            <input id={`${prefix}-room`} type="url" name="meetingRoomLink" value={form.meetingRoomLink} onChange={change} required placeholder="https://telemost.yandex.ru/…" aria-invalid={Boolean(errors.meetingRoomLink)} aria-describedby={hintId('meetingRoomLink')} />
            <p id={hintId('meetingRoomLink')} className={errors.meetingRoomLink ? 'is-error' : ''}>{errors.meetingRoomLink || 'Трекер откроет её кнопкой «Подключиться»'}</p>
          </div>
          <div className="tm-team-create-field"><label htmlFor={`${prefix}-description`}>Описание</label>
            <textarea id={`${prefix}-description`} name="description" value={form.description} onChange={change} placeholder="Чем занимается команда, сколько человек" rows={4} />
          </div>
        </fieldset>
        <div className="tm-team-create-actions"><button className="tm-team-create-button tm-team-create-button-primary" type="submit" disabled={saving || !streams.length}>{saving ? 'Создаём…' : 'Создать команду'}</button>
          <button className="tm-team-create-button" type="button" disabled={saving} onClick={() => navigate(back, { state: location.state?.returnState })}>Отмена</button></div>
      </form>}
  </div></AppShell>;
}
