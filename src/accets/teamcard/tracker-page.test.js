import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import '@testing-library/jest-dom';
import { MemoryRouter, useLocation } from 'react-router-dom';
import TrackerPage, { teamFilters } from './TrackerPage';
import { fetchStreams, fetchTrackers, fetchUserInfo } from '../../services/requests';
import { useGetUserInfo } from '../../services/util';
import OrganizationWorkspaceContext from '../organizations/OrganizationWorkspaceContext';

jest.mock('../app-shell/AppShell', () => function Shell({ children }) { return <main>{children}</main>; });
jest.mock('../../services/util', () => ({ useGetUserInfo: jest.fn() }));
jest.mock('../../services/requests', () => ({ fetchStreams: jest.fn(), fetchTrackers: jest.fn(), fetchUserInfo: jest.fn() }));

const stream = { id: 'stream', name: 'Осень', startDate: '2025-01-01', endDate: '2099-12-31', active: true, meetingsCount: 8,
  ntiMarkets: [{ id: 'market', name: 'HealthNet', displayName: 'Хелснет' }] };
const oldStream = { ...stream, id: 'old', name: 'Архив', startDate: '2020-01-01', endDate: '2020-12-31', active: false };
const user = { username: 'admin', roles: ['ADMIN'] };
const tracker = { username: 'anna', fullName: 'Анна Смирнова', enabled: true };
const card = (id, fields = {}) => ({ id, name: `Команда ${id}`, username: 'anna', status: 'OK', enabled: true, passive: false,
  streams: [stream], averageGrade: 0.8, meetingsCompletedCount: 4, ...fields });
const paginatedCards = () => Array.from({ length: 37 }, (_, id) => {
  const group = Math.floor(id / 5);
  return card(String(id), { streams: [{ ...stream, id: `stream-${group}`, name: `Поток ${group}`,
    startDate: `2025-${String(12 - group).padStart(2, '0')}-01` }] });
});
const response = data => ({ ok: true, status: 200, json: async () => data });
const baseFilters = { query: '', status: '', stream: '', tracker: '', mine: false, username: 'admin', admin: true,
  completed: false, passive: false, markets: [], trls: [], years: [], today: '2026-11-01' };

beforeEach(() => {
  jest.clearAllMocks();
  localStorage.clear();
  sessionStorage.clear();
  useGetUserInfo.mockReturnValue(user);
  fetchStreams.mockResolvedValue(response({ content: [stream, oldStream], page: { totalPages: 1 } }));
  fetchTrackers.mockResolvedValue(response({ content: [tracker], page: { totalPages: 1 } }));
  global.fetch = jest.fn((input) => String(input).includes('/api/v1/meetings')
    ? Promise.resolve(response({ content: [], page: { totalPages: 1 } }))
    : Promise.resolve(response({ content: [card('a')], page: { totalPages: 1, totalElements: 1 } })));
});

function Location() { return <output data-testid="location">{useLocation().search}</output>; }
function NavigationState() {
  const { pathname, state } = useLocation();
  return <output data-testid="navigation-state">{JSON.stringify({ pathname, state })}</output>;
}
function mount(path = '/all-team-cards') {
  return render(<MemoryRouter initialEntries={[path]}><TrackerPage /><Location /></MemoryRouter>);
}
const teamRequests = () => global.fetch.mock.calls.filter(([input]) => String(input).includes('/team-cards?'));
const latestFilters = () => JSON.parse(teamRequests().at(-1)[1].body).filters;

test('shows full name for an assigned administrator missing from the tracker directory', async () => {
  fetchTrackers.mockResolvedValue(response({ content: [], page: { totalPages: 1 } }));
  fetchUserInfo.mockResolvedValue(response({ username: 'anna', fullName: 'Анна Смирнова' }));
  mount();
  expect(await screen.findByRole('link', { name: 'Анна Смирнова' })).toHaveAttribute('href', '/profile/anna');
  expect(screen.queryByRole('link', { name: 'anna', exact: true })).not.toBeInTheDocument();
});

test.each(['Команда a', 'Редактировать команду Команда a', 'Создать команду'])('preserves the filtered tracker list and its own profile origin when opening %s', async label => {
  render(<MemoryRouter initialEntries={[{ pathname: '/all-team-cards', search: '?username=anna&status=OK', hash: '#teams', state: { from: '/profile/anna' } }]}><TrackerPage /><NavigationState /></MemoryRouter>);
  await screen.findByRole('link', { name: 'Команда a' });
  fireEvent.click(screen.getByRole('link', { name: label }));
  const { state } = JSON.parse(screen.getByTestId('navigation-state').textContent);
  expect(state).toEqual(expect.objectContaining({ from: '/all-team-cards?username=anna&status=OK#teams', returnState: { from: '/profile/anna' }, page: 0 }));
});

