import SelectBox from '../select-box/select-box';
import { useContext, useEffect, useRef, useState } from 'react';
import OrganizationWorkspaceContext from '../organizations/OrganizationWorkspaceContext';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { useTeamEntryState } from '../../utils/team-navigation';
import AppShell from '../app-shell/AppShell';
import { StatusLabel } from '../app-shell/TrackerIcon';
import { fetchMeetingReport, fetchStreams, fetchTeams } from '../../services/requests';
import { withLastMeetingStatus } from '../../services/last-meeting-status';
import { withTrackerNames } from '../../services/team-tracker-names';
import { selectedWorkspaceOrganization } from '../../services/organization-workspace-fetch';
import { backendURLBackend } from '../../services/constants';
import { canAssignTeam, getStreamLifecycle } from '../stream-page/stream-status';
import { ChevronIcon } from '../app-shell/ControlIcons';
import StreamPlaceholder from '../stream-page/Заглушка для потока в TrackMe.png';
import './AdminStreamsPage.css';
import StreamSettings from './StreamSettings';
import MeetingReportPage from '../meeting-report-page/MeetingReportPage';
import ReportPage from '../report-page/ReportPage';
import { compareTeamCards } from '../teamcard/trackerTeamOrder';
import { readAllPages } from '../../services/read-all-pages';

export async function loadAdminStreams() {
  // ponytail: loading the paginated stream/team lists once fits current organization sizes;
  // replace team aggregation with a server summary when these lists become large.
  const [streams, teams] = await Promise.allSettled([
    readAllPages(page => fetchStreams({ admin: true, page, size: 100, sort: ['startDate,desc', 'name,asc'] })),
    readAllPages(page => fetchTeams({ admin: true, page, size: 100, filters: [] })),
  ]);
  if (streams.status === 'rejected') throw streams.reason;
  return { streams: streams.value, teams: teams.status === 'fulfilled' ? teams.value : null };
}

export function summarizeStream(stream, allTeams) {
  if (!allTeams) return null;
  const teams = allTeams.filter(team => team.streams?.some(item => item.id === stream.id));
  const trackers = new Set(teams.map(team => team.username).filter(Boolean));
  const completed = teams.every(team => Number.isFinite(team.meetingsCompletedCount))
    ? teams.reduce((sum, team) => sum + team.meetingsCompletedCount, 0) : null;
  const graded = teams.filter(team => team.averageGrade != null && Number.isFinite(Number(team.averageGrade)));
  return {
    teams: teams.length,
    trackers: trackers.size,
    completed,
    serious: teams.filter(team => team.status === 'MANY_ISSUES' && !team.passive).length,
    average: graded.length ? graded.reduce((sum, team) => sum + Number(team.averageGrade), 0) / graded.length : null,
  };
}

export function streamIsFinished(stream, now = new Date()) {
  return getStreamLifecycle(stream, now).key === 'completed';
}

export function filterAdminStreams(streams, teams, params) {
  const query = (params.get('q') || '').trim().toLocaleLowerCase('ru');
  const years = params.getAll('year');
  const markets = params.getAll('market');
  const trls = params.getAll('trl');
  if (trls.length && !teams) return null;
  return streams.filter(stream => (!query || stream.name?.toLocaleLowerCase('ru').includes(query)) &&
    (!years.length || years.includes(String(stream.startDate || '').slice(0, 4))) &&
    (!markets.length || stream.ntiMarkets?.some(market => markets.includes(market.name))) &&
    (!trls.length || teams.some(team => trls.includes(team.readinessLevel) && team.streams?.some(item => String(item.id) === String(stream.id)))));
}

function dates(stream) {
  const format = date => date ? new Date(`${String(date).slice(0, 10)}T12:00:00`).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short', year: 'numeric' }) : 'Не указано';
  return `${format(stream.startDate)} – ${format(stream.endDate)}`;
}

function rememberStream(stream) {
  if (selectedWorkspaceOrganization()) return;
  localStorage.setItem('streamName', stream.name);
  localStorage.setItem('streamId', stream.id);
  localStorage.setItem('streamSDate', stream.startDate || '');
  localStorage.setItem('streamEDate', stream.endDate || '');
}

