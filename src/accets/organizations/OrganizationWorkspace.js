import { useEffect, useMemo, useState } from 'react';
import { loadOrganizationWorkspace } from '../../services/organizations';
import SelectBox from '../select-box/select-box';
import usePaginationScroll from '../hooks/usePaginationScroll';

export default function OrganizationWorkspace({ organization }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [streamId, setStreamId] = useState('');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(0);
  useEffect(() => {
    let active = true;
    setData(null); setError(''); setStreamId(''); setQuery(''); setPage(0);
    loadOrganizationWorkspace(organization.id).then(result => { if (active) setData(result); })
      .catch(failure => { if (active) setError(failure.message); });
    return () => { active = false; };
  }, [organization.id, attempt]);
  const teams = useMemo(() => (data?.teams || []).filter(team => (!streamId || team.streams?.some(stream => stream.id === streamId)) &&
    [team.name, team.username].filter(Boolean).join(' ').toLocaleLowerCase('ru').includes(query.trim().toLocaleLowerCase('ru'))), [data, streamId, query]);
  const pages = Math.max(1, Math.ceil(teams.length / 16));
  const start = usePaginationScroll(page, Boolean(data));
  if (!data) return <div className="tm-org-panel" role={error ? 'alert' : 'status'}>{error ? <><p>{error}</p><button className="tm-org-button" onClick={() => setAttempt(value => value + 1)}>Повторить</button></> : 'Загружаем потоки и команды…'}</div>;
  return <section ref={start} className="tm-org-panel"><h2>Потоки и команды</h2><p>Потоков: {data.streams.length} · команд: {data.teams.length}</p>
    <div className="tm-org-filters"><label className="tm-org-search"><input type="search" aria-label="Поиск команд организации" placeholder="Название команды или трекер" value={query} onChange={event => { setQuery(event.target.value); setPage(0); }} /></label>
      <SelectBox aria-label="Поток организации" value={streamId} onChange={event => { setStreamId(event.target.value); setPage(0); }}><option value="">Все потоки</option>{data.streams.map(stream => <option key={stream.id} value={stream.id}>{stream.name}</option>)}</SelectBox></div>
    {data.streams.length === 0 && <p>Потоков пока нет.</p>}
    {teams.length === 0 ? <p>Команды не найдены.</p> : <ul className="tm-org-members">{teams.slice(page * 16, (page + 1) * 16).map(team => <li key={team.id}><div><strong>{team.name}</strong><p>{team.streams?.map(stream => stream.name).join(' · ') || 'Поток не указан'}</p><p>Трекер: {team.username || 'не назначен'}</p></div><span>Встреч проведено: {team.meetingsCompletedCount ?? '—'}{team.averageGrade != null && <> · оценка: {team.averageGrade}</>}</span></li>)}</ul>}
    {pages > 1 && <nav aria-label="Страницы команд организации" className="tm-org-actions"><button className="tm-org-button" disabled={page === 0} onClick={() => setPage(value => value - 1)}>Назад</button><span>Страница {page + 1} из {pages}</span><button className="tm-org-button" disabled={page + 1 >= pages} onClick={() => setPage(value => value + 1)}>Вперёд</button></nav>}
  </section>;
}