test('marks only currently active streams in the stream filter', async () => {
  fetchStreams.mockResolvedValue(response({ content: [stream, { ...oldStream, active: true },
    { ...stream, id: 'future', name: 'Будущий', startDate: '2100-01-01', endDate: '2100-12-31' },
    { ...stream, id: 'disabled', name: 'Отключённый', active: false }], page: { totalPages: 1 } }));
  mount();
  await screen.findByRole('link', { name: 'Команда a' });
  fireEvent.keyDown(screen.getByRole('combobox', { name: /^Поток/ }), { key: 'Enter' });
  const menu = screen.getByRole('listbox');
  expect(within(menu).getByRole('option', { name: 'Осень' })).toHaveAccessibleDescription('Активный поток');
  for (const name of ['Все потоки', 'Архив', 'Будущий', 'Отключённый']) {
    expect(within(menu).getByRole('option', { name })).not.toHaveAttribute('aria-describedby');
  }
});

test('builds actual backend filters while preserving tracker scope and all multi-value filters', () => {
  const filters = teamFilters({ ...baseFilters, query: ' альфа ', tracker: 'anna', mine: true,
    status: 'WITH_ISSUES', stream: 'Осень', markets: ['HealthNet'], trls: ['0-2', '3-5'], years: ['2026'] });
  expect(filters).toContainEqual({ fieldName: 'username', type: 'EQ', value: 'anna' });
  expect(filters).toContainEqual({ fieldName: 'name', type: 'LIKE', value: 'альфа' });
  expect(filters).toContainEqual({ fieldName: 'readinessLevel', type: 'IN', values: ['0-2', '3-5'] });
  expect(filters).toContainEqual({ fieldName: 'streams.year', type: 'IN', values: ['2026'] });
  expect(filters).toContainEqual({ fieldName: 'streams.endDate', type: 'GTE', value: '2026-11-01' });
  expect(filters.some(filter => ['streams.id', 'streams.active', 'passive'].includes(filter.fieldName))).toBe(false);
  expect(filters).toContainEqual({ fieldName: 'streams.name', type: 'EQ', value: 'Осень' });
  expect(teamFilters({ ...baseFilters, username: 'anna', admin: false, tracker: 'other' }))
    .toContainEqual({ fieldName: 'username', type: 'EQ', value: 'anna' });
});