function StreamCard({ stream, summary, planned }) {
  const [imageFailed, setImageFailed] = useState(false);
  return <Link className="tm-stream-card" to={`/streams/${stream.id}`} onClick={() => rememberStream(stream)} aria-label={`Открыть поток ${stream.name}`}>
    <div className="tm-stream-cover">
      {imageFailed ? <img className="tm-stream-cover-placeholder" src={StreamPlaceholder} alt="" />
        : <img src={`${backendURLBackend}/api/v1/streams/${encodeURIComponent(stream.id)}/image`} onError={() => setImageFailed(true)} alt="" loading="lazy" />}
    </div>
    <div className="tm-stream-card-body">
      {planned && <span className="tm-stream-planned">Планируется</span>}
      <h3>{stream.name}</h3><p className="tm-stream-dates">{dates(stream)}</p>
      <div className="tm-stream-markets">{stream.ntiMarkets?.map(market => <span key={market.id || market.name}>{market.displayName || market.name}</span>)}</div>
      <div className="tm-stream-figures">
        {summary ? <>
          <p>Команд: {summary.teams} · Трекеров: {summary.trackers}</p>
          <p>{summary.completed == null ? `Встреч на команду: ${stream.meetingsCount ?? '—'}` : `Встречи: ${summary.completed}`}</p>
          {summary.serious > 0 && <p className="tm-stream-attention">Серьёзные проблемы: {summary.serious}</p>}
        </> : <p className="tm-stream-dates">Показатели временно недоступны</p>}
      </div>
    </div>
  </Link>;
}

function StreamGroup({ streams, teams, planned = false }) {
  const [expanded, setExpanded] = useState(!planned);
  if (!streams.length) return null;
  const id = planned ? 'tm-planned-streams' : 'tm-active-streams';
  return <section aria-labelledby={id}>
    <h2 className="tm-stream-section-title" id={id}>
      <button type="button" aria-expanded={expanded} aria-controls={id + '-grid'} onClick={() => setExpanded(value => !value)}>
        {planned ? 'Планируемые' : 'Активные'} · {streams.length}<ChevronIcon expanded={expanded} />
      </button>
    </h2>
    <div id={id + '-grid'} hidden={!expanded}>
      {expanded && <div className="tm-stream-grid">{streams.map(stream =>
        <StreamCard key={stream.id} stream={stream} planned={planned} summary={summarizeStream(stream, teams)} />)}</div>}
    </div>
  </section>;
}

