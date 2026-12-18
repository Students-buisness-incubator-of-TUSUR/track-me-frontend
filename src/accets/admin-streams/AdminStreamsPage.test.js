import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import '@testing-library/jest-dom';
import AdminStreamsPage, { AdminStreamPage, filterAdminStreams, loadAdminStreams, summarizeStream, streamIsFinished } from './AdminStreamsPage';
import { fetchMeetingReport, fetchStreams, fetchTeams, fetchUserInfo } from '../../services/requests';

jest.mock('../../services/requests', () => ({ fetchMeetingReport: jest.fn(), fetchStreams: jest.fn(), fetchTeams: jest.fn(), fetchUserInfo: jest.fn() }));
const response = data => ({ ok: true, json: async () => data });
const stream = { id: 's', name: 'Осень', startDate: '2026-09-01', endDate: '2099-12-31', active: true, meetingsCount: 8, ntiMarkets: [] };

beforeEach(() => { jest.clearAllMocks(); localStorage.clear(); fetchMeetingReport.mockResolvedValue(response({ content: [] })); });

test('stream teams can expand incrementally or all at once, collapse, and reset after filtering', async () => {
  fetchStreams.mockResolvedValue(response({ content: [stream], page: {} }));
  fetchTeams.mockResolvedValue(response({ content: Array.from({ length: 12 }, (_, index) => ({
    id: `team-${index}`, name: `Команда ${index}`, streams: [stream],
  })), page: {} }));
  render(<MemoryRouter initialEntries={['/streams/s']}><Routes><Route path="/streams/:streamId" element={<AdminStreamPage />} /></Routes></MemoryRouter>);
  await screen.findByRole('button', { name: 'Показать все 12 команд' });
  expect(screen.getAllByRole('row')).toHaveLength(6);
  fireEvent.click(screen.getByRole('button', { name: 'Показать ещё 5 команд' }));
  expect(screen.getAllByRole('row')).toHaveLength(11);
  fireEvent.click(screen.getByRole('button', { name: 'Свернуть' }));
  expect(screen.getAllByRole('row')).toHaveLength(6);
  fireEvent.click(screen.getByRole('button', { name: 'Показать все 12 команд' }));
  expect(screen.getAllByRole('row')).toHaveLength(13);
  expect(screen.queryByRole('button', { name: /Показать ещё/ })).not.toBeInTheDocument();
  fireEvent.change(screen.getByRole('searchbox', { name: 'Поиск по команде' }), { target: { value: 'Команда' } });
  expect(screen.getAllByRole('row')).toHaveLength(6);
  expect(screen.queryByRole('button', { name: 'Свернуть' })).not.toBeInTheDocument();
});

test('stream team rows and tracker filter show full names while filtering by username', async () => {
  fetchStreams.mockResolvedValue(response({ content: [stream], page: {} }));
  fetchTeams.mockResolvedValue(response({ content: [{ id: 'named-team', name: 'Команда', username: 'tracker-login', streams: [stream] }], page: {} }));
  fetchUserInfo.mockResolvedValue(response({ username: 'tracker-login', fullName: 'Иван Иванов' }));
  render(<MemoryRouter initialEntries={['/streams/s']}><Routes><Route path="/streams/:streamId" element={<AdminStreamPage />} /></Routes></MemoryRouter>);
  expect(await screen.findByRole('cell', { name: 'Иван Иванов' })).toBeInTheDocument();
  expect(screen.getByRole('option', { name: 'Иван Иванов' })).toHaveValue('tracker-login');
  fireEvent.change(screen.getByRole('combobox', { name: 'Трекер' }), { target: { value: 'tracker-login' } });
  expect(screen.getByRole('link', { name: 'Команда', exact: true })).toBeInTheDocument();
  expect(screen.queryByRole('cell', { name: 'tracker-login' })).not.toBeInTheDocument();
});

