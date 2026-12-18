import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';
import { MemoryRouter, useNavigate } from 'react-router-dom';
import TeamCard from './team-card-create';
import { fetchStreams, fetchTrackers, fetchUserInfo } from '../../services/requests';

jest.mock('../app-shell/AppShell', () => function Shell({ children }) { return <main>{children}</main>; });
jest.mock('react-router-dom', () => ({ ...jest.requireActual('react-router-dom'), useNavigate: jest.fn() }));
jest.mock('../../services/requests', () => ({ fetchStreams: jest.fn(), fetchTrackers: jest.fn(), fetchUserInfo: jest.fn() }));

const currentUser = { username: 'anna', fullName: 'Анна Смирнова', roles: ['TRACKER'] };
const markets = [1, 2, 3, 4].map(id => ({ id: String(id), displayName: `Рынок ${id}` }));
const stream = { id: 'stream', name: 'Осень', active: true, endDate: '2099-12-31', ntiMarkets: markets };
const tracker = { id: 'tracker', username: 'ivan', fullName: 'Иван Петров', enabled: true };
const response = data => ({ ok: true, status: 200, json: async () => data });
let navigate;

beforeEach(() => {
  jest.clearAllMocks();
  navigate = jest.fn();
  useNavigate.mockReturnValue(navigate);
  fetchUserInfo.mockResolvedValue(response(currentUser));
  fetchStreams.mockResolvedValue(response({ content: [stream], page: { totalPages: 1 } }));
  fetchTrackers.mockResolvedValue(response({ content: [tracker], page: { totalPages: 1 } }));
  global.fetch = jest.fn().mockResolvedValue(response({ id: 'new-team' }));
});

function mount(props = {}) {
  return render(<MemoryRouter><TeamCard {...props} /></MemoryRouter>);
}

async function fill({ admin = false } = {}) {
  const streamSelect = await screen.findByRole('combobox', { name: 'Поток *' });
  fireEvent.change(streamSelect, { target: { value: 'stream' } });
  fireEvent.change(screen.getByRole('textbox', { name: 'Название команды *' }), { target: { value: 'Нейросканер' } });
  if (admin) {
    fireEvent.change(screen.getByRole('searchbox', { name: 'Трекер *' }), { target: { value: 'Иван' } });
    fireEvent.click(screen.getByRole('button', { name: 'Иван Петров @ivan' }));
  }
  fireEvent.click(screen.getByText('Выберите рынки'));
  fireEvent.click(screen.getByRole('checkbox', { name: 'Рынок 1' }));
  fireEvent.change(screen.getByRole('combobox', { name: 'Уровень TRL *' }), { target: { value: '3-5' } });
  fireEvent.change(screen.getByRole('textbox', { name: 'Ссылка на комнату для встреч *' }), { target: { value: 'https://meet.example.com/room' } });
}

test('preselects an active stream from the surrounding stream page and assigns the tracker automatically', async () => {
  mount({ initialStreamId: 'stream' });
  expect(await screen.findByRole('combobox', { name: 'Поток *' })).toHaveValue('stream');
  expect(screen.getByRole('textbox', { name: 'Трекер' })).toHaveValue('Вы — Анна Смирнова');
  expect(fetchTrackers).not.toHaveBeenCalled();
});

test.each(['ADMIN', 'SUPER_ADMIN'])('%s can select planned streams but not archived ones', async role => {
  fetchUserInfo.mockResolvedValue(response({ ...currentUser, roles: [role] }));
  fetchStreams.mockResolvedValue(response({ content: [
    { ...stream, id: 'next', startDate: '2099-01-01', active: false },
    { ...stream, id: 'old', name: 'Архив', endDate: '2020-01-01', active: false },
  ] }));
  mount({ initialStreamId: 'old' });
  expect(await screen.findByRole('combobox', { name: 'Поток *' })).toHaveValue('');
  expect(screen.queryByRole('option', { name: 'Архив' })).not.toBeInTheDocument();
  expect(screen.getByRole('option', { name: 'Осень' })).toHaveValue('next');
});