test('renders grouped administrative rows, real counts, profile links and edit links', async () => {
  mount();
  const teamLink = await screen.findByRole('link', { name: 'Команда a' });
  expect(teamLink).toHaveAttribute('href', '/teamcard/a');
  expect(screen.getByRole('heading', { name: /Осень/ })).toBeInTheDocument();
  expect(await screen.findByRole('link', { name: 'Анна Смирнова' })).toHaveAttribute('href', '/profile/anna');
  expect(screen.getByText('Всего команд: 1')).toBeInTheDocument();
  expect(screen.getByText('4 из 8')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Редактировать команду Команда a' })).toHaveAttribute('href', '/teamcard/a/edit');
  expect(await screen.findByText('Не запланирована')).toBeInTheDocument();
  expect(new URL(teamRequests()[0][0]).pathname).toBe('/backend/api/v1/admin/team-cards');
});

test('gives the overlord the administrative team view inside an organization workspace', async () => {
  useGetUserInfo.mockReturnValue({ ...user, roles: ['OVERLORD'] });
  render(<MemoryRouter initialEntries={['/all-team-cards']}><OrganizationWorkspaceContext.Provider value={{ organization: { id: 'org' } }}><TrackerPage /></OrganizationWorkspaceContext.Provider></MemoryRouter>);
  await screen.findByRole('link', { name: 'Команда a' });
  expect(screen.getByRole('columnheader', { name: 'Трекер' })).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Команды', exact: true })).toBeInTheDocument();
  expect(new URL(teamRequests()[0][0]).pathname).toBe('/backend/api/v1/admin/team-cards');
});

test.each([['ADMIN', 7], ['TRACKER', 6]])('shares the column structure across streams for %s despite different content lengths', async (role, columns) => {
  useGetUserInfo.mockReturnValue({ ...user, roles: [role] });
  const otherStream = { ...stream, id: 'other', name: 'Второй поток', startDate: '2025-02-01' };
  fetchStreams.mockResolvedValue(response({ content: [stream, otherStream], page: { totalPages: 1 } }));
  global.fetch = jest.fn(input => String(input).includes('/api/v1/meetings')
    ? Promise.resolve(response({ content: [], page: { totalPages: 1 } }))
    : Promise.resolve(response({ content: [card('short', { name: 'Я' }), card('long', {
      name: 'ОченьДлинноеНазваниеКомандыБезПробелов'.repeat(4), username: 'ОченьДлинныйНикТрекера'.repeat(4), streams: [otherStream],
    })], page: { totalPages: 1, totalElements: 2 } })));
  mount(role === 'TRACKER' ? '/team-cards' : '/all-team-cards');
  await screen.findByRole('link', { name: 'Я' });
  const tables = screen.getAllByRole('table');
  expect(tables).toHaveLength(2);
  // Column groups have no accessible role; inspect their shared sizing structure directly.
  // eslint-disable-next-line testing-library/no-node-access
  const structure = table => [...table.querySelectorAll('colgroup col')].map(col => col.className);
  expect(structure(tables[0])).toHaveLength(columns);
  expect(structure(tables[0])).toEqual(structure(tables[1]));
  for (const table of tables) expect(within(table).getAllByRole('columnheader')).toHaveLength(columns);
});

test('respects tracker username from URL independently of old remembered stream and keeps it when clearing filters', async () => {
  localStorage.setItem('streamId', 'old');
  mount('/all-team-cards?username=anna&q=Команда');
  await screen.findByRole('link', { name: 'Команда a' });
  expect(latestFilters()).toContainEqual({ fieldName: 'username', type: 'EQ', value: 'anna' });
  expect(latestFilters().some(filter => filter.fieldName === 'streams.id')).toBe(false);
  fireEvent.click(screen.getByRole('button', { name: 'Сбросить фильтры' }));
  await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('?username=anna'));
  expect(latestFilters()).toContainEqual({ fieldName: 'username', type: 'EQ', value: 'anna' });
  expect(latestFilters().some(filter => filter.fieldName === 'name')).toBe(false);
});

test('preserves the current stream for a legacy scoped entry but lets the user explicitly choose all streams', async () => {
  localStorage.setItem('streamId', 'stream');
  mount('/team-cards');
  await screen.findByRole('link', { name: 'Команда a' });
  expect(latestFilters()).toContainEqual({ fieldName: 'streams.name', type: 'EQ', value: 'Осень' });
  fireEvent.change(screen.getByRole('combobox', { name: 'Поток' }), { target: { value: '' } });
  await waitFor(() => expect(latestFilters().some(filter => filter.fieldName === 'streams.name')).toBe(false));
});

test('workspace ignores a legacy stream written by another organization tab', async () => {
  localStorage.setItem('streamId', 'foreign-stream');
  render(<MemoryRouter initialEntries={['/team-cards']}><OrganizationWorkspaceContext.Provider value={{ organization: { id: 'one' } }}><TrackerPage /></OrganizationWorkspaceContext.Provider></MemoryRouter>);
  expect(await screen.findByRole('link', { name: 'Команда a' })).toBeInTheDocument();
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  expect(latestFilters().some(filter => filter.fieldName === 'streams.name')).toBe(false);
});

test('teams are visible even when the assigned profile never responds', async () => {
  fetchTrackers.mockResolvedValue(response({ content: [], page: { totalPages: 1 } }));
  fetchUserInfo.mockImplementation(() => new Promise(() => {}));
  const { unmount } = mount();
  expect(await screen.findByRole('link', { name: 'Команда a' })).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Имя не указано' })).toBeInTheDocument();
  unmount();
});

test('uses the tracker-scoped endpoint and current user filter for a tracker', async () => {
  useGetUserInfo.mockReturnValue({ username: 'anna', roles: ['ROLE_TRACKER'] });
  mount();
  await screen.findByRole('link', { name: 'Команда a' });
  expect(new URL(teamRequests()[0][0]).pathname).toBe('/backend/api/v1/team-cards');
  expect(latestFilters()).toContainEqual({ fieldName: 'username', type: 'EQ', value: 'anna' });
  expect(fetchTrackers).not.toHaveBeenCalled();
});