test.each(['ADMIN', 'SUPER_ADMIN'])('%s stream teams use rating, Russian-before-Latin names and expelled last before limiting rows', async role => {
  fetchStreams.mockResolvedValue(response({ content: [stream], page: {} }));
  const teams = [
    { id: 'expelled', name: 'Отчисленная', averageGrade: 1, passive: true, status: 'OK' },
    { id: 'alpha', name: 'Alpha', averageGrade: 0.9 },
    { id: 'zenit', name: 'Зенит', averageGrade: 0.75 },
    { id: 'birch', name: 'Берёза', averageGrade: 0.9 },
    { id: 'low', name: 'Низкая', averageGrade: 0.1 },
    { id: 'leader', name: 'Лидер', averageGrade: 0.99, status: 'OK', meetingsCompletedCount: 0 },
  ].map(team => ({ ...team, streams: [stream] }));
  fetchTeams.mockResolvedValue(response({ content: teams, page: {} }));
  fetchMeetingReport.mockResolvedValue(response({ content: [
    { teamId: 'expelled', status: 'FINALLY_COMPLETED', teamStatus: 'WITH_ISSUES', startDate: '2025-11-02' },
    { teamId: 'expelled', status: 'COMPLETED', teamStatus: 'OK', startDate: '2025-11-01' },
    { teamId: 'expelled', status: 'SCHEDULED', teamStatus: 'OK', startDate: '2099-01-01' },
  ] }));
  render(<MemoryRouter initialEntries={['/streams/s']}><Routes><Route path="/streams/:streamId" element={<AdminStreamPage role={role} />} /></Routes></MemoryRouter>);
  await screen.findByRole('link', { name: 'Лидер' });
  expect(screen.getByRole('link', { name: 'Лидер' }).closest('tr')).toHaveTextContent('Нет статуса');
  const names = new Set(teams.map(team => team.name));
  expect(screen.getAllByRole('link').filter(link => names.has(link.textContent)).map(link => link.textContent))
    .toEqual(['Лидер', 'Берёза', 'Alpha', 'Зенит', 'Низкая']);
  expect(screen.queryByRole('button', { name: /Показать ещё/ })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('checkbox', { name: 'Показывать отчисленные команды' }));
  fireEvent.click(screen.getByRole('button', { name: /Показать ещё/ }));
  expect(screen.getByText('Отчислена').closest('th')).toHaveTextContent('Отчисленная');
  expect(screen.getByRole('cell', { name: 'Есть проблемы' })).toBeInTheDocument();
  expect(screen.getAllByRole('link').filter(link => names.has(link.textContent)).map(link => link.textContent))
    .toEqual(['Лидер', 'Берёза', 'Alpha', 'Зенит', 'Низкая', 'Отчисленная']);
});

test('uses the superadministrator shell for the shared stream dashboard and its details', async () => {
  fetchStreams.mockResolvedValue(response({ content: [stream], page: {} }));
  fetchTeams.mockResolvedValue(response({ content: [], page: {} }));
  const view = render(<MemoryRouter><AdminStreamsPage role="SUPER_ADMIN" /></MemoryRouter>);
  expect(await screen.findByRole('link', { name: 'Открыть поток Осень' })).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Пользователи' })).toBeInTheDocument();
  view.unmount();
  render(<MemoryRouter initialEntries={['/streams/s']}><Routes><Route path="/streams/:streamId" element={<AdminStreamPage role="SUPER_ADMIN" />} /></Routes></MemoryRouter>);
  expect(await screen.findByRole('heading', { name: 'Осень' })).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Пользователи' })).toBeInTheDocument();
});

test('preserves stream search and combined year, market and TRL filtering', () => {
  const streams = [{ ...stream, ntiMarkets: [{ name: 'HealthNet' }] }, { ...stream, id: 'other', name: 'Архив', startDate: '2020-01-01' }];
  const teams = [{ streams: [{ id: stream.id }], readinessLevel: '3-5' }];
  const params = new URLSearchParams('q=ос&year=2026&market=HealthNet&trl=3-5');
  expect(filterAdminStreams(streams, teams, params)).toEqual([streams[0]]);
  params.set('trl', '9-10');
  expect(filterAdminStreams(streams, teams, params)).toEqual([]);
  expect(filterAdminStreams(streams, null, params)).toBeNull();
});

test('restores stream filters from URL and resets them without losing the list', async () => {
  fetchStreams.mockResolvedValue(response({ content: [stream], page: {} }));
  fetchTeams.mockResolvedValue(response({ content: [], page: {} }));
  render(<MemoryRouter initialEntries={['/streams?year=2020']}><AdminStreamsPage /></MemoryRouter>);
  expect(await screen.findByRole('heading', { name: 'Ничего не найдено' })).toBeInTheDocument();
  fireEvent.click(screen.getAllByRole('button', { name: 'Сбросить фильтры' })[0]);
  expect(await screen.findByRole('link', { name: 'Открыть поток Осень' })).toBeInTheDocument();
});

