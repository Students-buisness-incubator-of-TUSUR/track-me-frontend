import SelectBox from '../select-box/select-box';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useTeamEntryState } from '../../utils/team-navigation';
import AppShell from '../app-shell/AppShell';
import { StatusLabel } from '../app-shell/TrackerIcon';
import Dialog from '../app-shell/Dialog';
import { loadTrackerDashboard } from './TrackerMeetingsPage';
import { withLastMeetingStatus } from '../../services/last-meeting-status';
import { orderTrackerTeams } from '../teamcard/trackerTeamOrder';
import { getStreamLifecycle, getStreamStatus } from '../stream-page/stream-status';
import './MyTeamsPage.css';

const statuses = { OK: 'Всё хорошо', WITH_ISSUES: 'Есть проблемы', MANY_ISSUES: 'Серьёзные проблемы' };
const shortDate = value => value ? new Date(`${String(value).slice(0, 10)}T12:00:00`).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' }) : '';
const plural = (count, forms) => forms[{ one: 0, few: 1, many: 2 }[new Intl.PluralRules('ru-RU').select(count)] ?? 2];

function streamDescription(group) {
  const parts = [`${group.teams.length} ${plural(group.teams.length, ['команда', 'команды', 'команд'])}`];
  if (group.stream?.startDate && group.stream?.endDate) {
    parts.push(`${shortDate(group.stream.startDate)} – ${shortDate(group.stream.endDate)}`);
    const start = new Date(`${String(group.stream.startDate).slice(0, 10)}T00:00:00`);
    const end = new Date(`${String(group.stream.endDate).slice(0, 10)}T23:59:59`);
    const now = new Date();
    if (!group.finished && now >= start && now <= end) {
      const week = Math.floor((now - start) / (7 * 86400000)) + 1;
      const weeks = Math.ceil((end - start) / (7 * 86400000));
      parts.push(`идёт ${week}-я неделя из ${weeks}`);
    }
  }
  if (group.finished) parts.push('Завершён');
  if (group.planned) parts.push('Планируется');
  return parts.join(' · ');
}

export function groupTrackerTeams(teams, { query = '', status = '', stream = '', completed = false, passive = false } = {}, now = new Date()) {
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const ordered = orderTrackerTeams(teams, [], today, { streamId: stream }).cards;
  const groups = new Map();
  for (const team of ordered) {
    const primary = team._primaryStream;
    const key = team._streamKey || 'unassigned';
    const lifecycle = primary && getStreamLifecycle(primary, now).key;
    const finished = lifecycle === 'completed';
    if (teamHidden(team, finished, completed, passive)) continue;
    if (query && !team.name?.toLocaleLowerCase('ru').includes(query.trim().toLocaleLowerCase('ru'))) continue;
    if (status && !status.split(',').includes(team.status)) continue;
    if (stream && key !== stream) continue;
    if (!groups.has(key)) groups.set(key, { key, stream: primary, finished, planned: lifecycle === 'planned', teams: [] });
    groups.get(key).teams.push(team);
  }
  return [...groups.values()];
}

function teamHidden(team, finished, completed, passive) {
  return (!passive && team.passive) || (!completed && finished);
}

function emptyTeamsText(hasFilters, hasTeams) {
  if (hasFilters) return ['Ничего не найдено', 'Измените условия поиска или сбросьте фильтры.'];
  if (hasTeams) return ['Команды скрыты', 'Включите показ завершённых потоков или отчисленных команд.'];
  return ['Пока нет команд', 'Создайте первую команду, чтобы планировать встречи.'];
}

function selectedStatusLabel(status) {
  if (!status) return 'все';
  if (status.split(',').length === 1) return statuses[status] || status;
  return `выбрано ${status.split(',').length}`;
}

function readCollapsed() {
  try { return JSON.parse(sessionStorage.getItem('trackme.collapsedStreams')) || {}; }
  catch { return {}; }
}