test('ignores stale expansion, shows five rows and can expand and collapse without hiding the stream', async () => {
  sessionStorage.setItem('trackme.teamGroups.expanded', JSON.stringify({ stream: true }));
  global.fetch.mockImplementation(input => String(input).includes('/api/v1/meetings') ? Promise.resolve(response({ content: [] }))
    : Promise.resolve(response({ content: [1, 2, 3, 4, 5, 6, 7].map(id => card(String(id))), page: { totalPages: 1, totalElements: 7 } })));
  mount();
  await screen.findByRole('link', { name: 'Команда 1' });
  expect(screen.queryByRole('link', { name: 'Команда 6' })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Показать ещё 2 команд' }));
  expect(screen.getByRole('link', { name: 'Команда 6' })).toBeInTheDocument();
  const collapse = screen.getByRole('button', { name: 'Свернуть до 5 команд' });
  expect(collapse).toHaveAttribute('aria-expanded', 'true');
  fireEvent.click(collapse);
  expect(screen.queryByRole('link', { name: 'Команда 6' })).not.toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Команда 1' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /Осень/ })).toHaveAttribute('aria-expanded', 'true');
  expect(screen.getByRole('button', { name: 'Показать ещё 2 команд' })).toHaveAttribute('aria-expanded', 'false');
});

test('restores expansion only when returning to the saved card in the same list', async () => {
  sessionStorage.setItem('trackerPageState', JSON.stringify({ path: '/all-team-cards', page: 0, cardId: '6', expanded: { stream: true } }));
  global.fetch.mockImplementation(input => String(input).includes('/api/v1/meetings') ? Promise.resolve(response({ content: [] }))
    : Promise.resolve(response({ content: [1, 2, 3, 4, 5, 6, 7].map(id => card(String(id))), page: { totalPages: 1 } })));
  mount();
  expect(await screen.findByRole('link', { name: 'Команда 6' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('link', { name: 'Команда 6' }));
  expect(JSON.parse(sessionStorage.getItem('trackerPageState')).expanded).toEqual({ stream: true });
});

test('remembers collapsed groups and restores card navigation state', async () => {
  mount();
  const team = await screen.findByRole('link', { name: 'Команда a' });
  fireEvent.click(team);
  expect(JSON.parse(sessionStorage.getItem('trackerPageState'))).toMatchObject({ page: 0, cardId: 'a', path: '/all-team-cards' });
  fireEvent.click(await screen.findByRole('button', { name: /Осень/ }));
  expect(screen.queryByRole('link', { name: 'Команда a' })).not.toBeInTheDocument();
  expect(JSON.parse(sessionStorage.getItem('trackme.teamGroups.collapsed')).stream).toBe(true);
});

test('updates search immediately, resets the page and preserves filters in pagination requests', async () => {
  global.fetch.mockImplementation(input => String(input).includes('/api/v1/meetings') ? Promise.resolve(response({ content: [] }))
    : Promise.resolve(response({ content: paginatedCards().map(team => ({ ...team, status: 'WITH_ISSUES' })), page: { totalPages: 1, totalElements: 37 } })));
  mount('/all-team-cards?status=WITH_ISSUES&page=1');
  await screen.findByRole('link', { name: 'Команда 15' });
  expect(new URL(teamRequests()[0][0]).searchParams.get('page')).toBe('0');
  fireEvent.change(screen.getByRole('searchbox', { name: 'Поиск команды' }), { target: { value: 'альфа' } });
  await waitFor(() => expect(new URL(teamRequests().at(-1)[0]).searchParams.get('page')).toBe('0'));
  expect(latestFilters()).toContainEqual({ fieldName: 'name', type: 'LIKE', value: 'альфа' });
  expect(screen.getByTestId('location')).toHaveTextContent('status=WITH_ISSUES');
  expect(await screen.findByRole('button', { name: 'Далее' })).toBeEnabled();
  const requestsBeforePageChange = teamRequests().length;
  fireEvent.click(screen.getByRole('button', { name: 'Далее' }));
  await screen.findByText('Страница 2 из 3');
  expect(teamRequests()).toHaveLength(requestsBeforePageChange);
  expect(latestFilters()).toContainEqual({ fieldName: 'name', type: 'LIKE', value: 'альфа' });
});

test('toggles complete, passive and own-team filters without dropping other filters', async () => {
  mount('/all-team-cards?status=OK');
  await screen.findByRole('link', { name: 'Команда a' });
  fireEvent.click(screen.getByRole('checkbox', { name: 'Показывать завершённые потоки' }));
  await waitFor(() => expect(latestFilters().some(filter => filter.fieldName === 'streams.active')).toBe(false));
  fireEvent.click(screen.getByRole('checkbox', { name: 'Показывать отчисленные команды' }));
  await waitFor(() => expect(latestFilters().some(filter => filter.fieldName === 'passive')).toBe(false));
  fireEvent.click(screen.getByRole('checkbox', { name: 'Только где я трекер' }));
  await waitFor(() => expect(latestFilters()).toContainEqual({ fieldName: 'username', type: 'EQ', value: 'admin' }));
  expect(screen.getByTestId('location')).toHaveTextContent('status=OK');
});

test('adds market, TRL and year filters from the filter panel', async () => {
  mount();
  await screen.findByRole('link', { name: 'Команда a' });
  fireEvent.click(screen.getByText('Фильтры', { selector: 'summary' }));
  fireEvent.click(await screen.findByRole('checkbox', { name: 'Хелснет' }));
  fireEvent.click(screen.getByRole('checkbox', { name: '3-5' }));
  fireEvent.click(screen.getByRole('checkbox', { name: '2025' }));
  await waitFor(() => expect(latestFilters()).toContainEqual({ fieldName: 'streams.year', type: 'IN', values: ['2025'] }));
  expect(latestFilters()).toContainEqual({ fieldName: 'ntiMarkets.name', type: 'IN', values: ['HealthNet'] });
  expect(latestFilters()).toContainEqual({ fieldName: 'readinessLevel', type: 'IN', values: ['3-5'] });
});

test.each(['ADMIN', 'SUPER_ADMIN', 'TRACKER'])('shows completion only in the stream heading and keeps expulsion beside the team name for %s', async role => {
  useGetUserInfo.mockReturnValue({ ...user, roles: [role] });
  global.fetch.mockImplementation(input => String(input).includes('/api/v1/meetings') ? Promise.resolve(response({ content: [] }))
    : Promise.resolve(response({ content: [card('a', { enabled: false }), card('b', { passive: true }), card('c', { streams: [oldStream] })] })));
  mount('/all-team-cards?completed=1&passive=1');
  await screen.findByRole('link', { name: 'Команда a' });
  expect(screen.queryByText('Поток завершён')).not.toBeInTheDocument();
  expect(screen.getByRole('heading', { name: /Архив.*Завершён/ })).toBeInTheDocument();
  expect(screen.queryByText('Завершена')).not.toBeInTheDocument();
  expect(screen.getByText('Отчислена')).toBeInTheDocument();
  const expelledRow = screen.getByRole('row', { name: /Команда b/ });
  expect(within(expelledRow).getByRole('cell', { name: 'Всё хорошо' })).toBeInTheDocument();
  expect(within(expelledRow).getByRole('rowheader')).toHaveTextContent('Отчислена');
  expect(Boolean(screen.queryByRole('link', { name: 'Редактировать команду Команда c' }))).toBe(role === 'SUPER_ADMIN');
});

test('does not mark a future inactive stream or disabled card as a completed stream', async () => {
  const future = { ...stream, id: 'future', startDate: '2098-01-01', active: false };
  fetchStreams.mockResolvedValue(response({ content: [future], page: { totalPages: 1 } }));
  global.fetch.mockImplementation(input => String(input).includes('/api/v1/meetings') ? Promise.resolve(response({ content: [] }))
    : Promise.resolve(response({ content: [card('future', { streams: [future], enabled: false, status: 'WITH_ISSUES' })] })));
  mount('/all-team-cards');
  await screen.findByRole('link', { name: 'Команда future' });
  expect(screen.queryByText('Поток завершён')).not.toBeInTheDocument();
  expect(screen.getByRole('cell', { name: 'Есть проблемы' })).toBeInTheDocument();
  expect(latestFilters().some(filter => filter.fieldName === 'streams.startDate')).toBe(false);
  expect(latestFilters()).toContainEqual(expect.objectContaining({ fieldName: 'streams.endDate', type: 'GTE' }));
});

test('hides expelled teams by default and places them below active teams with accurate counts when enabled', async () => {
  const teams = [card('beta', { name: 'Команда Бета', averageGrade: 5 }),
    card('expelled', { name: 'Команда Отчисленная', averageGrade: 9, passive: true }),
    card('alpha', { name: 'Команда Альфа', averageGrade: 5 })];
  global.fetch.mockImplementation(input => String(input).includes('/api/v1/meetings') ? Promise.resolve(response({ content: [] }))
    : Promise.resolve(response({ content: teams })));
  mount('/all-team-cards?status=OK&q=Команда');
  expect(await screen.findByText('Всего команд: 2')).toBeInTheDocument();
  const toggle = screen.getByRole('checkbox', { name: 'Показывать отчисленные команды' });
  expect(toggle).not.toBeChecked();
  expect(screen.queryByRole('link', { name: 'Команда Отчисленная' })).not.toBeInTheDocument();
  fireEvent.click(toggle);
  expect(await screen.findByText('Всего команд: 3')).toBeInTheDocument();
  expect(screen.getAllByRole('link', { name: /^Команда / }).map(link => link.textContent)).toEqual(['Команда Альфа', 'Команда Бета', 'Команда Отчисленная']);
  expect(screen.getByText('Отчислена')).toHaveClass('tm-team-lifecycle');
  expect(screen.getByTestId('location')).toHaveTextContent('status=OK');
  expect(latestFilters()).toContainEqual({ fieldName: 'name', type: 'LIKE', value: 'Команда' });
  fireEvent.click(toggle);
  expect(await screen.findByText('Всего команд: 2')).toBeInTheDocument();
  expect(screen.queryByText('Отчислена')).not.toBeInTheDocument();
});

test('expelled filtering is applied before whole-stream pagination and resets a later page without losing filters', async () => {
  const streams = Array.from({ length: 4 }, (_, index) => ({ ...stream, id: `s${index}`, name: `Поток ${index}`, startDate: `2025-0${4 - index}-01` }));
  const teams = streams.map((item, index) => card(`team-${index}`, { streams: [item], passive: index === 3 }));
  fetchStreams.mockResolvedValue(response({ content: streams }));
  global.fetch.mockImplementation(input => String(input).includes('/api/v1/meetings') ? Promise.resolve(response({ content: [] }))
    : Promise.resolve(response({ content: teams })));
  mount('/all-team-cards?status=OK&q=Команда');
  expect(await screen.findByText('Всего команд: 3')).toBeInTheDocument();
  expect(screen.queryByRole('navigation', { name: 'Страницы команд' })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('checkbox', { name: 'Показывать отчисленные команды' }));
  await screen.findByText('Всего команд: 4');
  fireEvent.click(screen.getByRole('button', { name: 'Далее' }));
  expect(await screen.findByRole('link', { name: 'Команда team-3' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('checkbox', { name: 'Показывать отчисленные команды' }));
  expect(await screen.findByText('Всего команд: 3')).toBeInTheDocument();
  expect(screen.queryByRole('link', { name: 'Команда team-3' })).not.toBeInTheDocument();
  expect(screen.queryByRole('navigation', { name: 'Страницы команд' })).not.toBeInTheDocument();
  expect(screen.getByTestId('location')).toHaveTextContent('status=OK');
  expect(screen.getByTestId('location')).toHaveTextContent('q=');
  expect(screen.getByTestId('location')).not.toHaveTextContent('page=');
});

test('does not turn a failed meeting lookup into a fictitious unscheduled meeting', async () => {
  global.fetch.mockImplementation(input => String(input).includes('/api/v1/meetings') ? Promise.resolve({ ok: false, status: 503 })
    : Promise.resolve(response({ content: [card('a')] })));
  mount();
  await screen.findByRole('link', { name: 'Команда a' });
  await waitFor(() => expect(global.fetch).toHaveBeenCalledTimes(2));
  expect(screen.queryByText('Не запланирована')).not.toBeInTheDocument();
});

test('reads all needed meeting pages before determining the next meeting', async () => {
  global.fetch.mockImplementation(input => {
    const url = new URL(input);
    if (url.pathname.endsWith('/meetings')) return Promise.resolve(response({
      content: url.searchParams.get('page') === '0' ? [{ status: 'FINALLY_COMPLETED', startDate: '2020-01-01T12:00:00Z' }]
        : [{ status: 'SCHEDULED', startDate: '2099-11-01T15:00:00Z' }],
      page: { totalPages: 2 },
    }));
    return Promise.resolve(response({ content: [card('a')] }));
  });
  mount();
  await screen.findByRole('link', { name: 'Команда a' });
  expect(await screen.findByText(/1 нояб/)).toBeInTheDocument();
  expect(global.fetch.mock.calls.filter(([input]) => String(input).includes('/meetings?'))).toHaveLength(2);
});

test('expires cached meeting history when the scheduled next meeting has started', async () => {
  jest.useFakeTimers({ advanceTimers: true });
  try {
    jest.setSystemTime(new Date('2026-11-01T10:00:00Z'));
    let history = [{ status: 'SCHEDULED', startDate: '2026-11-01T11:00:00Z' }];
    global.fetch.mockImplementation(input => String(input).includes('/api/v1/meetings')
      ? Promise.resolve(response({ content: history })) : Promise.resolve(response({ content: [card('a')] })));
    mount();
    await screen.findByText(/1 нояб/);
    history = [{ status: 'COMPLETED', teamStatus: 'WITH_ISSUES', startDate: '2026-11-01T11:00:00Z' }];
    jest.setSystemTime(new Date('2026-11-01T12:00:00Z'));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Показывать отчисленные команды' }));
    expect(await screen.findByRole('cell', { name: 'Есть проблемы' })).toBeInTheDocument();
    expect(screen.getByText('Не запланирована')).toBeInTheDocument();
    expect(global.fetch.mock.calls.filter(([input]) => String(input).includes('/meetings?'))).toHaveLength(2);
    expect(teamRequests()).toHaveLength(1);
  } finally { jest.useRealTimers(); }
});

test('status filter fails visibly when any meeting history fails and recovers after retry', async () => {
  let failed = true;
  global.fetch.mockImplementation(input => String(input).includes('/api/v1/meetings')
    ? Promise.resolve(failed ? { ok: false, status: 503 } : response({ content: [
      { status: 'COMPLETED', teamStatus: 'WITH_ISSUES', startDate: '2025-11-02' },
    ] })) : Promise.resolve(response({ content: [card('a', { status: 'OK' })] })));
  mount('/all-team-cards?status=WITH_ISSUES');
  const error = await screen.findByRole('alert');
  expect(error).toHaveTextContent('Не удалось загрузить встречи для фильтра по статусу');
  expect(screen.queryByText('Команд пока нет')).not.toBeInTheDocument();
  expect(screen.queryByRole('link', { name: 'Команда a' })).not.toBeInTheDocument();
  failed = false;
  fireEvent.click(within(error).getByRole('button', { name: 'Повторить' }));
  expect(await screen.findByRole('link', { name: 'Команда a' })).toBeInTheDocument();
  expect(screen.getByRole('cell', { name: 'Есть проблемы' })).toBeInTheDocument();
  expect(screen.getByTestId('location')).toHaveTextContent('status=WITH_ISSUES');
});

test('retries failed team loading and preserves query parameters', async () => {
  global.fetch.mockResolvedValueOnce({ ok: false, status: 500 });
  mount('/all-team-cards?q=альфа');
  const error = await screen.findByRole('alert');
  fireEvent.click(within(error).getByRole('button', { name: 'Повторить' }));
  expect(await screen.findByRole('link', { name: 'Команда a' })).toBeInTheDocument();
  expect(latestFilters()).toContainEqual({ fieldName: 'name', type: 'LIKE', value: 'альфа' });
});

test('refreshes on returning to the tab without resetting filters', async () => {
  global.fetch.mockImplementation(input => String(input).includes('/api/v1/meetings') ? Promise.resolve(response({ content: [
    { status: 'COMPLETED', teamStatus: 'WITH_ISSUES', startDate: '2025-11-02' },
    { status: 'COMPLETED', teamStatus: 'OK', startDate: '2025-11-01' },
  ] })) : Promise.resolve(response({ content: [card('a')] })));
  mount('/all-team-cards?status=WITH_ISSUES');
  await screen.findByRole('link', { name: 'Команда a' });
  expect(screen.getByRole('cell', { name: 'Есть проблемы' })).toBeInTheDocument();
  Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
  fireEvent(document, new Event('visibilitychange'));
  await waitFor(() => expect(teamRequests()).toHaveLength(2));
  expect(latestFilters().some(filter => filter.fieldName === 'status')).toBe(false);
  expect(screen.getByTestId('location')).toHaveTextContent('status=WITH_ISSUES');
});

test('returns an out-of-range URL page to the last actual page instead of showing an impossible pager', async () => {
  global.fetch.mockImplementation(input => String(input).includes('/api/v1/meetings') ? Promise.resolve(response({ content: [] }))
    : Promise.resolve(response({ content: paginatedCards(), page: { totalPages: 1, totalElements: 37 } })));
  mount('/all-team-cards?page=99');
  await screen.findByRole('link', { name: 'Команда 36' });
  expect(new URL(teamRequests().at(-1)[0]).searchParams.get('page')).toBe('0');
  expect(screen.getByText('Страница 3 из 3')).toBeInTheDocument();
});

test('shows three complete streams on each page', async () => {
  global.fetch.mockImplementation(input => String(input).includes('/api/v1/meetings') ? Promise.resolve(response({ content: [] }))
    : Promise.resolve(response({ content: paginatedCards(), page: { totalPages: 1, totalElements: 37 } })));
  mount();
  await screen.findByRole('link', { name: 'Команда 0' });
  expect(screen.getByRole('heading', { name: /Поток 0/ })).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: /Поток 1/ })).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: /Поток 2/ })).toBeInTheDocument();
  expect(screen.queryByRole('heading', { name: /Поток 3/ })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Далее' }));
  expect(await screen.findByRole('link', { name: 'Команда 15' })).toBeInTheDocument();
  expect(screen.queryByRole('heading', { name: /Поток 0/ })).not.toBeInTheDocument();
});