test('loads every page from the admin endpoints before aggregating', async () => {
  fetchStreams.mockResolvedValueOnce(response({ content: [stream], page: { totalPages: 2 } }))
    .mockResolvedValueOnce(response({ content: [{ ...stream, id: 's2' }], page: { totalPages: 2 } }));
  fetchTeams.mockResolvedValueOnce(response({ content: [{ id: 't1' }], page: { totalPages: 2 } }))
    .mockResolvedValueOnce(response({ content: [{ id: 't2' }], page: { totalPages: 2 } }));
  const data = await loadAdminStreams();
  expect(data.streams).toHaveLength(2);
  expect(data.teams).toHaveLength(2);
  expect(fetchStreams).toHaveBeenLastCalledWith(expect.objectContaining({ admin: true, page: 1 }));
  expect(fetchTeams).toHaveBeenLastCalledWith(expect.objectContaining({ admin: true, page: 1 }));
});

test('uses real team values and does not invent missing meeting counts', () => {
  const teams = [
    { streams: [{ id: 's' }], username: 'one', meetingsCompletedCount: 2, averageGrade: '0.8', status: 'MANY_ISSUES' },
    { streams: [{ id: 's' }], username: 'one', meetingsCompletedCount: 3, averageGrade: '0.6', status: 'MANY_ISSUES', passive: true },
    { streams: [{ id: 'another' }], username: 'two', meetingsCompletedCount: 99 },
  ];
  expect(summarizeStream(stream, teams)).toEqual({ teams: 2, trackers: 1, completed: 5, average: 0.7, serious: 1 });
  expect(summarizeStream(stream, null)).toBeNull();
  expect(summarizeStream(stream, [{ streams: [{ id: 's' }] }]).completed).toBeNull();
  expect(streamIsFinished({ active: false, endDate: '2099-12-31' })).toBe(true);
  expect(streamIsFinished({ active: true, endDate: '2020-12-31' })).toBe(true);
});

test('opens a stream using the existing team-list context and handles a missing cover', async () => {
  fetchStreams.mockResolvedValue(response({ content: [stream], page: {} }));
  fetchTeams.mockResolvedValue(response({ content: [], page: {} }));
  render(<MemoryRouter><AdminStreamsPage /></MemoryRouter>);
  const link = await screen.findByRole('link', { name: 'Открыть поток Осень' });
  fireEvent.error(document.querySelector('.tm-stream-cover img'));
  expect(document.querySelector('.tm-stream-cover-placeholder')).toHaveAttribute('src', 'Заглушка для потока в TrackMe.png');
  fireEvent.click(link);
  expect(localStorage.getItem('streamId')).toBe('s');
  expect(localStorage.getItem('streamName')).toBe('Осень');
});

test('keeps the stream list usable when optional team statistics fail', async () => {
  fetchStreams.mockResolvedValue(response({ content: [stream], page: {} }));
  fetchTeams.mockRejectedValue(new Error('offline'));
  render(<MemoryRouter><AdminStreamsPage /></MemoryRouter>);
  expect(await screen.findByRole('link', { name: 'Открыть поток Осень' })).toBeInTheDocument();
  expect(screen.getByText('Показатели временно недоступны')).toBeInTheDocument();
  expect(screen.queryByText('Команд: 0 · Трекеров: 0')).not.toBeInTheDocument();
});

test('retries a failed stream request and shows a true empty state', async () => {
  fetchStreams.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(response({ content: [], page: {} }));
  fetchTeams.mockResolvedValue(response({ content: [], page: {} }));
  render(<MemoryRouter><AdminStreamsPage /></MemoryRouter>);
  expect(await screen.findByRole('alert')).toHaveTextContent('Не получилось загрузить потоки');
  fireEvent.click(screen.getByRole('button', { name: 'Повторить' }));
  expect(await screen.findByText('Пока нет потоков')).toBeInTheDocument();
});

