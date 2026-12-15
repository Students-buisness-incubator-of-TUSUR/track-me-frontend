import React from 'react';
import '@testing-library/jest-dom';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { Provider } from 'react-redux';
import { createStore } from 'redux';
import { MemoryRouter } from 'react-router-dom';
import MeetingCard from './meeting-card';

const mockNavigate = jest.fn();
let mockRoute = { meetingId: 'meeting' };
let mockSearch = '?teamId=team';
let mockLocationState;
jest.mock('react-router-dom', () => ({
  ...jest.requireActual('react-router-dom'),
  useNavigate: () => mockNavigate,
  useParams: () => mockRoute,
  useLocation: () => ({ pathname: `/meeting/${mockRoute.meetingId}`, search: mockSearch, state: mockLocationState }),
}));

const team = { id: 'team', name: 'Нейросканер', meetingRoomLink: 'https://room.example.test', averageGrade: 0.83,
  streams: [{ name: 'Осень', meetingsCount: 8 }] };
const original = {
  id: 'meeting', number: '4', startDate: new Date(2030, 10, 1, 9).toISOString(), status: 'SCHEDULED',
  tasksCurrentMeeting: 'Провести следующие интервью', tasksNextMeeting: 'Провели семь интервью',
  teamStatus: 'OK', recordLink: 'https://record.example.test', roomLink: 'https://room.example.test',
};
const previous = { ...original, id: 'previous', number: '3', startDate: new Date(2030, 9, 25, 9).toISOString(),
  status: 'COMPLETED', tasksCurrentMeeting: 'Собрать прототип\nПроверить гипотезу' };
const response = data => ({ ok: true, json: async () => data });
const failure = (message = 'Сервис недоступен', status = 503) => ({ ok: false, status, text: async () => message });
let current;
let requests;
let originalReader;

function defaultFetch(url, options = {}) {
  const text = String(url);
  if (text.includes('/backend/api/v1/team-card')) return Promise.resolve(response(team));
  if (text.includes('/api/v1/image/')) {
    return Promise.resolve(options.method === 'POST' ? { ok: true } : { ok: false, status: 404 });
  }
  if (text.includes('/api/v1/create-meeting')) return Promise.resolve(response({ id: 'created' }));
  if (text.includes('/api/v1/update-meeting/')) return Promise.resolve(response({ ...current, id: mockRoute.meetingId, ...JSON.parse(options.body) }));
  if (text.includes('/api/v1/delete-meeting/')) return Promise.resolve({ ok: true });
  if (text.includes('/api/v1/meetings?')) return Promise.resolve(response({ content: [previous, current], page: { totalPages: 1 } }));
  return Promise.reject(new Error(`Unexpected request: ${text}`));
}

function RouteState() {
  const location = jest.requireActual('react-router-dom').useLocation();
  return <output data-testid="route-state">{JSON.stringify(location)}</output>;
}

function mount(role = 'TRACKER') {
  const store = createStore(() => ({ user: { user: { username: 'tracker', roles: [role] } } }));
  return render(<Provider store={store}><MemoryRouter><MeetingCard /><RouteState /></MemoryRouter></Provider>);
}
async function loaded() { await waitFor(() => expect(screen.queryByText('Загружаем встречу…')).not.toBeInTheDocument()); }
function writes(method = 'PATCH') { return requests.mock.calls.filter(([, options]) => options?.method === method); }
function form() { return screen.getByRole('region', { name: 'Отчёт о встрече' }); }

beforeEach(() => {
  jest.useFakeTimers();
  jest.setSystemTime(new Date(2030, 10, 1, 12));
  mockRoute = { meetingId: 'meeting' };
  mockSearch = '?teamId=team';
  mockLocationState = undefined;
  current = { ...original };
  mockNavigate.mockClear();
  localStorage.clear();
  requests = jest.spyOn(global, 'fetch').mockImplementation(defaultFetch);
  jest.spyOn(console, 'error').mockImplementation(() => {});
  URL.createObjectURL = jest.fn(() => 'blob:meeting-preview');
  URL.revokeObjectURL = jest.fn();
  originalReader = global.FileReader;
  global.FileReader = class {
    readAsDataURL() { this.result = 'data:image/png;base64,c2NyZWVuc2hvdA=='; this.onloadend?.(); }
  };
});
afterEach(() => {
  global.FileReader = originalReader;
  jest.restoreAllMocks();
  jest.useRealTimers();
});