export default function AdminStreamsPage({ role = 'ADMIN' }) {
  const workspace = useContext(OrganizationWorkspaceContext);
  const teamNavigation = useTeamEntryState();
  const [params, setParams] = useSearchParams();
  const [data, setData] = useState({ streams: [], teams: null });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(false);
    loadAdminStreams().then(result => { if (active) setData(result); })
      .catch(() => { if (active) setError(true); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [attempt]);
  const filtered = filterAdminStreams(data.streams, data.teams, params);
  const groups = { planned: [], active: [], completed: [] };
  const now = new Date();
  for (const stream of filtered || []) groups[getStreamLifecycle(stream, now).key].push(stream);
  const completedStreams = groups.completed;
  const years = [...new Set(data.streams.map(stream => String(stream.startDate || '').slice(0, 4)).filter(Boolean))].sort((a, b) => b.localeCompare(a));
  const markets = [...new Map(data.streams.flatMap(stream => (stream.ntiMarkets || []).map(market => [market.name, market]))).values()];
  const hasFilters = ['q', 'year', 'market', 'trl'].some(key => params.has(key));
  function updateFilter(key, value, multiple = false) {
    setParams(previous => {
      const next = new URLSearchParams(previous);
      if (multiple) {
        const values = next.getAll(key);
        next.delete(key);
        (values.includes(value) ? values.filter(item => item !== value) : [...values, value]).forEach(item => next.append(key, item));
      } else if (value) next.set(key, value); else next.delete(key);
      return next;
    }, { replace: true });
  }
  function resetFilters() {
    setParams(previous => { const next = new URLSearchParams(previous); ['q', 'year', 'market', 'trl'].forEach(key => next.delete(key)); return next; }, { replace: true });
  }

  function renderStreams() {
    if (loading) return <output className="tm-stream-grid" aria-label="Загрузка потоков">{[0, 1, 2].map(index => <div className="tm-stream-skeleton" key={index} />)}</output>;
    if (error) return <div className="tm-empty-state" role="alert"><h2>Не получилось загрузить потоки</h2><p>Проверьте соединение и попробуйте ещё раз.</p>
        <button type="button" className="tm-button tm-button-primary" onClick={() => setAttempt(value => value + 1)}>Повторить</button></div>;
    if (!data.streams.length) return <div className="tm-empty-state"><h2>Пока нет потоков</h2>{!workspace && <><p>Создайте первый поток, чтобы добавить команды и начать работу.</p>
        <Link className="tm-button tm-button-primary" to="/create-stream" state={teamNavigation}>Создать первый поток</Link></>}</div>;
    return <>
        {filtered === null && <div className="tm-stream-load-warning" role="alert">Не удалось применить фильтр TRL: данные команд не загрузились.<button type="button" onClick={() => setAttempt(value => value + 1)}>Повторить</button></div>}
        {filtered?.length === 0 && <div className="tm-empty-state"><h2>Ничего не найдено</h2><p>Измените поисковый запрос или фильтры.</p><button type="button" className="tm-button tm-button-secondary" onClick={resetFilters}>Сбросить фильтры</button></div>}
        {!data.teams && <output className="tm-stream-load-warning">Не удалось загрузить показатели команд.{' '}
          <button type="button" onClick={() => setAttempt(value => value + 1)}>Повторить</button></output>}
        <StreamGroup streams={groups.planned} teams={data.teams} planned />
        <StreamGroup streams={groups.active} teams={data.teams} />
        {completedStreams.length > 0 && <section className="tm-panel tm-completed-streams" aria-labelledby="tm-completed-streams">
          <h2 id="tm-completed-streams">Завершённые <span className="tm-stream-count">{completedStreams.length}</span></h2>
          <table className="tm-stream-table"><thead><tr><th scope="col">Поток</th><th scope="col">Даты</th><th scope="col">Команд</th><th scope="col">Средняя оценка</th><th scope="col"><span className="tm-sr-only">Действие</span></th></tr></thead>
            <tbody>{completedStreams.map(stream => {
              const summary = summarizeStream(stream, data.teams);
              return <tr key={stream.id}><th scope="row">{stream.name}</th><td data-label="Даты">{dates(stream)}</td>
                <td data-label="Команд">{summary?.teams ?? '—'}</td><td data-label="Средняя оценка">{summary?.average == null ? '—' : summary.average.toLocaleString('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                <td><Link className="tm-button tm-button-secondary" to={`/streams/${stream.id}`} onClick={() => rememberStream(stream)} aria-label={`Открыть поток ${stream.name}`}>Открыть</Link></td></tr>;
            })}</tbody></table>
        </section>}
      </>;
  }

  return <AppShell role={role}>
    <div className="tm-page-heading"><div><h1>Потоки</h1></div>
      {workspace ? <button className="tm-button tm-button-primary" type="button" disabled>Создать поток</button> : <Link className="tm-button tm-button-primary" to="/create-stream" state={teamNavigation}><span aria-hidden="true">＋</span> Создать поток</Link>}</div>
    <div className="tm-stream-list-filters"><label><span className="tm-sr-only">Поиск по потоку</span><input type="search" placeholder="Поиск" value={params.get('q') || ''} onChange={event => updateFilter('q', event.target.value)} /></label>
      <details><summary>Фильтры потоков</summary><div className="tm-stream-filter-panel">
        <fieldset><legend>Год потока</legend>{years.map(year => <label key={year}><input type="checkbox" checked={params.getAll('year').includes(year)} onChange={() => updateFilter('year', year, true)} />{year}</label>)}</fieldset>
        <fieldset><legend>Рынки НТИ</legend>{markets.map(market => <label key={market.name}><input type="checkbox" checked={params.getAll('market').includes(market.name)} onChange={() => updateFilter('market', market.name, true)} />{market.displayName || market.name}</label>)}</fieldset>
        <fieldset><legend>Уровень TRL</legend>{['0-2', '3-5', '6-8', '9-10'].map(level => <label key={level}><input type="checkbox" checked={params.getAll('trl').includes(level)} onChange={() => updateFilter('trl', level, true)} />{level}</label>)}</fieldset>
      </div></details>
      {hasFilters && <button type="button" className="tm-button tm-button-secondary" onClick={resetFilters}>Сбросить фильтры</button>}
    </div>
    {renderStreams()}
  </AppShell>;
}

const statusLabels = { OK: 'Всё хорошо', WITH_ISSUES: 'Есть проблемы', MANY_ISSUES: 'Серьёзные проблемы' };

export function AdminStreamPage({ role = 'ADMIN' }) {
  const teamNavigation = useTeamEntryState();
  const { streamId } = useParams();
  const [params] = useSearchParams();
  const [data, setData] = useState(null);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [query, setQuery] = useState('');
  const [tracker, setTracker] = useState('');
  const [status, setStatus] = useState('');
  const [visible, setVisible] = useState(5);
  const [showPassive, setShowPassive] = useState(false);
  const requestedTab = params.get('tab');
  const settings = requestedTab === 'settings';
  const previousSettings = useRef(settings);
  useEffect(() => {
    if (previousSettings.current && !settings) setAttempt(value => value + 1);
    previousSettings.current = settings;
  }, [settings]);
  useEffect(() => {
    let active = true;
    setData(null);
    setError(false);
    setVisible(5);
    setQuery('');
    setTracker('');
    setStatus('');
    setShowPassive(false);
    loadAdminStreams().then(result => {
      if (!active) return;
      const streamTeams = result.teams?.filter(team => team.streams?.some(item => item.id === streamId));
      let named = streamTeams;
      let meetings = [];
      function publish() {
        if (active) setData({ ...result, teams: named ? withLastMeetingStatus(named, meetings) : null });
      }
      publish();
      if (!streamTeams?.length) return;
      void withTrackerNames(streamTeams).then(rows => { named = rows; publish(); });
      void readAllPages(page => fetchMeetingReport({ streamId, page, size: 100 }))
        .then(rows => { meetings = rows; publish(); })
        .catch(() => { /* Keep the team's saved status when reports are unavailable. */ });
    })
      .catch(() => { if (active) setError(true); });
    return () => { active = false; };
  }, [streamId, attempt]);
  const stream = data?.streams.find(item => item.id === streamId);
  const teams = (data?.teams?.filter(team => team.streams?.some(item => item.id === streamId)) || []).sort(compareTeamCards);
  const summary = stream ? summarizeStream(stream, data.teams) : null;
  const trackers = [...new Set(teams.map(team => team.username).filter(Boolean))];
  const filtered = teams.filter(team => (showPassive || !team.passive) &&
    (!query.trim() || team.name?.toLocaleLowerCase('ru').includes(query.trim().toLocaleLowerCase('ru'))) &&
    (!tracker || team.username === tracker) && (!status || team.status === status));
  const serious = teams.filter(team => team.status === 'MANY_ISSUES' && !team.passive);
  const lifecycle = stream && getStreamLifecycle(stream);
  const canAddTeam = stream && canAssignTeam(stream);
  const canManage = role === 'SUPER_ADMIN' || canAddTeam;
  const tab = ['meetings', 'report'].includes(requestedTab) || (settings && canManage) ? requestedTab : 'teams';
  function renderStream() {
    if (error) return <div className="tm-empty-state" role="alert"><h1>Не получилось загрузить поток</h1><button className="tm-button tm-button-primary" type="button" onClick={() => setAttempt(value => value + 1)}>Повторить</button></div>;
    if (!data) return <output aria-label="Загрузка потока" className="tm-stream-skeleton" style={{ display: 'block' }} />;
    if (!stream) return <div className="tm-empty-state"><h1>Поток не найден</h1><p>Возможно, он удалён или недоступен вашему аккаунту.</p><Link className="tm-button tm-button-secondary" to="/streams">К потокам</Link></div>;
    function renderStreamTeams() {
    if (!data.teams) return <div className="tm-empty-state" role="alert"><h2>Не удалось загрузить команды</h2><button type="button" className="tm-button tm-button-primary" onClick={() => setAttempt(value => value + 1)}>Повторить</button></div>;
    if (!teams.length) return <div className="tm-empty-state"><h2>В потоке пока нет команд</h2><p>{streamIsFinished(stream) ? 'Этот поток завершён.' : 'Добавьте команду, чтобы начать работу с потоком.'}</p></div>;
    return <>
            <div className="tm-stream-team-filters"><label><span className="tm-sr-only">Поиск по команде</span><input type="search" placeholder="Поиск по команде" value={query} onChange={event => { setQuery(event.target.value); setVisible(5); }} /></label>
              <label><span className="tm-sr-only">Трекер</span><SelectBox value={tracker} onChange={event => { setTracker(event.target.value); setVisible(5); }}><option value="">Трекер: все</option>{trackers.map(name => <option key={name} value={name}>{teams.find(team => team.username === name)?.trackerFullName || 'Имя не указано'}</option>)}</SelectBox></label>
              <label><span className="tm-sr-only">Статус последней встречи</span><SelectBox value={status} onChange={event => { setStatus(event.target.value); setVisible(5); }}><option value="">Статус последней встречи: все</option>{Object.entries(statusLabels).map(([value, label]) => <option value={value} key={value}>{label}</option>)}</SelectBox></label>
            </div>
            <label className="tm-stream-passive-toggle"><input type="checkbox" checked={showPassive} onChange={event => { setShowPassive(event.target.checked); setVisible(5); }} />Показывать отчисленные команды</label>
            <section className="tm-panel"><h2>Все команды <span className="tm-stream-count">{filtered.length}</span></h2>
              {!filtered.length ? <p>Ничего не найдено. Измените условия поиска.</p> : <table className="tm-stream-table"><thead><tr><th scope="col">Команда</th><th scope="col">Трекер</th><th scope="col">Статус последней встречи</th><th scope="col">Оценка</th><th scope="col">Встречи</th></tr></thead>
                <tbody>{filtered.slice(0, visible).map(team => <tr key={team.id}>
                  <th scope="row"><Link to={`/teamcard/${team.id}`} state={teamNavigation}>{team.name}</Link>
                    {team.passive && <StatusLabel status="PASSIVE" className="tm-team-lifecycle">Отчислена</StatusLabel>}
                  </th><td data-label="Трекер">{team.username ? team.trackerFullName || 'Имя не указано' : 'Не назначен'}</td>
                  <td data-label="Статус последней встречи"><StatusLabel status={team.status}>{statusLabels[team.status] || 'Нет статуса'}</StatusLabel></td>
                  <td data-label="Оценка">{team.averageGrade == null ? '—' : Number(team.averageGrade).toLocaleString('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                  <td data-label="Встречи">{team.meetingsCompletedCount ?? '—'}{stream.meetingsCount ? ` из ${stream.meetingsCount}` : ''}</td>
                </tr>)}</tbody></table>}
              {filtered.length > 5 && <div className="tm-stream-team-list-actions">
                {filtered.length > visible && <><button type="button" className="tm-stream-show-more" onClick={() => setVisible(value => value + 5)}>Показать ещё {Math.min(5, filtered.length - visible)} команд</button>
                  <button type="button" className="tm-stream-show-more" onClick={() => setVisible(filtered.length)}>Показать все {filtered.length} команд</button></>}
                {visible > 5 && <button type="button" className="tm-stream-show-more" onClick={() => setVisible(5)}>Свернуть</button>}
              </div>}
            </section>
          </>;
  }

  return <>
        <div className="tm-page-heading"><div><h1>{stream.name}</h1><p>{lifecycle.label} · {dates(stream)} · {stream.meetingsCount ?? '—'} встреч на команду</p></div>
          {canAddTeam && <Link className="tm-button tm-button-primary" to={`/teamcard/create?streamId=${encodeURIComponent(stream.id)}`} state={teamNavigation} onClick={() => rememberStream(stream)}>Добавить команду</Link>}</div>
        <nav className="tm-stream-sections" aria-label="Разделы потока">
          <Link to={`/streams/${stream.id}`} aria-current={tab === 'teams' ? 'page' : undefined}>Команды{summary ? ` · ${summary.teams}` : ''}</Link>
          <Link to={`/streams/${stream.id}?tab=meetings`} aria-current={tab === 'meetings' ? 'page' : undefined}>Встречи</Link>
          <Link to={`/streams/${stream.id}?tab=report`} aria-current={tab === 'report' ? 'page' : undefined}>Отчёт</Link>
          {canManage && <Link to={`/streams/${stream.id}?tab=settings`} aria-current={tab === 'settings' ? 'page' : undefined}>Настройки</Link>}
        </nav>
        {tab === 'settings' && <StreamSettings stream={stream} />}
        {tab === 'meetings' && <MeetingReportPage key={stream.id} embedded streamId={stream.id} />}
        {tab === 'report' && <ReportPage key={stream.id} embedded fixedStreamName={stream.name} defaultIsActive={false} />}
        {tab === 'teams' && <>
        {serious.length > 0 && <section className="tm-panel tm-stream-issues"><h2>Серьёзные проблемы <span className="tm-stream-count">{serious.length}</span></h2>
          {serious.map(team => <div key={team.id}><div><strong>{team.name}</strong><p>{statusLabels[team.status]}</p></div><Link className="tm-button tm-button-secondary" to={`/teamcard/${team.id}`} state={teamNavigation}>Открыть</Link></div>)}
        </section>}
        {summary && <div className="tm-stream-summary">
          {[['Команд', summary.teams], ['Встречи', summary.completed ?? '—'], ['Средняя оценка', summary.average == null ? '—' : summary.average.toLocaleString('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 })], ['Трекеров', summary.trackers]].map(([label, value]) =>
            <div key={label}><span>{label}</span><strong>{value}</strong></div>)}
        </div>}
        {renderStreamTeams()}
        </>}
      </>;
  }

  return <AppShell role={role}>
    <nav className="tm-stream-breadcrumbs" aria-label="Навигационная цепочка"><Link to="/streams">Потоки</Link>{stream && <> / {stream.name}</>}</nav>
    {renderStream()}
  </AppShell>;
}
