import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { meetingEntryState, useTeamEntryState } from '../../utils/team-navigation';
import { readAllPages } from '../../services/read-all-pages';
import AppShell from '../app-shell/AppShell';
import Dialog from '../app-shell/Dialog';
import TrackerIcon from '../app-shell/TrackerIcon';
import MeetingCreate from '../meeting-card/MeetingCreate';
import { fetchTeams } from '../../services/requests';
import { backendURLMeeting } from '../../services/constants';
import './TrackerMeetingsPage.css';

const DAY = 24 * 60 * 60 * 1000;
const MEETING_DURATION = 45 * 60 * 1000;
const teamStatusLabels = { OK: 'всё хорошо', WITH_ISSUES: 'есть проблемы', MANY_ISSUES: 'серьёзные проблемы' };

async function readPage(response) {
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
}

export async function loadTrackerDashboard() {
  const first = await readPage(await fetchTeams({ page: 0, size: 100, filters: [] }));
  const teamPages = await Promise.all(Array.from(
    { length: Math.max(0, (first.page?.totalPages || 1) - 1) },
    (_, index) => fetchTeams({ page: index + 1, size: 100, filters: [] }).then(readPage)
  ));
  const teams = [first, ...teamPages].flatMap(page => page.content || []);

  // ponytail: one paginated request per team is acceptable for current tracker workloads;
  // replace this fan-out with a tracker-wide meetings endpoint as team counts grow.
  const groups = await Promise.all(teams.map(async team => {
    const meetings = await readAllPages(page => {
      const url = new URL(`${backendURLMeeting}/api/v1/meetings`);
      url.searchParams.set('teamCardId', team.id);
      url.searchParams.set('page', page);
      url.searchParams.set('size', 100);
      url.searchParams.append('sort', 'startDate,desc');
      return fetch(url.toString(), { credentials: 'include' });
    });
    return meetings.map(meeting => ({ ...meeting, teamId: team.id, teamName: team.name, team }));
  }));
  return { teams, meetings: groups.flat() };
}

export function classifyMeetings(meetings, now = new Date()) {
  const weekStart = new Date(now);
  weekStart.setHours(0, 0, 0, 0);
  weekStart.setDate(weekStart.getDate() - (weekStart.getDay() + 6) % 7);
  const weekEnd = new Date(weekStart);
  weekEnd.setDate(weekEnd.getDate() + 7);
  const todayStart = new Date(now);
  todayStart.setHours(0, 0, 0, 0);
  const tomorrow = new Date(todayStart);
  tomorrow.setDate(tomorrow.getDate() + 1);
  const valid = meetings.filter(meeting => !Number.isNaN(new Date(meeting.startDate).getTime()));
  // ponytail: the API has a start time but no end time; treat the standard 45-minute slot
  // as ongoing, then ask backend to expose the actual end time before enforcing deadlines.
  const pending = valid.filter(meeting => meeting.status === 'SCHEDULED' &&
    new Date(meeting.startDate).getTime() + MEETING_DURATION < now.getTime());
  const upcoming = valid.filter(meeting => meeting.status === 'SCHEDULED' &&
    new Date(meeting.startDate) >= todayStart && new Date(meeting.startDate) < weekEnd && !pending.includes(meeting));
  const past = valid.filter(meeting => new Date(meeting.startDate) < now && !upcoming.includes(meeting))
    .sort((left, right) => new Date(right.startDate) - new Date(left.startDate));
  return {
    today: upcoming.filter(meeting => new Date(meeting.startDate) < tomorrow).sort((a, b) => new Date(a.startDate) - new Date(b.startDate)),
    later: upcoming.filter(meeting => new Date(meeting.startDate) >= tomorrow).sort((a, b) => new Date(a.startDate) - new Date(b.startDate)),
    pending, past, weekStart, weekEnd,
  };
}

function shortDate(date, options) {
  return new Intl.DateTimeFormat('ru-RU', options).format(date);
}

