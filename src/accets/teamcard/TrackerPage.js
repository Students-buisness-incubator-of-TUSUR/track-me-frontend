import SelectBox from '../select-box/select-box';
import { useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import AppShell from '../app-shell/AppShell';
import { StatusLabel } from '../app-shell/TrackerIcon';
import { useGetUserInfo } from '../../services/util';
import { fetchStreams, fetchTrackers } from '../../services/requests';
import { withTrackerNames } from '../../services/team-tracker-names';
import { withLastMeetingStatus } from '../../services/last-meeting-status';
import { backendURLBackend, backendURLMeeting } from '../../services/constants';
import { getCsrfConfigForFetch } from '../../utils/csrf-utils';
import { getPrimaryRole } from '../../utils/user-role';
import { orderTrackerTeams, paginateTrackerTeams } from './trackerTeamOrder';
import { getStreamStatus, getStreamLifecycle } from '../stream-page/stream-status';
import './TrackerPage.css';
import { readAllPages } from '../../services/read-all-pages';
import usePaginationScroll from '../hooks/usePaginationScroll';
import OrganizationWorkspaceContext, { useWorkspaceRole } from '../organizations/OrganizationWorkspaceContext';
import { workspaceFetch as fetch } from '../../services/organization-workspace-fetch';

const statuses = { OK: 'Всё хорошо', WITH_ISSUES: 'Есть проблемы', MANY_ISSUES: 'Серьёзные проблемы' };
const streamsPerPage = 3;
const meetingBatchSize = 18;
const todayKey = () => {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
};
const shortDate = value => value ? new Date(`${String(value).slice(0, 10)}T12:00:00`).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
const readSession = key => { try { return JSON.parse(sessionStorage.getItem(key)) || {}; } catch { return {}; } };

async function catalog(request) {
  return readAllPages(request);
}

export function teamFilters({ query, stream, tracker, mine, username, admin, completed, markets, trls, years, today }) {
  const filters = [];
  if (query.trim()) filters.push({ fieldName: 'name', type: 'LIKE', value: query.trim() });
  if (stream) filters.push({ fieldName: 'streams.name', type: 'EQ', value: stream });
  let targetUser = username;
  if (admin) targetUser = tracker || (mine ? username : '');
  if (targetUser) filters.push({ fieldName: 'username', type: 'EQ', value: targetUser });
  if (!completed) {
    filters.push({ fieldName: 'streams.endDate', type: 'GTE', value: today });
  }
  if (markets.length) filters.push({ fieldName: 'ntiMarkets.name', type: 'IN', values: markets });
  if (trls.length) filters.push({ fieldName: 'readinessLevel', type: 'IN', values: trls });
  if (years.length) filters.push({ fieldName: 'streams.year', type: 'IN', values: years });
  return filters;
}

async function meetingSummary(card, signal) {
  const meetings = await readAllPages(page => {
    const params = new URLSearchParams({ teamCardId: card.id, page, size: 100, sort: 'startDate,asc' });
    return fetch(`${backendURLMeeting}/api/v1/meetings?${params}`, { credentials: 'include', signal });
  });
  const upcoming = meetings.filter(meeting => meeting.status === 'SCHEDULED' && new Date(meeting.startDate) > new Date())
    .sort((a, b) => new Date(a.startDate) - new Date(b.startDate));
  const [team] = withLastMeetingStatus([card], meetings.map(meeting => ({ ...meeting, teamId: card.id })));
  return { next: upcoming[0]?.startDate ?? null, status: team.status };
}

function teamHeading(selectedTracker, admin) {
  if (selectedTracker) return 'Команды трекера';
  return admin ? 'Команды' : 'Мои команды';
}

function teamStatus(card) {
  return statuses[card.status] || 'Нет статуса';
}

async function loadTrackerNames(cards, trackers, isActive, onNames) {
  try {
    const namedCards = await withTrackerNames(cards, trackers);
    if (isActive()) onNames(namedCards);
  } catch { /* Missing names must not hide an already loaded team list. */ }
}

function nextMeetingLabel(date) {
  if (date === undefined) return '—';
  if (date === null) return 'Не запланирована';
  return new Date(date).toLocaleString('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}

async function loadNextMeetings(list, signal, isActive, onBatch, offset = 0) {
  if (!isActive() || offset >= list.length) return;
  const batch = list.slice(offset, offset + meetingBatchSize);
  const dates = await Promise.allSettled(batch.map(card => meetingSummary(card, signal)));
  if (!isActive()) return;
  onBatch(Object.fromEntries(dates.flatMap((result, index) =>
    result.status === 'fulfilled' ? [[batch[index].id, result.value]] : [])));
  return loadNextMeetings(list, signal, isActive, onBatch, offset + meetingBatchSize);
}

export default function TrackerPage() {
  const user = useGetUserInfo();
  const workspace = useContext(OrganizationWorkspaceContext);
  const role = useWorkspaceRole(getPrimaryRole(user?.roles));
  const username = user?.username || '';
  const admin = ['ADMIN', 'SUPER_ADMIN'].includes(role);
  const location = useLocation();
  const [params, setParams] = useSearchParams();
  const [cards, setCards] = useState([]);
  const [streams, setStreams] = useState([]);
  const [trackers, setTrackers] = useState([]);
  const [catalogError, setCatalogError] = useState(false);
  const [catalogAttempt, setCatalogAttempt] = useState(0);
  const [catalogLoaded, setCatalogLoaded] = useState(false);
  const cardCache = useRef(null);
  const [loading, setLoading] = useState(true);
  const [loadedPage, setLoadedPage] = useState(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [totalElements, setTotalElements] = useState(null);
  const [summaries, setSummaries] = useState({});
  const [collapsed, setCollapsed] = useState(() => readSession('trackme.teamGroups.collapsed'));
  const [expanded, setExpanded] = useState(() => {
    const saved = readSession('trackerPageState');
    return saved.path === location.pathname + location.search ? saved.expanded || {} : {};
  });
  const query = params.get('q') || '';
  const status = params.get('status') || '';
  const selectedTracker = admin ? params.get('username') || '' : '';
  const mine = params.get('mine') === '1';
  const completed = params.get('completed') === '1';
  const passive = params.get('passive') === '1';
  const markets = params.getAll('market');
  const trls = params.getAll('trl');
  const years = params.getAll('year');
  const pageValue = Number(params.get('page') || 0);
  const page = Number.isInteger(pageValue) && pageValue >= 0 ? pageValue : 0;
  const listStart = usePaginationScroll(page, !loading && !error && loadedPage === page);
  const legacyStream = !workspace && location.pathname === '/team-cards' && !selectedTracker ? localStorage.getItem('streamId') || '' : '';
  const selectedStream = params.get('stream') === 'all' ? '' : params.get('stream') || legacyStream;
  let orderMode = 'personal';
  if (admin && !selectedTracker && !mine) orderMode = 'all';
  if (selectedStream) orderMode = 'stream';
  const streamName = streams.find(stream => String(stream.id) === selectedStream)?.name || '';
  const filters = JSON.stringify(teamFilters({ query, stream: streamName, tracker: selectedTracker, mine, username, admin,
    completed, passive, markets, trls, years, today: todayKey() }));
  const marketOptions = [...new Map(streams.flatMap(stream => (stream.ntiMarkets || []).map(market => [market.name, market]))).values()];
  const yearOptions = [...new Set(streams.map(stream => stream.startDate?.slice(0, 4)).filter(Boolean))].sort((a, b) => b.localeCompare(a));
  const activeFilters = Boolean(query || status || selectedStream || selectedTracker || mine || completed || passive || markets.length || trls.length || years.length);
  const groups = useMemo(() => {
    const ordered = orderTrackerTeams(cards, streams, todayKey(), { mode: orderMode, streamId: selectedStream }).cards;
    const result = new Map();
    for (const card of ordered) {
      const key = card._streamKey || 'unassigned';
      const stream = card._primaryStream || {};
      const full = { ...streams.find(item => String(item.id || item.name) === key), ...stream };
      if (!result.has(key)) result.set(key, { key, stream: full, cards: [] });
      result.get(key).cards.push(card);
    }
    return [...result.values()];
  }, [cards, streams, orderMode, selectedStream]);

  useEffect(() => {
    let active = true;
    setCatalogError(false);
    setCatalogLoaded(false);
    if (!role) return;
    Promise.all([
      catalog(page => fetchStreams({ page, size: 100, admin, sort: ['startDate,desc', 'name,asc'] })),
      admin ? catalog(page => fetchTrackers({ page, size: 100, sort: ['fullName,asc'], filters: [] })) : Promise.resolve([]),
    ]).then(([streamData, trackerData]) => {
      if (active) { setStreams(streamData); setTrackers(trackerData); }
    }).catch(() => { if (active) setCatalogError(true); })
      .finally(() => { if (active) setCatalogLoaded(true); });
    return () => { active = false; };
  }, [role, admin, catalogAttempt]);

  useEffect(() => {
    if (!role || !username) return;
    if (!catalogLoaded) return;
    if (selectedStream && !streamName) { setError('Не удалось найти выбранный поток. Сбросьте фильтр или повторите загрузку потоков.'); setLoading(false); return; }
    let active = true;
    const controller = new AbortController();
    setLoading(true);
    setError('');
    setSummaries({});
    const cacheKey = JSON.stringify([admin, username, filters, attempt]);
    // ponytail: the backend allowlist has no passive filter. Read all matching pages before
    // client-side passive filtering and whole-stream pagination; replace this join when server filtering is added.
    const requestCards = cardCache.current?.key === cacheKey ? Promise.resolve(cardCache.current.items)
      : readAllPages(serverPage => {
        const query = new URLSearchParams({ page: serverPage, size: 100 });
        ['enabled,desc', 'streams.startDate,desc', 'averageGrade,desc', 'name,asc'].forEach(sort => query.append('sort', sort));
        return fetch(`${backendURLBackend}/api/v1/${admin ? 'admin/' : ''}team-cards?${query}`, {
          method: 'POST', headers: { 'Content-Type': 'application/json', ...getCsrfConfigForFetch() },
          credentials: 'include', body: JSON.stringify({ filters: JSON.parse(filters) }), signal: controller.signal,
        });
      });
    requestCards.then(async items => {
      if (!active) return;
      if (cardCache.current?.key !== cacheKey) cardCache.current = { key: cacheKey, items, history: {} };
      const candidates = withLastMeetingStatus([...new Map(items.map(card => [card.id, card])).values()].filter(card => passive || !card.passive));
      // The server filters by the last edited report, not necessarily the latest meeting.
      const { history } = cardCache.current;
      // A scheduled meeting may have started since this page's history was cached.
      Object.keys(history).forEach(id => {
        if (history[id].next && new Date(history[id].next) <= new Date()) delete history[id];
      });
      const missing = card => !Object.hasOwn(history, card.id);
      if (status) {
        await loadNextMeetings(candidates.filter(missing), controller.signal, () => active, batch => Object.assign(history, batch));
        if (!active) return;
        if (candidates.some(missing)) throw new Error('Не удалось загрузить встречи для фильтра по статусу. Повторите попытку.');
      }
      setSummaries({ ...history });
      const available = status ? candidates.filter(card => history[card.id].status === status) : candidates;
      const streamPages = paginateTrackerTeams(available, streams, todayKey(), streamsPerPage, { mode: orderMode, streamId: selectedStream });
      const pages = streamPages.length;
      if (page >= pages) {
        setParams(previous => {
          const next = new URLSearchParams(previous);
          next.set('page', String(pages - 1));
          return next;
        }, { replace: true });
        return;
      }
      const list = streamPages[page];
      setCards(list);
      if (admin) void loadTrackerNames(list, trackers, () => active, setCards);
      setLoadedPage(page);
      setTotalPages(pages);
      setTotalElements(available.length);
      setLoading(false);
      // ponytail: a large stream stays on one page; read at most 18 histories in parallel
      // until the team-list DTO exposes nextMeeting.
      if (!status) await loadNextMeetings(list.filter(missing), controller.signal, () => active, batch => {
        Object.assign(history, batch);
        setSummaries(previous => ({ ...previous, ...batch }));
      });
    }).catch(error_ => { if (active) { setError(error_.message || 'Не удалось загрузить команды'); setLoading(false); } });
    return () => { active = false; controller.abort(); };
  }, [role, username, admin, page, filters, attempt, setParams, passive, selectedStream, streamName, catalogLoaded, streams, orderMode, trackers, status]);

  useEffect(() => {
    function refresh() { if (document.visibilityState === 'visible') setAttempt(value => value + 1); }
    document.addEventListener('visibilitychange', refresh);
    return () => document.removeEventListener('visibilitychange', refresh);
  }, []);

  useEffect(() => {
    if (loading || loadedPage !== page) return;
    const saved = readSession('trackerPageState');
    if (saved.page !== page || (saved.path && saved.path !== location.pathname + location.search)) return;
    const element = saved.cardId ? document.getElementById(`team-${saved.cardId}`) : null;
    if (element) {
      element.scrollIntoView?.({ block: 'center' });
      sessionStorage.removeItem('trackerPageState');
    }
  }, [loading, loadedPage, cards, page, location.pathname, location.search]);

  function update(name, value, multiple = false) {
    setParams(previous => {
      const next = new URLSearchParams(previous);
      if (multiple) {
        const values = next.getAll(name);
        next.delete(name);
        (values.includes(value) ? values.filter(item => item !== value) : [...values, value]).forEach(item => next.append(name, item));
      } else if (value) next.set(name, value); else next.delete(name);
      if (name !== 'page') next.delete('page');
      return next;
    }, { replace: true });
  }

  function reset() {
    setParams(selectedTracker ? { username: selectedTracker } : {}, { replace: true });
  }

  function remember(card) {
    try { sessionStorage.setItem('trackerPageState', JSON.stringify({ page, scrollY: window.scrollY, cardId: card.id, path: location.pathname + location.search, expanded })); } catch { /* Browser storage is optional. */ }
  }

  function toggleGroup(key) {
    const next = { ...collapsed, [key]: !collapsed[key] };
    setCollapsed(next);
    try { sessionStorage.setItem('trackme.teamGroups.collapsed', JSON.stringify(next)); } catch { /* Browser storage is optional. */ }
  }

  function toggleExpanded(key) {
    setExpanded(previous => ({ ...previous, [key]: !previous[key] }));
  }

  function renderTeamCount() {
    if (loading) return 'Загружаем команды…';
    if (totalElements == null) return `На странице: ${cards.length}`;
    return `Всего команд: ${totalElements}`;
  }

  function renderTeams() {
    if (loading) return <output className="tm-admin-teams-empty">Загрузка команд…</output>;
    if (error) return <div className="tm-admin-teams-empty" role="alert"><h2>Не получилось загрузить команды</h2><p>{error}</p>
        <button className="tm-admin-teams-button tm-admin-teams-primary" type="button" onClick={() => setAttempt(value => value + 1)}>Повторить</button></div>;
    if (!cards.length) return <div className="tm-admin-teams-empty"><h2>{activeFilters ? 'Ничего не найдено' : 'Пока нет команд'}</h2><p>{activeFilters ? 'Измените условия поиска или сбросьте фильтры.' : 'Создайте команду, чтобы начать работу.'}</p></div>;
    return <div className="tm-admin-team-groups">{groups.map(group => {
          const shown = expanded[group.key] ? group.cards : group.cards.slice(0, 5);
          const lifecycle = getStreamLifecycle(group.stream);
          const finished = lifecycle.key === 'completed';
          return <section className="tm-admin-team-group" key={group.key}>
            <h2><button type="button" aria-expanded={!collapsed[group.key]} aria-controls={`teams-${group.key}`} onClick={() => toggleGroup(group.key)}>
              <span><strong>{group.stream.name || 'Без потока'}</strong><small>Команд на странице: {group.cards.length}
                {group.stream.startDate && ` · ${shortDate(group.stream.startDate)} – ${shortDate(group.stream.endDate)}`}{lifecycle.key !== 'active' && ` · ${lifecycle.label}`}</small></span>
              <span aria-hidden="true">{collapsed[group.key] ? '+' : '−'}</span></button></h2>
            {!collapsed[group.key] && <div id={`teams-${group.key}`}>
              <table className={`tm-admin-team-table${admin ? ' tm-admin-team-table-with-tracker' : ''}`} id={`teams-table-${group.key}`}><caption className="tm-admin-teams-sr">Команды потока {group.stream.name || 'Без потока'}</caption>
                <colgroup><col className="tm-admin-team-col-name" />{admin && <col className="tm-admin-team-col-tracker" />}<col className="tm-admin-team-col-status" /><col className="tm-admin-team-col-grade" /><col className="tm-admin-team-col-meetings" /><col className="tm-admin-team-col-next" /><col className="tm-admin-team-col-actions" /></colgroup>
                <thead><tr><th scope="col">Команда</th>{admin && <th scope="col">Трекер</th>}<th scope="col">Статус последней встречи</th><th scope="col">Оценка</th><th scope="col">Встречи</th><th className="tm-admin-team-next" scope="col">Следующая встреча</th><th scope="col"><span className="tm-admin-teams-sr">Действия</span></th></tr></thead>
                <tbody>{shown.map(card => {
                  const state = { from: location.pathname + location.search + location.hash, returnState: location.state, page, returnCardId: card.id };
                  const summary = summaries[card.id];
                  const date = summary?.next;
                  const latest = summary || card;
                  const canEdit = role === 'SUPER_ADMIN' || (!finished && (admin || (!card.passive && card.enabled !== false)));
                  const editParams = new URLSearchParams();
                  if (card.userId) editParams.set('userId', card.userId);
                  const editQuery = editParams.size ? '?' + editParams : '';
                  return <tr key={card.id} id={`team-${card.id}`} data-card-id={card.id}>
                    <th scope="row"><Link to={`/teamcard/${card.id}`} state={state} onClick={() => remember(card)}>{card.name}</Link>
                      {card.passive && <StatusLabel status="PASSIVE" className="tm-team-lifecycle">Отчислена</StatusLabel>}
                    </th>
                    {admin && <td data-label="Трекер">{card.username ? <Link to={`/profile/${encodeURIComponent(card.username)}`}>{card.trackerFullName || 'Имя не указано'}</Link> : '—'}</td>}
                    <td data-label="Статус последней встречи"><StatusLabel status={latest.status} className={`tm-admin-team-status tm-admin-team-status-${latest.status}`}>{teamStatus(latest)}</StatusLabel></td>
                    <td data-label="Оценка">{card.averageGrade == null || !Number.isFinite(Number(card.averageGrade)) ? '—' : Number(card.averageGrade).toLocaleString('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                    <td data-label="Встречи">{card.meetingsCompletedCount ?? '—'}{group.stream.meetingsCount ? ` из ${group.stream.meetingsCount}` : ''}</td>
                    <td className="tm-admin-team-next" data-label="Следующая встреча">{nextMeetingLabel(date)}</td>
                    <td className="tm-admin-team-actions">{canEdit && <Link to={`/teamcard/${card.id}/edit${editQuery}`} state={{ ...state, streamId: group.stream.id }} onClick={() => remember(card)} aria-label={`Редактировать команду ${card.name}`}>Редактировать</Link>}</td>
                  </tr>;
                })}</tbody>
              </table>
              {group.cards.length > 5 && <button className="tm-admin-teams-show-more" type="button" aria-expanded={Boolean(expanded[group.key])} aria-controls={`teams-table-${group.key}`} onClick={() => toggleExpanded(group.key)}>{expanded[group.key] ? 'Свернуть до 5 команд' : `Показать ещё ${group.cards.length - 5} команд`}</button>}
            </div>}
          </section>;
        })}</div>;
  }

  return <AppShell role={role}><div className="tm-admin-teams tm-pagination-start" ref={listStart}>
    <div className="tm-admin-teams-heading"><div><h1>{teamHeading(selectedTracker, admin)}</h1>
      <p>{renderTeamCount()}</p></div>
      <Link className="tm-admin-teams-button tm-admin-teams-primary" to={selectedStream ? `/teamcard/create?streamId=${encodeURIComponent(selectedStream)}` : '/teamcard/create'} state={{ from: location.pathname + location.search + location.hash, returnState: location.state, page }}>Создать команду</Link></div>
    <div className="tm-admin-teams-toolbar">
      <label className="tm-admin-teams-search"><span className="tm-admin-teams-sr">Поиск команды</span><input type="search" placeholder="Поиск по команде" value={query} onChange={event => update('q', event.target.value)} /></label>
      <label>Поток<SelectBox value={selectedStream} onChange={event => update('stream', event.target.value || 'all')}>
        <option value="">Все потоки</option>{streams.map(stream => <option key={stream.id} value={stream.id} data-active={stream.active !== false && getStreamStatus(stream.startDate, stream.endDate).key === 'active' ? 'true' : undefined}>{stream.name}</option>)}
      </SelectBox></label>
      <label>Статус последней встречи<SelectBox value={status} onChange={event => update('status', event.target.value)}>
        <option value="">Все статусы</option>{Object.entries(statuses).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
      </SelectBox></label>
      <details className="tm-admin-teams-filters"><summary>Фильтры</summary><div className="tm-admin-teams-filter-body">
        {admin && <label>Трекер<SelectBox value={selectedTracker} onChange={event => update('username', event.target.value)}>
          <option value="">Все трекеры</option>{selectedTracker && !trackers.some(tracker => tracker.username === selectedTracker) && <option value={selectedTracker}>{selectedTracker}</option>}
          {trackers.map(tracker => <option key={tracker.username} value={tracker.username}>{tracker.fullName || tracker.username}</option>)}
        </SelectBox></label>}
        <fieldset><legend>Рынки НТИ</legend>{marketOptions.map(market => <label key={market.name}><input type="checkbox" checked={markets.includes(market.name)} onChange={() => update('market', market.name, true)} />{market.displayName || market.name}</label>)}</fieldset>
        <fieldset><legend>TRL</legend>{['0-2', '3-5', '6-8', '9-10'].map(level => <label key={level}><input type="checkbox" checked={trls.includes(level)} onChange={() => update('trl', level, true)} />{level}</label>)}</fieldset>
        <fieldset><legend>Год потока</legend>{yearOptions.map(year => <label key={year}><input type="checkbox" checked={years.includes(year)} onChange={() => update('year', year, true)} />{year}</label>)}</fieldset>
        <button className="tm-admin-teams-button" type="button" onClick={reset}>Сбросить</button>
      </div></details>
    </div>
    <div className="tm-admin-teams-switches">
      <label><input type="checkbox" checked={completed} onChange={event => update('completed', event.target.checked ? '1' : '')} />Показывать завершённые потоки</label>
      <label><input type="checkbox" checked={passive} onChange={event => update('passive', event.target.checked ? '1' : '')} />Показывать отчисленные команды</label>
      {admin && !selectedTracker && <label><input type="checkbox" checked={mine} onChange={event => update('mine', event.target.checked ? '1' : '')} />Только где я трекер</label>}
    </div>
    {catalogError && <p className="tm-admin-teams-filter-error" role="alert">Не удалось загрузить фильтры <button type="button" onClick={() => setCatalogAttempt(value => value + 1)}>Повторить</button></p>}
    {activeFilters && <div className="tm-admin-teams-chips">
      {query && <button type="button" onClick={() => update('q', '')}>Поиск: {query} ×</button>}
      {status && <button type="button" onClick={() => update('status', '')}>{statuses[status] || status} ×</button>}
      {[...markets.map(value => ['market', value]), ...trls.map(value => ['trl', value]), ...years.map(value => ['year', value])].map(([key, value]) => <button key={key + value} type="button" onClick={() => update(key, value, true)}>{value} ×</button>)}
      <button type="button" onClick={reset}>Сбросить фильтры</button>
    </div>}
    {renderTeams()}
    {totalPages > 1 && !loading && !error && <nav className="tm-admin-teams-pagination" aria-label="Страницы команд">
      <button className="tm-admin-teams-button" type="button" disabled={page === 0} onClick={() => update('page', String(page - 1))}>Назад</button>
      <span>Страница {page + 1} из {totalPages}</span>
      <button className="tm-admin-teams-button" type="button" disabled={page + 1 >= totalPages} onClick={() => update('page', String(page + 1))}>Далее</button>
    </nav>}
  </div></AppShell>;
}