test('keeps a stream larger than the old page limit together and expands all its teams', async () => {
  global.fetch.mockImplementation(input => String(input).includes('/api/v1/meetings') ? Promise.resolve(response({ content: [] }))
    : Promise.resolve(response({ content: Array.from({ length: 37 }, (_, id) => card(String(id))), page: { totalPages: 1, totalElements: 37 } })));
  mount('/all-team-cards?page=1');
  expect(await screen.findByRole('link', { name: 'Команда 0' })).toBeInTheDocument();
  expect(screen.queryByRole('navigation', { name: 'Страницы команд' })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Показать ещё 32 команд' }));
  expect(screen.getByRole('link', { name: 'Команда 36' })).toBeInTheDocument();
  expect(screen.getByTestId('location')).toHaveTextContent('page=0');
});

test('scrolls only after another page has rendered, not on return or same-page actions', async () => {
  const scroll = jest.fn();
  const original = Element.prototype.scrollIntoView;
  Element.prototype.scrollIntoView = scroll;
  try {
    global.fetch.mockImplementation(input => String(input).includes('/api/v1/meetings') ? Promise.resolve(response({ content: [] }))
      : Promise.resolve(response({ content: paginatedCards(), page: { totalPages: 1 } })));
    mount('/all-team-cards?page=1&status=OK');
    await screen.findByRole('link', { name: 'Команда 15' });
    expect(scroll).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Далее' }));
    await screen.findByRole('link', { name: 'Команда 30' });
    expect(scroll).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Назад' }));
    await screen.findByRole('link', { name: 'Команда 15' });
    expect(scroll).toHaveBeenCalledTimes(2);
    fireEvent.click(screen.getByRole('button', { name: /Поток 3/ }));
    expect(scroll).toHaveBeenCalledTimes(2);
    fireEvent.click(screen.getByRole('button', { name: /Поток 3/ }));
    fireEvent.click(screen.getByRole('link', { name: 'Команда 15' }));
    expect(JSON.parse(sessionStorage.getItem('trackerPageState')).path).toBe('/all-team-cards?page=1&status=OK');
  } finally {
    Element.prototype.scrollIntoView = original;
  }
});

test('restores the saved team on its original page without a pagination reset to the top', async () => {
  const scroll = jest.fn();
  const original = Element.prototype.scrollIntoView;
  Element.prototype.scrollIntoView = scroll;
  try {
    sessionStorage.setItem('trackerPageState', JSON.stringify({ page: 1, path: '/all-team-cards?page=1&status=OK', cardId: '19', expanded: {} }));
    global.fetch.mockImplementation(input => String(input).includes('/api/v1/meetings') ? Promise.resolve(response({ content: [] }))
      : Promise.resolve(response({ content: paginatedCards(), page: { totalPages: 1 } })));
    mount('/all-team-cards?page=1&status=OK');
    const team = await screen.findByRole('link', { name: 'Команда 19' });
    expect(scroll).toHaveBeenCalledTimes(1);
    expect(scroll).toHaveBeenCalledWith({ block: 'center' });
    expect(scroll.mock.instances[0]).toContainElement(team);
    expect(screen.getByText('Страница 2 из 3')).toBeInTheDocument();
    expect(screen.getByTestId('location')).toHaveTextContent('page=1&status=OK');
    expect(sessionStorage.getItem('trackerPageState')).toBeNull();
  } finally {
    Element.prototype.scrollIntoView = original;
  }
});