test('does not offer completed or inactive streams and reads every stream page', async () => {
  fetchStreams.mockResolvedValueOnce(response({ content: [stream, { ...stream, id: 'inactive', name: 'Неактивный', active: false }], page: { totalPages: 2 } }))
    .mockResolvedValueOnce(response({ content: [{ ...stream, id: 'old', name: 'Завершённый', endDate: '2020-01-01' }], page: { totalPages: 2 } }));
  mount({ initialStreamId: 'old' });
  const select = await screen.findByRole('combobox', { name: 'Поток *' });
  expect(select).toHaveValue('');
  expect(screen.queryByRole('option', { name: 'Неактивный' })).not.toBeInTheDocument();
  expect(screen.queryByRole('option', { name: 'Завершённый' })).not.toBeInTheDocument();
  expect(fetchStreams).toHaveBeenCalledTimes(2);
});

test('requires every mandatory field and focuses the stream before making any write', async () => {
  mount();
  await screen.findByRole('combobox', { name: 'Поток *' });
  fireEvent.click(screen.getByRole('button', { name: 'Создать команду' }));
  expect(screen.getByRole('alert')).toHaveTextContent('Проверьте выделенные поля');
  expect(screen.getByRole('combobox', { name: 'Поток *' })).toHaveFocus();
  expect(global.fetch).not.toHaveBeenCalled();
});

test('allows only three markets and resets dependent markets when switching streams', async () => {
  fetchStreams.mockResolvedValue(response({ content: [stream, { ...stream, id: 'second', name: 'Второй', ntiMarkets: [markets[3]] }] }));
  mount();
  await fill();
  fireEvent.click(screen.getByRole('checkbox', { name: 'Рынок 2' }));
  fireEvent.click(screen.getByRole('checkbox', { name: 'Рынок 3' }));
  fireEvent.click(screen.getByRole('checkbox', { name: 'Рынок 4' }));
  expect(screen.getByRole('checkbox', { name: 'Рынок 4' })).not.toBeChecked();
  expect(screen.getByText('Нельзя выбрать больше 3 рынков НТИ')).toBeInTheDocument();
  fireEvent.change(screen.getByRole('combobox', { name: 'Поток *' }), { target: { value: 'second' } });
  fireEvent.click(screen.getByText('Выберите рынки'));
  expect(screen.queryByRole('checkbox', { name: 'Рынок 1' })).not.toBeInTheDocument();
  expect(screen.getByRole('checkbox', { name: 'Рынок 4' })).not.toBeChecked();
});

test('creates a tracker team with the existing payload and without an administrator username query', async () => {
  mount();
  await fill();
  fireEvent.click(screen.getByRole('button', { name: 'Создать команду' }));
  await waitFor(() => expect(navigate).toHaveBeenCalledWith('/teamcard/new-team', { replace: true, state: { from: '/team-cards', streamId: 'stream' } }));
  const [url, options] = global.fetch.mock.calls[0];
  expect(new URL(url).pathname).toBe('/backend/api/v1/team-card');
  expect(new URL(url).searchParams.has('username')).toBe(false);
  expect(options.credentials).toBe('include');
  expect(JSON.parse(options.body)).toEqual({ name: 'Нейросканер', description: '', meetingRoomLink: 'https://meet.example.com/room',
    ntiMarketIds: ['1'], readinessLevel: '3-5', trackerFullName: 'Анна Смирнова' });
});