function MeetingRow({ meeting, pending = false, today = false }) {
  const meetingNavigation = meetingEntryState(useLocation());
  const start = new Date(meeting.startDate);
  const maximum = meeting.team?.streams?.[0]?.meetingsCount;
  const statusCode = meeting.team?.status || meeting.teamStatus;
  const status = teamStatusLabels[statusCode];
  const href = `/meeting/${meeting.id}?teamId=${encodeURIComponent(meeting.teamId)}`;
  const room = meeting.roomLink || meeting.team?.meetingRoomLink;
  const roomLink = /^https?:\/\//i.test(room || '') ? room : null;
  const maximumLabel = maximum ? ` из ${maximum}` : '';
  return <article className="tm-meeting-row">
    <div className="tm-meeting-copy">
      <h3>{!today && shortDate(start, { weekday: 'short', day: 'numeric', month: 'short' }) + ' · '}
        {shortDate(start, { hour: '2-digit', minute: '2-digit' })} · {meeting.teamName}</h3>
      <p>{meeting.number && `Встреча ${meeting.number}${maximumLabel}`}
        {status && <> · <span className={`tm-sidebar-status tm-sidebar-status-${statusCode}`}><TrackerIcon name={statusCode} />статус команды: {status}</span></>}</p>
      {pending && <p className="tm-meeting-deadline">Заполнить до {shortDate(new Date(start.getTime() + 3 * DAY), { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</p>}
    </div>
    <div className="tm-meeting-actions">
      {today && roomLink && <a className="tm-button tm-button-primary" href={roomLink} target="_blank" rel="noreferrer"><TrackerIcon name="video" />Подключиться</a>}
      <Link className="tm-button tm-button-secondary" to={href} state={meetingNavigation}>{pending ? 'Заполнить отчёт' : 'Открыть'}</Link>
    </div>
  </article>;
}

function EmptyState({ title, description, action }) {
  return <div className="tm-empty-state">
    <span className="tm-empty-icon" aria-hidden="true">{title.startsWith('Не получилось') ? '!' : <TrackerIcon name="calendar" />}</span>
    <h2>{title}</h2><p>{description}</p>{action}
  </div>;
}

export default function TrackerMeetingsPage() {
  const teamNavigation = useTeamEntryState();
  const [dashboard, setDashboard] = useState({ teams: [], meetings: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [reload, setReload] = useState(0);
  const [tab, setTab] = useState('upcoming');
  const [pastFilter, setPastFilter] = useState('pending');
  const [teamChoiceOpen, setTeamChoiceOpen] = useState(false);
  const [selectedTeam, setSelectedTeam] = useState(null);
  const [now, setNow] = useState(() => new Date());
  const grouped = useMemo(() => classifyMeetings(dashboard.meetings, now), [dashboard.meetings, now]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(false);
    loadTrackerDashboard().then(data => { if (active) setDashboard(data); })
      .catch(() => { if (active) setError(true); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [reload]);

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60000);
    return () => clearInterval(timer);
  }, []);

  const retry = useCallback(() => { setNow(new Date()); setReload(value => value + 1); }, []);
  const weekLastDay = new Date(grouped.weekEnd.getTime() - DAY);
  const weekLabel = `Неделя ${shortDate(grouped.weekStart, { day: 'numeric' })}–${shortDate(weekLastDay, { day: 'numeric', month: 'long' })}`;
  const pastMeetings = grouped.past.filter(meeting => {
    if (pastFilter === 'pending') return grouped.pending.includes(meeting);
    if (pastFilter === 'completed') return ['COMPLETED', 'FINALLY_COMPLETED'].includes(meeting.status);
    if (pastFilter === 'missed') return meeting.status === 'COMPLETED_AS_NOT_HAPPENED';
    return true;
  });

  function renderMeetings() {
    if (loading) return <output className="tm-skeleton-grid" aria-label="Загрузка встреч"><div /><div /></output>;
    if (error) return <EmptyState title="Не получилось загрузить встречи" description="Проверьте интернет и попробуйте ещё раз."
          action={<button className="tm-button tm-button-primary" type="button" onClick={retry}>Повторить</button>} />;
    if (tab === 'upcoming') return <div className="tm-columns">
        <div className="tm-meetings-list">
          {grouped.today.length > 0 && <section className="tm-panel"><h2>Сегодня, {shortDate(now, { weekday: 'short', day: 'numeric', month: 'long' })}</h2>
            {grouped.today.map(meeting => <MeetingRow key={meeting.id} meeting={meeting} today />)}</section>}
          {grouped.later.length > 0 && <section className="tm-panel"><h2>Дальше на этой неделе</h2>
            {grouped.later.map(meeting => <MeetingRow key={meeting.id} meeting={meeting} />)}</section>}
          {!grouped.today.length && !grouped.later.length && <EmptyState title="На этой неделе встреч нет"
            description="Запланируйте встречи с командами — не больше 2 в неделю на команду."
            action={<button className="tm-button tm-button-primary" type="button" onClick={() => setTeamChoiceOpen(true)}>Запланировать встречу</button>} />}
        </div>
        <aside className="tm-panel tm-teams-panel"><h2>Мои команды <span>{dashboard.teams.length}</span></h2>
          {dashboard.teams.map(team => {
            const meetings = dashboard.meetings.filter(item => item.teamId === team.id);
            const completed = meetings.filter(item => item.status === 'FINALLY_COMPLETED' || item.status === 'COMPLETED').length;
            const pending = grouped.pending.filter(item => item.teamId === team.id).length;
            const pendingVerb = new Intl.PluralRules('ru-RU').select(pending) === 'one' ? 'ждёт' : 'ждут';
            return <Link className="tm-team-link" to={`/teamcard/${team.id}`} state={teamNavigation} key={team.id}>
              <span className="tm-team-link-heading"><strong>{team.name}</strong>{teamStatusLabels[team.status] && <span className={`tm-sidebar-status tm-sidebar-status-${team.status}`}><TrackerIcon name={team.status} />{teamStatusLabels[team.status][0].toUpperCase() + teamStatusLabels[team.status].slice(1)}</span>}</span>
              <small>Встречи: {team.meetingsCompletedCount ?? completed}{team.streams?.[0]?.meetingsCount ? ` из ${team.streams[0].meetingsCount}` : ''}{pending ? ` · ${pending} ${pendingVerb} отчёта` : ''}</small>
            </Link>;
          })}
          <Link className="tm-all-teams" to="/team-cards" state={teamNavigation}>Все мои команды →</Link>
        </aside>
      </div>;
    return <div className="tm-past-content">
        <div className="tm-filters" aria-label="Фильтр прошедших встреч">
          {[['pending', 'Ждут отчёта'], ['all', 'Все'], ['completed', 'Состоялись'], ['missed', 'Не состоялись']].map(([key, label]) =>
            <button key={key} type="button" className={pastFilter === key ? 'is-active' : ''} onClick={() => setPastFilter(key)}>{label}</button>)}
        </div>
        {pastMeetings.length ? <section className="tm-panel"><h2>{pastFilter === 'pending' ? 'Отчёт ещё не заполнен' : 'Прошедшие встречи'}</h2>
          {pastMeetings.map(meeting => <MeetingRow key={meeting.id} meeting={meeting} pending={grouped.pending.includes(meeting)} />)}</section>
          : <EmptyState title={pastFilter === 'pending' ? 'Все отчёты заполнены' : 'Встреч не найдено'} description="Попробуйте другой фильтр или вернитесь к предстоящим встречам." />}
      </div>;
  }

  return <AppShell role="TRACKER" reportCount={grouped.pending.length}>
    <div className="tm-page-heading">
      <div><h1><TrackerIcon name="calendar" />Мои встречи</h1><p>{tab === 'upcoming' ? weekLabel : 'Все прошедшие встречи с вашими командами'}</p></div>
      <button className="tm-button tm-button-secondary" type="button" onClick={() => setTeamChoiceOpen(true)}><TrackerIcon name="plus" />Запланировать встречу</button>
    </div>
    <div className="tm-tabs" role="tablist" tabIndex={0} aria-label="Период встреч" onKeyDown={event => {
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
      event.preventDefault();
      let next = tab === 'upcoming' ? 'past' : 'upcoming';
      if (event.key === 'Home') next = 'upcoming';
      if (event.key === 'End') next = 'past';
      setTab(next);
      event.currentTarget.querySelector(`#tm-${next}-tab`)?.focus();
    }}>
      <button id="tm-upcoming-tab" type="button" role="tab" tabIndex={tab === 'upcoming' ? 0 : -1} aria-controls="tm-meeting-period" aria-selected={tab === 'upcoming'} onClick={() => setTab('upcoming')}>Предстоящие</button>
      <button id="tm-past-tab" type="button" role="tab" tabIndex={tab === 'past' ? 0 : -1} aria-controls="tm-meeting-period" aria-selected={tab === 'past'} onClick={() => setTab('past')}>Прошедшие{!loading && !error && grouped.past.length > 0 ? ` · ${grouped.past.length}` : ''}
        {!loading && !error && grouped.pending.length > 0 && <span className="tm-tab-pending" aria-label={`Ждут отчёта: ${grouped.pending.length}`}>{grouped.pending.length}</span>}</button>
    </div>
    {!loading && !error && tab === 'upcoming' && grouped.pending.length > 0 &&
      <output className="tm-report-alert">
        <span className="tm-report-alert-icon"><TrackerIcon name="document" /></span>
        <div><strong>Требуется отчёт по {grouped.pending.length} {new Intl.PluralRules('ru-RU').select(grouped.pending.length) === 'one' ? 'прошедшей встрече' : 'прошедшим встречам'}</strong>
          <p>Заполните отчёты по прошедшим встречам.</p></div>
        <button className="tm-button tm-button-primary" type="button" onClick={() => { setTab('past'); setPastFilter('pending'); }}><TrackerIcon name="arrow" />Заполнить отчёты</button>
      </output>}
    <div id="tm-meeting-period" role="tabpanel" aria-labelledby={tab === 'upcoming' ? 'tm-upcoming-tab' : 'tm-past-tab'}>
    {renderMeetings()}
    </div>
    {teamChoiceOpen && <Dialog title="Выберите команду" onClose={() => setTeamChoiceOpen(false)}>
        <p>Сначала выберите команду — покажем её лимиты и свободные недели.</p>
        {dashboard.teams.some(team => !team.passive) ? dashboard.teams.filter(team => !team.passive).map(team => <button className="tm-dialog-team" type="button" key={team.id}
          onClick={() => { setSelectedTeam(team); setTeamChoiceOpen(false); }}>{team.name}</button>)
          : <p>Пока нет команд, для которых можно запланировать встречу.</p>}
    </Dialog>}
    {selectedTeam && <MeetingCreate teamId={selectedTeam.id} team={selectedTeam} userRole="TRACKER" showSuccess onClose={() => { setSelectedTeam(null); retry(); }} />}
  </AppShell>;
}