test('opens a stream by URL, scopes teams and combines search filters', async () => {
  fetchStreams.mockResolvedValue(response({ content: [stream], page: {} }));
  fetchTeams.mockResolvedValue(response({ content: [
    { id: 'a', name: 'Альфа', username: 'one', status: 'OK', streams: [{ id: 's' }], meetingsCompletedCount: 2 },
    { id: 'b', name: 'Бета', username: 'two', status: 'MANY_ISSUES', streams: [{ id: 's' }], meetingsCompletedCount: 1 },
    { id: 'c', name: 'Чужая', streams: [{ id: 'another' }] },
  ], page: {} }));
  render(<MemoryRouter initialEntries={['/streams/s']}><Routes><Route path="/streams/:streamId" element={<AdminStreamPage />} /></Routes></MemoryRouter>);
  expect(await screen.findByRole('heading', { name: 'Осень' })).toBeInTheDocument();
  expect(screen.queryByText('Чужая')).not.toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Встречи' })).toHaveAttribute('href', '/streams/s?tab=meetings');
  expect(screen.getByRole('link', { name: 'Добавить команду' })).toHaveAttribute('href', '/teamcard/create?streamId=s');
  expect(screen.getByRole('link', { name: 'Отчёт' })).toHaveAttribute('href', '/streams/s?tab=report');
  fireEvent.change(screen.getByRole('searchbox', { name: 'Поиск по команде' }), { target: { value: 'Аль' } });
  expect(screen.getByRole('link', { name: 'Альфа' })).toBeInTheDocument();
  expect(screen.queryByRole('link', { name: 'Бета' })).not.toBeInTheDocument();
  fireEvent.change(screen.getByRole('combobox', { name: 'Статус последней встречи' }), { target: { value: 'MANY_ISSUES' } });
  expect(screen.getByText('Ничего не найдено. Измените условия поиска.')).toBeInTheDocument();
});

test('planned streams precede active ones, collapse independently and are not archived', async () => {
  fetchStreams.mockResolvedValue(response({ content: [
    { ...stream, startDate: '2000-01-01' },
    { ...stream, id: 'next', name: 'Весна', startDate: '2099-01-01', active: false },
  ] }));
  fetchTeams.mockResolvedValue(response({ content: [] }));
  render(<MemoryRouter><AdminStreamsPage /></MemoryRouter>);
  const toggle = await screen.findByRole('button', { name: 'Планируемые · 1' });
  expect(screen.getAllByRole('heading', { level: 2 }).map(node => node.textContent)).toEqual(['Планируемые · 1', 'Активные · 1']);
  expect(toggle).toHaveAttribute('aria-expanded', 'false');
  expect(screen.queryByText('Весна')).not.toBeInTheDocument();
  expect(screen.getByText('Осень')).toBeInTheDocument();
  fireEvent.click(toggle);
  expect(screen.getByText('Весна')).toBeInTheDocument();
  expect(screen.getByText('Планируется')).toBeInTheDocument();
  fireEvent.click(toggle);
  expect(screen.queryByText('Весна')).not.toBeInTheDocument();
  expect(screen.getByText('Осень')).toBeInTheDocument();
});

test('superadmin can manage completed streams', async () => {
  fetchStreams.mockResolvedValue(response({ content: [{ ...stream, startDate: '2019-01-01', endDate: '2020-01-01', active: false }] }));
  fetchTeams.mockResolvedValue(response({ content: [] }));
  render(<MemoryRouter initialEntries={['/streams/s']}><Routes><Route path="/streams/:streamId" element={<AdminStreamPage role="SUPER_ADMIN" />} /></Routes></MemoryRouter>);
  expect(await screen.findByRole('link', { name: 'Настройки' })).toHaveAttribute('href', '/streams/s?tab=settings');
  expect(screen.getByRole('link', { name: 'Добавить команду' })).toHaveAttribute('href', '/teamcard/create?streamId=s');
});

test('a completed stream does not offer settings or adding teams', async () => {
  fetchStreams.mockResolvedValue(response({ content: [{ ...stream, startDate: '2019-01-01', active: false }], page: {} }));
  fetchTeams.mockResolvedValue(response({ content: [], page: {} }));
  render(<MemoryRouter initialEntries={['/streams/s']}><Routes><Route path="/streams/:streamId" element={<AdminStreamPage />} /></Routes></MemoryRouter>);
  expect(await screen.findByRole('heading', { name: 'Осень' })).toBeInTheDocument();
  expect(screen.queryByRole('link', { name: 'Настройки' })).not.toBeInTheDocument();
  expect(screen.queryByRole('link', { name: 'Добавить команду' })).not.toBeInTheDocument();
});