test('uses only active trackers and the administrator creation endpoint', async () => {
  fetchUserInfo.mockResolvedValue(response({ ...currentUser, roles: ['ROLE_ADMIN'] }));
  fetchTrackers.mockResolvedValue(response({ content: [tracker, { ...tracker, username: 'disabled', fullName: 'Отключённый', enabled: false }] }));
  mount();
  await fill({ admin: true });
  expect(screen.queryByRole('button', { name: 'Отключённый (@disabled)' })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Создать команду' }));
  await waitFor(() => expect(navigate).toHaveBeenCalled());
  const url = new URL(global.fetch.mock.calls[0][0]);
  expect(url.pathname).toBe('/backend/api/v1/admin/team-card');
  expect(url.searchParams.get('username')).toBe('ivan');
  expect(fetchStreams.mock.calls[0][0].admin).toBe(true);
});

test('does not accept a typed tracker that is not in the active catalog', async () => {
  fetchUserInfo.mockResolvedValue(response({ ...currentUser, roles: ['ADMIN'] }));
  mount();
  await fill({ admin: true });
  fireEvent.change(screen.getByRole('searchbox', { name: 'Трекер *' }), { target: { value: 'Неизвестный' } });
  fireEvent.click(screen.getByRole('button', { name: 'Создать команду' }));
  expect(screen.getByText('Выберите трекера из списка')).toBeInTheDocument();
  expect(global.fetch).not.toHaveBeenCalled();
});

test('searches trackers by name and login across loaded pages, then selects with the keyboard', async () => {
  fetchUserInfo.mockResolvedValue(response({ ...currentUser, roles: ['ADMIN'] }));
  fetchTrackers.mockResolvedValueOnce(response({ content: [tracker], page: { totalPages: 2 } }))
    .mockResolvedValueOnce(response({ content: [{ ...tracker, username: 'olga', fullName: 'Ольга Соколова' }], page: { totalPages: 2 } }));
  mount();
  const input = await screen.findByRole('searchbox', { name: 'Трекер *' });
  fireEvent.click(input);
  expect(screen.getAllByRole('button', { name: /@/ })).toHaveLength(2);
  const choice = screen.getByRole('button', { name: 'Иван Петров @ivan' });
  fireEvent.blur(input, { relatedTarget: choice });
  expect(choice).toBeVisible();
  fireEvent.change(input, { target: { value: 'сОкОл' } });
  expect(screen.getByRole('button', { name: 'Ольга Соколова @olga' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Иван Петров @ivan' })).not.toBeInTheDocument();
  fireEvent.change(input, { target: { value: '@OLGA' } });
  fireEvent.keyDown(input, { key: 'Enter' });
  expect(input).toHaveValue('Ольга Соколова (@olga)');
  expect(screen.queryByRole('group', { name: 'Трекеры' })).not.toBeInTheDocument();
  expect(global.fetch).not.toHaveBeenCalled();
  expect(fetchTrackers).toHaveBeenCalledTimes(2);
});

test('shows empty search feedback and dismisses the tracker menu without changing the selection', async () => {
  fetchUserInfo.mockResolvedValue(response({ ...currentUser, roles: ['ADMIN'] }));
  mount();
  const input = await screen.findByRole('searchbox', { name: 'Трекер *' });
  fireEvent.change(input, { target: { value: 'Нет такого трекера' } });
  expect(screen.getByRole('status')).toHaveTextContent('Трекеры не найдены');
  fireEvent.keyDown(input, { key: 'Escape' });
  expect(screen.queryByRole('group', { name: 'Трекеры' })).not.toBeInTheDocument();
  fireEvent.click(input);
  fireEvent.pointerDown(document.body);
  expect(screen.queryByRole('group', { name: 'Трекеры' })).not.toBeInTheDocument();
  expect(input).toHaveValue('Нет такого трекера');
});

// eslint-disable-next-line no-script-url -- boundary validation must reject script URLs.
test.each(['javascript:alert(1)', 'ftp://example.com/room', 'meet.example.com'])('rejects unsafe or incomplete meeting room URL %s', async room => {
  mount();
  await fill();
  fireEvent.change(screen.getByRole('textbox', { name: 'Ссылка на комнату для встреч *' }), { target: { value: room } });
  fireEvent.click(screen.getByRole('button', { name: 'Создать команду' }));
  expect(screen.getByText('Введите полную ссылку на комнату: https://…')).toBeInTheDocument();
  expect(global.fetch).not.toHaveBeenCalled();
});

test('keeps the form on API validation error and permits a retry without a duplicate in-flight request', async () => {
  let finish;
  global.fetch.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
  mount();
  await fill();
  fireEvent.click(screen.getByRole('button', { name: 'Создать команду' }));
  const saving = screen.getByRole('button', { name: 'Создаём…' });
  expect(saving).toBeDisabled();
  fireEvent.click(saving);
  expect(global.fetch).toHaveBeenCalledTimes(1);
  finish({ ok: false, status: 400, json: async () => ({ message: 'Название занято' }) });
  expect(await screen.findByRole('alert')).toHaveTextContent('Название занято');
  expect(screen.getByRole('textbox', { name: 'Название команды *' })).toHaveValue('Нейросканер');
  expect(screen.getByRole('button', { name: 'Создать команду' })).toBeEnabled();
});

test('retries loading without rendering an unsafe usable form when catalogs fail', async () => {
  fetchStreams.mockRejectedValueOnce(new Error('Нет соединения'));
  mount();
  expect(await screen.findByRole('alert')).toHaveTextContent('Нет соединения');
  expect(screen.queryByRole('button', { name: 'Создать команду' })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Повторить' }));
  expect(await screen.findByRole('combobox', { name: 'Поток *' })).toBeInTheDocument();
});