test('loads actual meeting/team data and keeps the historical task API mapping visible', async () => {
  mount();
  await loaded();
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Встреча 4 · Нейросканер');
  expect(screen.getByLabelText('Что сделано и общая информация по команде')).toHaveValue(original.tasksNextMeeting);
  expect(screen.getByLabelText('Задачи к следующей встрече')).toHaveValue(original.tasksCurrentMeeting);
  expect(screen.getByText('Собрать прототип')).toBeInTheDocument();
  expect(screen.getByText('Проверить гипотезу')).toBeInTheDocument();
});

test('preserves admin editing of an open report from the working service', async () => {
  mount('ADMIN');
  await loaded();
  expect(within(form()).queryByRole('textbox')).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /Сохранить/ })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Редактировать отчёт' }));
  fireEvent.change(screen.getByLabelText('Что сделано и общая информация по команде'), { target: { value: 'Правка администратора' } });
  fireEvent.click(screen.getByRole('button', { name: 'Сохранить черновик' }));
  await screen.findByText('Черновик сохранён');
  expect(JSON.parse(writes()[0][1].body).tasksNextMeeting).toBe('Правка администратора');
  expect(screen.getByLabelText('Что сделано и общая информация по команде')).toHaveValue('Правка администратора');
  expect(screen.getByRole('button', { name: 'Удалить встречу' })).toBeInTheDocument();
});

test.each(['COMPLETED', 'FINALLY_COMPLETED', 'COMPLETED_AS_NOT_HAPPENED'])('tracker reads a %s report without editing controls', async status => {
  current.status = status;
  mount();
  await loaded();
  expect(within(form()).queryByRole('textbox')).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /Сохранить/ })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Удалить встречу' })).not.toBeInTheDocument();
});

test('superadmin can edit an already closed report and preserve its status', async () => {
  current.status = 'FINALLY_COMPLETED';
  mount('SUPER_ADMIN');
  await loaded();
  fireEvent.change(screen.getByLabelText('Что сделано и общая информация по команде'), { target: { value: 'Уточнение' } });
  fireEvent.click(screen.getByRole('button', { name: 'Сохранить изменения' }));
  await screen.findByText('Изменения сохранены');
  expect(JSON.parse(writes()[0][1].body)).toEqual(expect.objectContaining({ status: 'FINALLY_COMPLETED', tasksNextMeeting: 'Уточнение' }));
});

test('superadmin validates required report fields when closing an open meeting', async () => {
  current = { ...current, teamStatus: '', tasksCurrentMeeting: '', tasksNextMeeting: '', recordLink: '' };
  mount('SUPER_ADMIN');
  await loaded();
  fireEvent.click(screen.getByRole('button', { name: 'Редактировать отчёт' }));
  fireEvent.click(screen.getByRole('button', { name: 'Сохранить и закрыть встречу' }));
  expect(screen.getByText('Выберите статус команды.')).toBeInTheDocument();
  expect(screen.getByText('Укажите, что сделано на встрече.')).toBeInTheDocument();
  expect(screen.getByText('Укажите задачи к следующей встрече.')).toBeInTheDocument();
  expect(screen.getByText('Добавьте ссылку на запись.')).toBeInTheDocument();
  expect(writes()).toHaveLength(0);
});

test('superadmin validates required fields when correcting a closed report', async () => {
  current = { ...current, status: 'FINALLY_COMPLETED', teamStatus: '', tasksCurrentMeeting: '', tasksNextMeeting: '', recordLink: '' };
  mount('SUPER_ADMIN');
  await loaded();
  fireEvent.click(screen.getByRole('button', { name: 'Сохранить изменения' }));
  expect(screen.getByText('Выберите статус команды.')).toBeInTheDocument();
  expect(screen.getByText('Укажите, что сделано на встрече.')).toBeInTheDocument();
  expect(screen.getByText('Укажите задачи к следующей встрече.')).toBeInTheDocument();
  expect(screen.getByText('Добавьте ссылку на запись.')).toBeInTheDocument();
  expect(writes()).toHaveLength(0);
});