export default function MyTeamsPage() {
  const teamNavigation = useTeamEntryState();
  const [params, setParams] = useSearchParams();
  const [data, setData] = useState({ teams: [], meetings: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [collapsed, setCollapsed] = useState(readCollapsed);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [mobile, setMobile] = useState(() => window.innerWidth <= 767);
  const [mobileDraft, setMobileDraft] = useState({ stream: '', completed: false, passive: false });
  const [statusDraft, setStatusDraft] = useState([]);
  const statusRef = useRef(null);
  const filterToggleRef = useRef(null);
  const query = params.get('q') || '';
  const status = params.get('status') || '';
  const stream = params.get('stream') || '';
  const completed = params.get('completed') === '1';
  const passive = params.get('passive') === '1';
  const groups = useMemo(() => groupTrackerTeams(data.teams, { query, status, stream, completed, passive }),
    [data.teams, query, status, stream, completed, passive]);
  const streams = [...new Map(data.teams.flatMap(team => (team.streams || []).map(item => [String(item.id || item.name), item]))).entries()];
  const visibleCount = groups.reduce((sum, group) => sum + group.teams.length, 0);
  const hasFilters = Boolean(query || status || stream || completed || passive);
  const completedCount = groupTrackerTeams(data.teams, { completed: true, passive }).filter(group => group.finished).length;
  const draftCount = groupTrackerTeams(data.teams, { query, status: statusDraft.join(','),
    ...(filtersOpen ? mobileDraft : { stream, completed, passive }) }).reduce((sum, group) => sum + group.teams.length, 0);

  useEffect(() => {
    const resize = () => setMobile(window.innerWidth <= 767);
    window.addEventListener('resize', resize);
    return () => window.removeEventListener('resize', resize);
  }, []);

  useEffect(() => {
    if (!mobile && filtersOpen) {
      setFiltersOpen(false);
      statusRef.current?.querySelector('summary')?.focus({ preventScroll: true });
    }
  }, [mobile, filtersOpen]);

  useEffect(() => {
    if (!mobile || !filtersOpen) return;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = overflow; };
  }, [mobile, filtersOpen]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(false);
    loadTrackerDashboard().then(result => {
      if (active) setData({ ...result, teams: withLastMeetingStatus(result.teams, result.meetings) });
    })
      .catch(() => { if (active) setError(true); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [attempt]);

  useEffect(() => {
    function dismiss(event) {
      if (!statusRef.current?.open) return;
      if (event.type === 'keydown') {
        if (event.key !== 'Escape') return;
        statusRef.current.querySelector('summary')?.focus();
      } else if (statusRef.current.contains(event.target)) return;
      statusRef.current.open = false;
    }
    document.addEventListener('pointerdown', dismiss);
    document.addEventListener('keydown', dismiss);
    return () => {
      document.removeEventListener('pointerdown', dismiss);
      document.removeEventListener('keydown', dismiss);
    };
  }, []);

  function filter(name, value) {
    setParams(previous => {
      const next = new URLSearchParams(previous);
      if (value) next.set(name, value); else next.delete(name);
      return next;
    }, { replace: true });
  }

  function toggleStream(key) {
    const next = { ...collapsed, [key]: !collapsed[key] };
    setCollapsed(next);
    try { sessionStorage.setItem('trackme.collapsedStreams', JSON.stringify(next)); } catch { /* Storage may be unavailable. */ }
  }

  function applyStatus() {
    filter('status', statusDraft.join(','));
    if (statusRef.current) statusRef.current.open = false;
    setFiltersOpen(false);
    const trigger = window.innerWidth <= 767 ? filterToggleRef.current : statusRef.current?.querySelector('summary');
    trigger?.focus({ preventScroll: true });
  }

  function openMobileFilters() {
    setMobileDraft({ stream, completed, passive });
    setStatusDraft(status ? status.split(',') : []);
    filterToggleRef.current?.focus({ preventScroll: true });
    setFiltersOpen(true);
  }

  function applyMobileFilters() {
    setParams(previous => {
      const next = new URLSearchParams(previous);
      for (const [key, value] of Object.entries({ stream: mobileDraft.stream, status: statusDraft.join(','),
        completed: mobileDraft.completed ? '1' : '', passive: mobileDraft.passive ? '1' : '' })) {
        if (value) next.set(key, value); else next.delete(key);
      }
      return next;
    }, { replace: true });
    setFiltersOpen(false);
  }

  function renderTeams() {
    const [emptyTitle, emptyDescription] = emptyTeamsText(hasFilters, data.teams.length > 0);
    if (loading) return <output className="tm-skeleton-grid" aria-label="Загрузка команд"><div /><div /></output>;
    if (error) return <div className="tm-empty-state" role="alert"><h2>Не получилось загрузить команды</h2><p>Проверьте соединение и попробуйте ещё раз.</p>
        <button type="button" className="tm-button tm-button-primary" onClick={() => setAttempt(value => value + 1)}>Повторить</button></div>;
    if (!groups.length) return <div className="tm-empty-state"><h2>{emptyTitle}</h2>
        <p>{emptyDescription}</p>
        {hasFilters && <button type="button" className="tm-button tm-button-secondary" onClick={() => setParams({}, { replace: true })}>Сбросить фильтры</button>}</div>;
    return <div className="tm-team-groups">{groups.map(group => <section className="tm-team-group" key={group.key}>
        <h2><button type="button" className="tm-stream-toggle" aria-expanded={!collapsed[group.key]} aria-controls={`stream-${group.key}`}
          onClick={() => toggleStream(group.key)}>
          <span><strong>{group.stream?.name || 'Без потока'}</strong><small>{streamDescription(group)}</small></span><span className={`tm-stream-chevron${collapsed[group.key] ? ' is-collapsed' : ''}`} aria-hidden="true" />
        </button></h2>
        {!collapsed[group.key] && <table className="tm-team-table" id={`stream-${group.key}`}>
          <caption className="tm-sr-only">Команды потока {group.stream?.name || 'Без потока'}</caption>
          <thead><tr><th scope="col">Команда</th><th scope="col">Статус последней встречи</th><th scope="col">Оценка</th><th scope="col">Встречи</th><th scope="col">Следующая встреча</th></tr></thead>
          <tbody>{group.teams.map(team => {
            const meetings = data.meetings.filter(meeting => meeting.teamId === team.id);
            const next = meetings.filter(meeting => meeting.status === 'SCHEDULED' && new Date(meeting.startDate) > new Date())
              .sort((a, b) => new Date(a.startDate) - new Date(b.startDate))[0];
            const done = team.meetingsCompletedCount ?? meetings.filter(meeting => ['COMPLETED', 'FINALLY_COMPLETED'].includes(meeting.status)).length;
            return <tr key={team.id}>
              <th scope="row"><Link to={`/teamcard/${team.id}`} state={teamNavigation}>{team.name}</Link>
                {team.passive && <StatusLabel status="PASSIVE" className="tm-team-lifecycle">Отчислена</StatusLabel>}
              </th>
              <td data-label="Статус последней встречи"><StatusLabel status={team.status} className={`tm-team-status tm-team-status-${team.status}`}>
                {statuses[team.status] || 'Нет статуса'}</StatusLabel></td>
              <td data-label="Оценка">{team.averageGrade == null ? '—' : Number(team.averageGrade).toLocaleString('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
              <td data-label="Встречи">{done}{group.stream?.meetingsCount ? ` из ${group.stream.meetingsCount}` : ''}</td>
              <td data-label="Следующая встреча">{next ? new Date(next.startDate).toLocaleString('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : 'не запланирована'}</td>
            </tr>;
          })}</tbody>
        </table>}
      </section>)}</div>;
  }

  return <AppShell role="TRACKER">
    <div className="tm-page-heading">
      <div><h1>Мои команды</h1><p>{loading ? 'Загружаем ваши команды' : `${visibleCount} ${plural(visibleCount, ['команда', 'команды', 'команд'])} в ${groups.length} ${plural(groups.length, ['потоке', 'потоках', 'потоках'])}`}</p></div>
      <Link className="tm-button tm-button-secondary" to="/teamcard/create" state={teamNavigation}><span aria-hidden="true">+</span> Добавить команду</Link>
    </div>
    <div className="tm-team-filters" aria-label="Фильтры команд">
      <label className="tm-team-search"><span className="tm-sr-only">Поиск команды</span>
        <svg aria-hidden="true" viewBox="0 0 20 20" fill="none"><circle cx="8.5" cy="8.5" r="5.5" /><path d="m13 13 4 4" /></svg>
        <input type="search" value={query} placeholder="Поиск по названию команды" onChange={event => filter('q', event.target.value)} />
      </label>
      <button ref={filterToggleRef} type="button" className="tm-team-filter-toggle" aria-expanded={filtersOpen} aria-controls={filtersOpen ? 'tm-team-mobile-filters' : undefined} aria-haspopup="dialog"
        onClick={openMobileFilters}>Фильтры <span aria-hidden="true">⌄</span></button>
      {!mobile && <div className="tm-team-filter-fields">
        <label><span className="tm-sr-only">Поток</span><SelectBox value={stream} onChange={event => filter('stream', event.target.value)}>
          <option value="">Поток: {completed ? 'все' : 'все активные'}</option>
          {streams.map(([key, item]) => <option key={key} value={key} data-active={item.active !== false && getStreamStatus(item.startDate, item.endDate).key === 'active' ? 'true' : undefined}>{item.name}</option>)}
        </SelectBox></label>
        <details className="tm-team-status-filter" ref={statusRef} onToggle={event => { if (event.currentTarget.open) setStatusDraft(status ? status.split(',') : []); }}>
          <summary aria-label="Статус последней встречи">Статус последней встречи: {selectedStatusLabel(status)} <span aria-hidden="true">⌄</span></summary>
          <fieldset className="tm-team-status-menu" aria-label="Выбор статусов последних встреч">
            <strong>Статус последней встречи</strong>
            {Object.entries(statuses).map(([key, label]) => <label key={key}><input type="checkbox" checked={statusDraft.includes(key)}
              onChange={event => setStatusDraft(previous => event.target.checked ? [...previous, key] : previous.filter(value => value !== key))} />
              <span className={`tm-team-status tm-team-status-${key}`}>{label}</span></label>)}
            <div className="tm-team-status-menu-actions"><button type="button" onClick={() => setStatusDraft([])}>Сбросить</button>
              <button type="button" className="tm-button tm-button-primary" onClick={applyStatus}>Применить</button></div>
          </fieldset>
        </details>
      </div>}
      <div className="tm-team-switches">
        <label><input type="checkbox" checked={completed} onChange={event => filter('completed', event.target.checked ? '1' : '')} />Показывать завершённые потоки</label>
        <label><input type="checkbox" checked={passive} onChange={event => filter('passive', event.target.checked ? '1' : '')} />Показывать отчисленные</label>
      </div>
    </div>
    {mobile && filtersOpen && <Dialog id="tm-team-mobile-filters" className="tm-team-filters-sheet" title="Фильтры" onClose={() => setFiltersOpen(false)}>
      <div className="tm-team-sheet-content">
        <label className="tm-team-sheet-stream">Поток<SelectBox value={mobileDraft.stream} onChange={event => setMobileDraft(previous => ({ ...previous, stream: event.target.value }))}>
          <option value="">Все потоки</option>{streams.map(([key, item]) => <option key={key} value={key} data-active={item.active !== false && getStreamStatus(item.startDate, item.endDate).key === 'active' ? 'true' : undefined}>{item.name}</option>)}
        </SelectBox></label>
        <fieldset><legend>Статус последней встречи</legend>
          {Object.entries(statuses).map(([key, label]) => <label key={key}><input type="checkbox" checked={statusDraft.includes(key)} onChange={event => setStatusDraft(previous => event.target.checked ? [...previous, key] : previous.filter(value => value !== key))} /><span className={`tm-team-status tm-team-status-${key}`}>{label}</span></label>)}
        </fieldset>
        <fieldset><legend>Показывать</legend>
          <label><input type="checkbox" checked={mobileDraft.completed} onChange={event => setMobileDraft(previous => ({ ...previous, completed: event.target.checked }))} />Завершённые потоки</label>
          <label><input type="checkbox" checked={mobileDraft.passive} onChange={event => setMobileDraft(previous => ({ ...previous, passive: event.target.checked }))} />Отчисленные команды</label>
        </fieldset>
      </div>
      <div className="tm-team-sheet-actions">
        <button type="button" className="tm-button tm-button-primary" onClick={applyMobileFilters}>Показать {draftCount} {plural(draftCount, ['команду', 'команды', 'команд'])}</button>
        <button type="button" className="tm-button tm-button-secondary" onClick={() => { setStatusDraft([]); setMobileDraft({ stream: '', completed: false, passive: false }); }}>Сбросить</button>
      </div>
    </Dialog>}
    {hasFilters && <div className="tm-active-team-filters">
      {query && <button type="button" onClick={() => filter('q', '')}>Поиск: {query} ×</button>}
      {status && <button type="button" onClick={() => filter('status', '')}>{status.split(',').map(value => statuses[value] || value).join(', ')} ×</button>}
      {stream && <button type="button" onClick={() => filter('stream', '')}>{streams.find(([key]) => key === stream)?.[1]?.name || 'Поток'} ×</button>}
      <button type="button" onClick={() => setParams({}, { replace: true })}>Сбросить фильтры</button>
    </div>}
    {renderTeams()}
    {!loading && !error && !completed && completedCount > 0 && <p className="tm-hidden-streams">Завершённые потоки · {completedCount} — включите «Показывать завершённые потоки»</p>}
  </AppShell>;
}