test('cancels closed-report changes by restoring the saved report without changing its status', async () => {
  current.status = 'FINALLY_COMPLETED';
  mount('SUPER_ADMIN');
  await loaded();
  fireEvent.change(screen.getByLabelText('Что сделано и общая информация по команде'), { target: { value: 'Несохранённая правка' } });
  fireEvent.click(screen.getByRole('button', { name: 'Отмена' }));
  await waitFor(() => expect(screen.getByLabelText('Что сделано и общая информация по команде')).toHaveValue(original.tasksNextMeeting));
  expect(writes()).toHaveLength(0);
  expect(screen.queryByRole('button', { name: 'Отметить состоявшейся' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Отметить несостоявшейся' })).not.toBeInTheDocument();
});

test('superadmin reopens a missed meeting only after confirmation and preserves the original date', async () => {
  current.status = 'COMPLETED_AS_NOT_HAPPENED';
  mount('SUPER_ADMIN');
  await loaded();
  expect(screen.getByRole('heading', { name: 'Отчёта нет' })).toBeInTheDocument();
  expect(within(form()).queryByRole('textbox')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Отменить «Не состоялась»' }));
  const dialog = screen.getByRole('dialog', { name: 'Вернуть встречу в работу?' });
  expect(within(dialog).getByText(/Срок заполнения отчёта не продлевается/)).toBeInTheDocument();
  expect(writes()).toHaveLength(0);
  fireEvent.click(within(dialog).getByRole('button', { name: 'Вернуть в работу' }));
  await screen.findByText('Встреча возвращена в работу');
  expect(writes()[0][0]).toContain('/meeting/api/v1/update-meeting/meeting?teamCardId=team');
  expect(writes()[0][1]).toEqual(expect.objectContaining({ credentials: 'include' }));
  expect(JSON.parse(writes()[0][1].body)).toEqual({ status: 'SCHEDULED' });
  expect(screen.queryByText('Отчёта нет')).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Редактировать отчёт' })).toBeInTheDocument();
});

test.each(['TRACKER', 'ADMIN', 'OVERLORD'])('%s cannot reopen a missed meeting through the superadmin action', async role => {
  current.status = 'COMPLETED_AS_NOT_HAPPENED';
  mount(role);
  await loaded();
  expect(screen.queryByRole('button', { name: 'Отменить «Не состоялась»' })).not.toBeInTheDocument();
  expect(writes()).toHaveLength(0);
});

test('keeps the missed meeting and displays a failed reopen inside its confirmation', async () => {
  current.status = 'COMPLETED_AS_NOT_HAPPENED';
  requests.mockImplementation((url, options) => options?.method === 'PATCH' ? Promise.resolve(failure('Возврат недоступен')) : defaultFetch(url, options));
  mount('SUPER_ADMIN');
  await loaded();
  fireEvent.click(screen.getByRole('button', { name: 'Отменить «Не состоялась»' }));
  const dialog = screen.getByRole('dialog', { name: 'Вернуть встречу в работу?' });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Вернуть в работу' }));
  expect(await within(dialog).findByRole('alert')).toHaveTextContent('Возврат недоступен');
  expect(screen.getByRole('heading', { name: 'Отчёта нет' })).toBeInTheDocument();
  expect(screen.queryByText('Встреча возвращена в работу')).not.toBeInTheDocument();
  expect(within(dialog).getByRole('button', { name: 'Вернуть в работу' })).not.toBeDisabled();
});

test('does not claim a reopen when the server still returns a missed status', async () => {
  current.status = 'COMPLETED_AS_NOT_HAPPENED';
  requests.mockImplementation((url, options) => options?.method === 'PATCH' ? Promise.resolve(response(current)) : defaultFetch(url, options));
  mount('SUPER_ADMIN');
  await loaded();
  fireEvent.click(screen.getByRole('button', { name: 'Отменить «Не состоялась»' }));
  const dialog = screen.getByRole('dialog', { name: 'Вернуть встречу в работу?' });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Вернуть в работу' }));
  expect(await within(dialog).findByRole('alert')).toHaveTextContent('Сервер не подтвердил возврат встречи в работу');
  expect(screen.queryByText('Встреча возвращена в работу')).not.toBeInTheDocument();
});

test('a future meeting has no report fields and links to the existing reschedule flow', async () => {
  current.startDate = new Date(2030, 10, 2, 9).toISOString();
  mount();
  await loaded();
  expect(screen.getByText('Встреча ещё не началась. Можно подготовить черновик отчёта.')).toBeInTheDocument();
  expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Перенести встречу' })).toHaveAttribute('href', '/teamcard/team');
  expect(screen.queryByRole('link', { name: 'Подключиться' })).not.toBeInTheDocument();
});

test('joins a same-day open meeting through a safe room URL', async () => {
  mount();
  await loaded();
  expect(screen.getByRole('link', { name: 'Подключиться' })).toHaveAttribute('href', original.roomLink);
});
test('never renders a javascript room URL as a join action', async () => {
  current.roomLink = ['javascript', 'alert(1)'].join(':');
  mount();
  await loaded();
  expect(screen.queryByRole('link', { name: 'Подключиться' })).not.toBeInTheDocument();
});

test('saves a partial draft and keeps the server number after an earlier meeting is deleted', async () => {
  current = { ...current, teamStatus: null, tasksCurrentMeeting: '', tasksNextMeeting: '', recordLink: '' };
  mount();
  await loaded();
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Встреча 4');
  current = { ...current, number: '3' };
  fireEvent.change(screen.getByLabelText('Что сделано и общая информация по команде'), { target: { value: 'Промежуточный результат' } });
  fireEvent.click(screen.getByRole('button', { name: 'Сохранить черновик' }));
  expect(await screen.findByText('Черновик сохранён')).toBeInTheDocument();
  expect(JSON.parse(writes()[0][1].body)).toEqual({
    startDate: original.startDate, recordLink: '', teamStatus: null,
    tasksCurrentMeeting: '', tasksNextMeeting: 'Промежуточный результат', status: 'SCHEDULED',
  });
  expect(writes('POST')).toHaveLength(0);
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Встреча 3');
});

test('closes a complete report without a screenshot', async () => {
  mount();
  await loaded();
  fireEvent.click(screen.getByRole('button', { name: 'Сохранить и закрыть встречу' }));
  expect(await screen.findByText('Встреча закрыта')).toBeInTheDocument();
  expect(JSON.parse(writes()[0][1].body).status).toBe('COMPLETED');
  expect(screen.queryByRole('button', { name: 'Сохранить черновик' })).not.toBeInTheDocument();
});

test('shows validation errors and focuses the first missing field', async () => {
  current = { ...current, teamStatus: '', tasksCurrentMeeting: '', tasksNextMeeting: '', recordLink: '' };
  mount();
  await loaded();
  fireEvent.click(screen.getByRole('button', { name: 'Сохранить и закрыть встречу' }));
  expect(screen.getByRole('alert')).toHaveTextContent('Проверьте отмеченные поля');
  expect(screen.getByRole('radio', { name: /Всё хорошо/ })).toHaveFocus();
  expect(screen.getByText('Добавьте ссылку на запись.')).toBeInTheDocument();
  expect(writes()).toHaveLength(0);
});

test('rejects an unsafe recording URL for a draft and keeps the typed input', async () => {
  mount();
  await loaded();
  const input = screen.getByLabelText('Ссылка на запись встречи');
  fireEvent.change(input, { target: { value: ['javascript', 'alert(1)'].join(':') } });
  fireEvent.click(screen.getByRole('button', { name: 'Сохранить черновик' }));
  expect(input).toHaveFocus();
  expect(input).toHaveValue(['javascript', 'alert(1)'].join(':'));
  expect(writes()).toHaveLength(0);
});

test('preserves the original start-time rule instead of imposing a new synthetic 45-minute lock', async () => {
  current.startDate = new Date(2030, 10, 1, 11, 45).toISOString();
  mount();
  await loaded();
  expect(screen.getByRole('button', { name: 'Сохранить и закрыть встречу' })).toBeEnabled();
  expect(screen.getByRole('button', { name: 'Встреча не состоялась' })).toBeEnabled();
  expect(screen.getByRole('button', { name: 'Сохранить черновик' })).toBeEnabled();
});

test('confirms a missed meeting and persists the reason in the existing report text', async () => {
  mount();
  await loaded();
  fireEvent.click(screen.getByRole('button', { name: 'Встреча не состоялась' }));
  const dialog = screen.getByRole('dialog', { name: 'Встреча не состоялась' });
  expect(within(dialog).getByRole('button', { name: 'Подтвердить' })).toBeEnabled();
  fireEvent.change(within(dialog).getByRole('textbox', { name: 'Причина' }), { target: { value: 'Команда не подключилась' } });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Подтвердить' }));
  await screen.findByText('Встреча закрыта');
  expect(JSON.parse(writes()[0][1].body)).toEqual(expect.objectContaining({
    status: 'COMPLETED_AS_NOT_HAPPENED', teamStatus: null,
    tasksNextMeeting: original.tasksNextMeeting + '\n\nПричина: Команда не подключилась',
  }));
});

test('a failed close keeps the meeting open and preserves the report text', async () => {
  requests.mockImplementation((url, options) => options?.method === 'PATCH' ? Promise.resolve(failure('Сохранение не выполнено')) : defaultFetch(url, options));
  mount();
  await loaded();
  fireEvent.change(screen.getByLabelText('Что сделано и общая информация по команде'), { target: { value: 'Не терять этот текст' } });
  fireEvent.click(screen.getByRole('button', { name: 'Сохранить и закрыть встречу' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Сохранение не выполнено');
  expect(screen.getByLabelText('Что сделано и общая информация по команде')).toHaveValue('Не терять этот текст');
  expect(screen.getByRole('button', { name: 'Сохранить и закрыть встречу' })).toBeEnabled();
});

test('uploads a selected screenshot before closing the report', async () => {
  mount();
  await loaded();
  const image = new File(['png'], 'screenshot.png', { type: 'image/png' });
  fireEvent.change(screen.getByLabelText('Скриншот встречи', { selector: 'input' }), { target: { files: [image] } });
  expect(screen.getByAltText('Скриншот встречи')).toHaveAttribute('src', expect.stringContaining('data:image/png'));
  fireEvent.click(screen.getByRole('button', { name: 'Сохранить и закрыть встречу' }));
  await screen.findByText('Встреча закрыта');
  const writeCalls = requests.mock.calls.filter(([, options]) => ['POST', 'PATCH'].includes(options?.method));
  expect(writeCalls.map(([, options]) => options.method)).toEqual(['POST', 'PATCH']);
  expect(writeCalls[0][1].body.get('file')).toBe(image);
});

test('an upload failure does not close the report and retry preserves the selected screenshot', async () => {
  let fail = true;
  requests.mockImplementation((url, options) => options?.method === 'POST' && String(url).includes('/image/')
    ? Promise.resolve({ ok: !fail }) : defaultFetch(url, options));
  mount();
  await loaded();
  fireEvent.change(screen.getByLabelText('Скриншот встречи', { selector: 'input' }), { target: { files: [new File(['png'], 's.png', { type: 'image/png' })] } });
  fireEvent.click(screen.getByRole('button', { name: 'Сохранить и закрыть встречу' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Не удалось загрузить скриншот');
  expect(writes()).toHaveLength(0);
  fail = false;
  fireEvent.click(screen.getByRole('button', { name: 'Сохранить и закрыть встречу' }));
  await screen.findByText('Встреча закрыта');
  expect(writes()).toHaveLength(1);
});

test('accepts a pasted PNG but rejects unsupported screenshot formats', async () => {
  mount();
  await loaded();
  fireEvent.change(screen.getByLabelText('Скриншот встречи', { selector: 'input' }), { target: { files: [new File(['svg'], 'x.svg', { type: 'image/svg+xml' })] } });
  expect(screen.getByRole('alert')).toHaveTextContent('выберите PNG или JPEG');
  const png = new File(['png'], 'paste.png', { type: 'image/png' });
  fireEvent.paste(document, { clipboardData: { items: [{ kind: 'file', type: 'image/png', getAsFile: () => png }] } });
  expect(screen.getByAltText('Скриншот встречи')).toBeInTheDocument();
});
test('accepts a dropped JPEG', async () => {
  mount();
  await loaded();
  fireEvent.drop(screen.getByRole('button', { name: 'Загрузить скриншот' }), {
    dataTransfer: { files: [new File(['jpg'], 'drop.jpg', { type: 'image/jpeg' })] },
  });
  expect(screen.getByAltText('Скриншот встречи')).toBeInTheDocument();
});

test('closes a direct meeting to a safe team page without relying on browser history', async () => {
  mount('ADMIN');
  await loaded();
  fireEvent.click(screen.getByRole('button', { name: 'Закрыть' }));
  expect(mockNavigate).toHaveBeenLastCalledWith('/teamcard/team', { state: undefined });
});

test('a team opened from a dashboard meeting returns to that meeting, not straight to the dashboard', async () => {
  mockLocationState = { meetingFrom: '/my-meetings?tab=past', teamReturnContext: { from: '/my-meetings?tab=past' } };
  mount();
  await loaded();
  fireEvent.click(screen.getByRole('link', { name: team.name }));
  const location = JSON.parse(screen.getByTestId('route-state').textContent);
  expect(location.pathname).toBe('/teamcard/team');
  expect(location.state).toEqual({ from: '/meeting/meeting?teamId=team', returnState: mockLocationState });
});

test.each([{ teamPath: '/teamcard/team' }, { meetingFrom: '/teamcard/team/' }])('returning from a child meeting to its parent team retains the original list source: %j', async source => {
  const context = { from: '/all-team-cards?username=anna&page=2', page: 2 };
  mockLocationState = { ...source, teamReturnContext: context };
  mount('ADMIN');
  await loaded();
  fireEvent.click(screen.getByRole('link', { name: team.name }));
  expect(JSON.parse(screen.getByTestId('route-state').textContent).state).toEqual(context);
});

test('closing a history meeting retains the originating team and its filtered list context', async () => {
  const context = { from: '/all-team-cards?username=anna&page=2', page: 2 };
  mockLocationState = { teamPath: '/teamcard/team', teamReturnContext: context };
  mockRoute = { meetingId: 'previous' };
  mount('ADMIN');
  await loaded();
  fireEvent.click(screen.getByRole('button', { name: 'Закрыть' }));
  expect(mockNavigate).toHaveBeenLastCalledWith('/teamcard/team', { state: context });
});

test('admin deletion requires confirmation and sends the existing delete request', async () => {
  mount('ADMIN');
  await loaded();
  fireEvent.click(screen.getByRole('button', { name: 'Удалить встречу' }));
  expect(writes('DELETE')).toHaveLength(0);
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Удалить' }));
  await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith('/teamcard/team', { state: undefined }));
  expect(writes('DELETE')[0][0]).toContain('/api/v1/delete-meeting/meeting');
});

test('deleting a dashboard meeting returns to its source, never to the deleted meeting', async () => {
  mockLocationState = { meetingFrom: '/my-meetings?tab=past', meetingReturnState: { from: '/profile' } };
  mount('ADMIN');
  await loaded();
  fireEvent.click(screen.getByRole('button', { name: 'Удалить встречу' }));
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Удалить' }));
  await waitFor(() => expect(mockNavigate).toHaveBeenLastCalledWith('/my-meetings?tab=past', { state: { from: '/profile' } }));
});

test('shows a failed delete without navigating away', async () => {
  requests.mockImplementation((url, options) => options?.method === 'DELETE' ? Promise.resolve(failure()) : defaultFetch(url, options));
  mount('ADMIN');
  await loaded();
  fireEvent.click(screen.getByRole('button', { name: 'Удалить встречу' }));
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Удалить' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Не удалось удалить встречу');
  expect(mockNavigate).not.toHaveBeenCalled();
});

test('loads all meeting pages before selecting the mockRoute meeting', async () => {
  requests.mockImplementation((url, options) => {
    const text = String(url);
    if (text.includes('/api/v1/meetings?')) {
      const page = new URL(text).searchParams.get('page');
      return Promise.resolve(response({ content: page === '0' ? [previous] : [current], page: { totalPages: 2 } }));
    }
    return defaultFetch(url, options);
  });
  mount();
  await loaded();
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Встреча 4');
  expect(requests.mock.calls.filter(([url]) => String(url).includes('/api/v1/meetings?'))).toHaveLength(2);
});

test('retries loading instead of presenting an editable empty report after a failed request', async () => {
  let fail = true;
  requests.mockImplementation((url, options) => fail && String(url).includes('/api/v1/meetings?')
    ? Promise.resolve(failure('Нет соединения')) : defaultFetch(url, options));
  mount();
  expect(await screen.findByRole('alert')).toHaveTextContent('Нет соединения');
  expect(screen.queryByRole('button', { name: /Сохранить/ })).not.toBeInTheDocument();
  fail = false;
  fireEvent.click(screen.getByRole('button', { name: 'Повторить' }));
  await loaded();
  expect(screen.getByRole('button', { name: 'Сохранить черновик' })).toBeInTheDocument();
});

test('creates a legacy new meeting through create-meeting and then saves its report', async () => {
  mockRoute = { meetingId: 'new' };
  mount();
  await loaded();
  fireEvent.click(screen.getByRole('button', { name: 'Сохранить черновик' }));
  await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith('/meeting/created?teamId=team', { replace: true }));
  expect(writes('POST')[0][0]).toContain('/api/v1/create-meeting?teamCardId=team');
  expect(writes()[0][0]).toContain('/api/v1/update-meeting/created');
});

test('prevents duplicate saves while the first request is pending', async () => {
  let finish;
  requests.mockImplementation((url, options) => options?.method === 'PATCH'
    ? new Promise(resolve => { finish = resolve; }) : defaultFetch(url, options));
  mount();
  await loaded();
  fireEvent.click(screen.getByRole('button', { name: 'Сохранить черновик' }));
  const pending = screen.getByRole('button', { name: 'Сохраняем…' });
  expect(pending).toBeDisabled();
  fireEvent.click(pending);
  expect(writes()).toHaveLength(1);
  await act(async () => { finish(response({ ...current })); });
  expect(screen.getByText('Черновик сохранён')).toBeInTheDocument();
});

test('missing team context fails closed without sending requests', async () => {
  mockSearch = '';
  mount();
  expect(screen.getByRole('alert')).toHaveTextContent('Не указана команда');
  expect(requests).not.toHaveBeenCalled();
});

test('warns before leaving a changed report and keeps its text when cancelled', async () => {
  const confirm = jest.spyOn(window, 'confirm').mockReturnValue(false);
  mount();
  await loaded();
  fireEvent.change(screen.getByLabelText('Что сделано и общая информация по команде'), { target: { value: 'Не терять' } });
  fireEvent.click(screen.getByRole('button', { name: 'Закрыть' }));
  expect(confirm).toHaveBeenCalled();
  expect(mockNavigate).not.toHaveBeenCalled();
  expect(screen.getByLabelText('Что сделано и общая информация по команде')).toHaveValue('Не терять');
});

test('does not create a duplicate when retrying a new report after image upload fails', async () => {
  mockRoute = { meetingId: 'new' };
  let fail = true;
  requests.mockImplementation((url, options) => options?.method === 'POST' && String(url).includes('/image/')
    ? Promise.resolve({ ok: !fail }) : defaultFetch(url, options));
  mount();
  await loaded();
  fireEvent.change(screen.getByLabelText('Скриншот встречи', { selector: 'input' }), { target: { files: [new File(['png'], 's.png', { type: 'image/png' })] } });
  fireEvent.click(screen.getByRole('button', { name: 'Сохранить черновик' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Не удалось загрузить скриншот');
  fail = false;
  fireEvent.click(screen.getByRole('button', { name: 'Сохранить черновик' }));
  await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith('/meeting/created?teamId=team', { replace: true }));
  expect(requests.mock.calls.filter(([url]) => String(url).includes('/api/v1/create-meeting'))).toHaveLength(1);
});










