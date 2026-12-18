import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import '@testing-library/jest-dom';
import { MemoryRouter } from 'react-router-dom';
import TrackerDirectoryPage, { loadDirectory } from './TrackerDirectoryPage';
import { fetchAdministrators, fetchSuperAdministrators, fetchTrackers, fetchTeams, fetchStreams, fetchUserTeams } from '../../services/requests';
import OrganizationWorkspaceContext from '../organizations/OrganizationWorkspaceContext';

jest.mock('../app-shell/AppShell', () => function Shell({ children }) { return <main>{children}</main>; });
jest.mock('../../services/requests', () => ({ fetchAdministrators: jest.fn(), fetchSuperAdministrators: jest.fn(), fetchTrackers: jest.fn(), fetchTeams: jest.fn(), fetchStreams: jest.fn(), fetchUserTeams: jest.fn() }));
const anna = { username: 'anna', fullName: 'Анна Смирнова', email: 'anna@example.com', enabled: true };
const ivan = { username: 'ivan', fullName: 'Иван Петров', email: 'ivan@example.com', enabled: false };
const response = data => ({ ok: true, json: async () => data });
const pageable = content => response({ content, page: { totalPages: 1 } });

test.each([
  [['ROLE_TRACKER'], 'Трекер'], [['ROLE_ADMIN', 'TRACKER'], 'Администратор'],
  [['ADMIN', 'ROLE_SUPER_ADMIN'], 'Суперадминистратор'], [['OVERLORD'], 'Оверлорд'], [[], 'не указана'],
])('labels blocked accounts from their actual roles %j', async (roles, label) => {
  fetchTrackers.mockResolvedValue(pageable([{ ...anna, accountNonLocked: false, roles }]));
  mount('/list-trackers?tab=locked');
  await screen.findByRole('link', { name: anna.fullName });
  expect(screen.getByText(`Роль: ${label}`)).toBeInTheDocument();
});

test('excludes pending administrators before counting and paginating the directory', async () => {
  fetchAdministrators.mockResolvedValue(pageable([{ ...ivan, roles: ['ROLE_ADMIN'] }, { ...anna, roles: ['ADMIN'] }]));
  mount('/list-admins', { role: 'SUPER_ADMIN', category: 'administrators' });
  await screen.findByRole('link', { name: anna.fullName });
  expect(screen.queryByRole('link', { name: ivan.fullName })).not.toBeInTheDocument();
  expect(screen.getByText('Показаны 1–1 из 1')).toBeInTheDocument();
});

test.each([['trackers', '/list-trackers'], ['administrators', '/list-admins'], ['trackers', '/list-trackers?tab=locked'], ['administrators', '/list-admins?tab=locked']])('keeps the superadmin tab order stable for %s at %s', async (category, path) => {
  mount(path, { role: 'SUPER_ADMIN', category });
  const navigation = within(screen.getByRole('navigation', { name: 'Категории пользователей' }));
  expect(navigation.getAllByRole('link').concat(navigation.getAllByRole('button'))).toHaveLength(4);
  expect(screen.getByRole('navigation', { name: 'Категории пользователей' })).toHaveTextContent(/^ЗаявкиТрекерыАдминистраторыЗаблокированные$/);
  await screen.findByRole('link', { name: category === 'administrators' ? 'Администратор' : 'Анна Смирнова' });
});

test.each([['trackers', 375], ['trackers', 1440], ['administrators', 375], ['administrators', 1440]])('scrolls %s pagination at %spx but not account actions on the same page', async (category, width) => {
  const scroll = jest.fn();
  const original = Element.prototype.scrollIntoView;
  const originalWidth = window.innerWidth;
  Element.prototype.scrollIntoView = scroll;
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: width });
  try {
    const users = Array.from({ length: 33 }, (_, index) => ({ ...anna, username: `user${index}`, fullName: `Пользователь ${index}` }));
    (category === 'administrators' ? fetchAdministrators : fetchTrackers).mockResolvedValue(pageable(users));
    mount(`/${category === 'administrators' ? 'list-admins' : 'list-trackers'}?page=1`, { role: 'SUPER_ADMIN', category });
    await screen.findByRole('link', { name: 'Пользователь 16' });
    expect(scroll).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Далее' }));
    expect(screen.getByRole('link', { name: 'Пользователь 32' })).toBeInTheDocument();
    expect(scroll).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Назад' }));
    expect(screen.getByRole('link', { name: 'Пользователь 16' })).toBeInTheDocument();
    expect(scroll).toHaveBeenCalledTimes(2);
    const menu = await openMenu('Пользователь 16');
    fireEvent.click(menu.getByRole('button', { name: 'Отключить' }));
    expect(scroll).toHaveBeenCalledTimes(2);
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Отключить' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(scroll).toHaveBeenCalledTimes(2);
  } finally {
    Element.prototype.scrollIntoView = original;
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: originalWidth });
  }
});
const mount = (url = '/list-trackers', props = {}) => render(<MemoryRouter initialEntries={[url]}><TrackerDirectoryPage {...props} /></MemoryRouter>);

beforeEach(() => {
  jest.clearAllMocks();
  fetchTrackers.mockResolvedValue(pageable([anna, ivan]));
  fetchAdministrators.mockResolvedValue(pageable([{ ...anna, username: 'admin', fullName: 'Администратор' }]));
  fetchTeams.mockResolvedValue(pageable([{ id: 't1', username: 'anna', streams: [{ id: 's1' }] }]));
  fetchStreams.mockResolvedValue(pageable([{ id: 's1', name: 'Осень' }, { id: 's2', name: 'Весна' }]));
  fetchUserTeams.mockResolvedValue(response([]));
  global.fetch = jest.fn().mockResolvedValue(response({}));
});

test('shows the administrators section only to superadmin', async () => {
  const view = mount('/list-trackers', { role: 'SUPER_ADMIN' });
  expect(await screen.findByRole('link', { name: 'Администраторы' })).toHaveAttribute('href', '/list-admins');
  view.unmount();
  mount();
  await screen.findByRole('link', { name: anna.fullName });
  expect(screen.queryByRole('link', { name: 'Администраторы' })).not.toBeInTheDocument();
});

test('does not offer destructive actions on the current account or another superadministrator', async () => {
  fetchAdministrators.mockResolvedValue(pageable([
    { ...anna, username: 'me', fullName: 'Мой аккаунт', roles: ['ADMIN'] },
    { ...anna, username: 'super', fullName: 'Другой суперадминистратор', roles: ['ROLE_SUPER_ADMIN'] },
    { ...anna, username: 'ordinary', fullName: 'Администратор программы', roles: ['ADMIN'] },
  ]));
  mount('/list-admins', { role: 'SUPER_ADMIN', category: 'administrators', currentUsername: 'me' });
  await screen.findByRole('link', { name: 'Мой аккаунт' });
  expect(screen.queryByLabelText('Действия: Мой аккаунт')).not.toBeInTheDocument();
  expect(screen.queryByLabelText('Действия: Другой суперадминистратор')).not.toBeInTheDocument();
  expect(screen.getByLabelText('Действия: Администратор программы')).toBeInTheDocument();
});

test('keeps the administrators tab visible and explains a backend access denial', async () => {
  fetchAdministrators.mockResolvedValue({ ok: false, status: 403 });
  mount('/list-admins', { role: 'ADMIN', category: 'administrators' });
  expect(await screen.findByRole('alert')).toHaveTextContent('Список администраторов доступен только суперадминистратору');
  expect(screen.getByRole('button', { name: 'Администраторы' })).toHaveAttribute('aria-current', 'page');
  expect(screen.getByRole('link', { name: 'Трекеры' })).toHaveAttribute('href', '/list-trackers');
});

test('loads administrators and refreshes the same category after an account action', async () => {
  mount('/list-admins', { role: 'SUPER_ADMIN', category: 'administrators' });
  expect(await screen.findByRole('link', { name: 'Администратор' })).toHaveAttribute('href', '/profile/admin');
  expect(fetchTrackers).not.toHaveBeenCalled();
  const menu = await openMenu('Администратор');
  fireEvent.click(menu.getByRole('button', { name: 'Отключить' }));
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Отключить' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  expect(fetchAdministrators).toHaveBeenCalledTimes(2);
  expect(fetchTrackers).not.toHaveBeenCalled();
  expect(screen.getByRole('link', { name: 'Трекеры' })).toHaveAttribute('href', '/list-trackers');
});

test('loads all server pages before calculating directory counts', async () => {
  fetchTrackers.mockResolvedValueOnce(response({ content: [anna], page: { totalPages: 2 } }))
    .mockResolvedValueOnce(response({ content: [ivan], page: { totalPages: 2 } }));
  const data = await loadDirectory(false);
  expect(data.users).toEqual([anna]);
  expect(fetchTrackers).toHaveBeenLastCalledWith(expect.objectContaining({ page: 1, filters: [{ fieldName: 'accountNonLocked', type: 'EQ', value: true }] }));
});

test('searches by email and username and filters by actual assigned stream', async () => {
  fetchTrackers.mockResolvedValue(pageable([anna, { ...ivan, enabled: true }]));
  mount();
  expect(await screen.findByRole('link', { name: anna.fullName })).toHaveAttribute('href', '/profile/anna');
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'IVAN@' } });
  expect(screen.getByRole('link', { name: ivan.fullName })).toBeInTheDocument();
  expect(screen.queryByRole('link', { name: anna.fullName })).not.toBeInTheDocument();
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: '' } });
  fireEvent.change(screen.getByRole('combobox', { name: 'Поток' }), { target: { value: 's2' } });
  expect(screen.getByText('Ничего не найдено')).toBeInTheDocument();
  fireEvent.change(screen.getByRole('combobox', { name: 'Поток' }), { target: { value: 's1' } });
  expect(screen.getByRole('link', { name: anna.fullName })).toBeInTheDocument();
  expect(screen.queryByRole('link', { name: ivan.fullName })).not.toBeInTheDocument();
});

test('paginates filtered results and restores URL search', async () => {
  fetchTrackers.mockResolvedValue(pageable(Array.from({ length: 20 }, (_, i) => ({ ...anna, username: `anna${i}`, fullName: `Трекер ${i}` }))));
  mount('/list-trackers?q=anna');
  expect(await screen.findByText('Показаны 1–16 из 20')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Далее' }));
  expect(screen.getByText('Показаны 17–20 из 20')).toBeInTheDocument();
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'anna0' } });
  expect(screen.getByText('Показаны 1–1 из 1')).toBeInTheDocument();
});

test('does not fabricate zero teams when the team request fails', async () => {
  fetchTeams.mockRejectedValue(new Error('offline'));
  mount();
  expect(await screen.findByRole('link', { name: anna.fullName })).toBeInTheDocument();
  const row = screen.getByRole('link', { name: anna.fullName }).closest('tr');
  expect(row.querySelector('[data-label="Команд"]')).toHaveTextContent('—');
  expect(screen.getByRole('alert')).toHaveTextContent('Не удалось загрузить часть данных');
});

async function openMenu(name) {
  const summary = await screen.findByLabelText(`Действия: ${name}`);
  summary.closest('details').setAttribute('open', '');
  return within(summary.closest('details'));
}

test.each([['ADMIN', 'Неактивированные'], ['SUPER_ADMIN', 'Заявки']])('unlock directs %s to the correct activation tab', async (role, tab) => {
  fetchTrackers.mockResolvedValue(pageable([{ ...ivan, accountNonLocked: false, roles: ['TRACKER'] }]));
  mount('/list-trackers?tab=locked', { role });
  const menu = await openMenu(ivan.fullName);
  fireEvent.click(menu.getByRole('button', { name: 'Разблокировать' }));
  expect(screen.getByRole('dialog')).toHaveTextContent(`во вкладке «${tab}»`);
});

test('admin can reactivate an inactive tracker outside the active directory', async () => {
  mount();
  await screen.findByRole('link', { name: anna.fullName });
  fireEvent.click(screen.getByRole('button', { name: 'Неактивированные' }));
  const menu = await openMenu(ivan.fullName);
  expect(screen.queryByText(anna.fullName)).not.toBeInTheDocument();
  expect(menu.getByText('Передать команды')).toBeInTheDocument();
  expect(menu.getByText('Заблокировать')).toBeInTheDocument();
  fireEvent.click(menu.getByRole('button', { name: 'Активировать' }));
  fetchTrackers.mockResolvedValue(pageable([{ ...ivan, enabled: true }]));
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Активировать' }));
  await screen.findByText('Пользователей пока нет');
  fireEvent.click(screen.getByRole('button', { name: 'Трекеры' }));
  expect(await screen.findByRole('link', { name: ivan.fullName })).toBeInTheDocument();
});

test('uses disable for an active account and reads back the list after confirmation', async () => {
  mount();
  const menu = await openMenu(anna.fullName);
  fireEvent.click(menu.getByRole('button', { name: 'Отключить' }));
  const dialog = within(screen.getByRole('dialog'));
  expect(global.fetch).not.toHaveBeenCalled();
  fireEvent.click(dialog.getByRole('button', { name: 'Отключить' }));
  await waitFor(() => expect(global.fetch).toHaveBeenCalledWith(expect.stringContaining('/users/disable?username=anna'), expect.objectContaining({ method: 'POST', credentials: 'include' })));
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  expect(fetchTrackers).toHaveBeenCalledTimes(2);
});

test('fails closed if attached teams cannot be checked before deleting', async () => {
  fetchUserTeams.mockResolvedValue({ ok: false });
  mount('/list-trackers?tab=locked');
  const menu = await openMenu(ivan.fullName);
  fireEvent.click(menu.getByRole('button', { name: 'Удалить пользователя' }));
  const dialog = within(screen.getByRole('dialog'));
  expect(await dialog.findByRole('alert')).toHaveTextContent('Не удалось загрузить данные');
  expect(dialog.getByRole('button', { name: 'Удалить пользователя' })).toBeDisabled();
  expect(global.fetch).not.toHaveBeenCalled();
});

test('prevents deletion while teams remain assigned', async () => {
  fetchUserTeams.mockResolvedValue(response([{ id: 't1', name: 'Команда' }]));
  mount('/list-trackers?tab=locked');
  const menu = await openMenu(ivan.fullName);
  fireEvent.click(menu.getByRole('button', { name: 'Удалить пользователя' }));
  const dialog = within(screen.getByRole('dialog'));
  expect(await dialog.findByText('Команда')).toBeInTheDocument();
  expect(dialog.getByRole('button', { name: 'Удалить пользователя' })).toBeDisabled();
});

test('transfers teams with the backend DTO and verifies the source assignment', async () => {
  fetchTrackers.mockResolvedValue(pageable([anna, { ...ivan, enabled: true }]));
  fetchUserTeams.mockResolvedValueOnce(response([{ id: 't1', name: 'Команда' }])).mockResolvedValueOnce(response([]));
  mount();
  const menu = await openMenu(anna.fullName);
  fireEvent.click(menu.getByRole('button', { name: 'Передать команды' }));
  const dialog = within(screen.getByRole('dialog'));
  await dialog.findByRole('option', { name: 'Иван Петров (ivan)' });
  fireEvent.change(dialog.getByRole('combobox', { name: 'Новый трекер' }), { target: { value: 'ivan' } });
  fireEvent.click(dialog.getByRole('button', { name: 'Передать команды' }));
  await waitFor(() => expect(global.fetch).toHaveBeenCalledWith(expect.stringContaining('/team-cards/reassign'), expect.objectContaining({ body: JSON.stringify({ fromUsername: 'anna', toUsername: 'ivan', toUserFullName: ivan.fullName }) })));
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  expect(fetchUserTeams).toHaveBeenCalledTimes(2);
  expect(screen.getByRole('status')).toHaveTextContent('Команды переданы');
});

test('shows only activated trackers and does not offer deletion for them', async () => {
  mount();
  const active = await openMenu(anna.fullName);
  expect(active.queryByRole('button', { name: 'Удалить пользователя' })).not.toBeInTheDocument();
  expect(screen.queryByRole('link', { name: ivan.fullName })).not.toBeInTheDocument();
  expect(screen.getByText('Показаны 1–1 из 1')).toBeInTheDocument();
});

test('offers deletion for blocked users even when their enabled flag is still true', async () => {
  fetchTrackers.mockResolvedValue(pageable([{ ...anna, accountNonLocked: false }]));
  mount('/list-trackers?tab=locked');
  const menu = await openMenu(anna.fullName);
  expect(menu.getByRole('button', { name: 'Удалить пользователя' })).toBeInTheDocument();
});

test.each([['trackers', '/list-trackers'], ['administrators', '/list-admins']])('shows the same complete blocked directory when opened from %s', async (category, path) => {
  const blockedTracker = { ...anna, accountNonLocked: false, roles: ['TRACKER'] };
  const blockedAdmin = { ...ivan, accountNonLocked: false, roles: ['ADMIN'] };
  const catalog = users => async ({ page, filters }) => {
    const locked = filters.some(filter => filter.fieldName === 'accountNonLocked' && filter.value === false);
    return response({ content: locked ? [users[page]] : [{ ...users[0], enabled: true, accountNonLocked: true }], page: { totalPages: locked ? users.length : 1 } });
  };
  fetchTrackers.mockImplementation(catalog([blockedTracker]));
  // The repeated tracker also checks deduplication across overlapping role catalogs.
  fetchAdministrators.mockImplementation(catalog([blockedAdmin, blockedTracker]));
  mount(path, { role: 'SUPER_ADMIN', category });
  await screen.findByRole('link', { name: category === 'trackers' ? anna.fullName : ivan.fullName });
  fireEvent.click(screen.getByRole('button', { name: 'Заблокированные' }));
  expect(await screen.findByText('Показаны 1–2 из 2')).toBeInTheDocument();
  expect(screen.getAllByRole('link', { name: anna.fullName })).toHaveLength(1);
  expect(screen.getAllByRole('link', { name: ivan.fullName })).toHaveLength(1);
  expect(screen.getAllByRole('row')[1]).toHaveTextContent(ivan.fullName);
  expect(fetchSuperAdministrators).not.toHaveBeenCalled();
  expect(screen.getByRole('columnheader', { name: 'Пользователь' })).toBeInTheDocument();
  for (const fetchUsers of [fetchTrackers, fetchAdministrators]) {
    expect(fetchUsers).toHaveBeenCalledWith(expect.objectContaining({ filters: [{ fieldName: 'accountNonLocked', type: 'EQ', value: false }] }));
  }
});

test('workspace groups blocked users by primary role and combines role with search', async () => {
  const admin = { ...ivan, roles: ['ROLE_ADMIN'] };
  const owner = { ...ivan, username: 'owner', fullName: 'Яна', roles: ['ADMIN', 'ROLE_SUPER_ADMIN'] };
  fetchTrackers.mockResolvedValue(pageable([{ ...anna, roles: ['TRACKER'] }, admin]));
  fetchAdministrators.mockResolvedValue(pageable([admin, { ...admin, username: 'alex', fullName: 'Алексей' }]));
  fetchSuperAdministrators.mockResolvedValue(pageable([owner]));
  render(<MemoryRouter initialEntries={['/list-admins?tab=locked']}>
    <OrganizationWorkspaceContext.Provider value={{ organization: { id: 'one' } }}>
      <TrackerDirectoryPage role="SUPER_ADMIN" category="administrators" />
    </OrganizationWorkspaceContext.Provider>
  </MemoryRouter>);
  await screen.findByText('Показаны 1–4 из 4');
  expect(screen.getAllByRole('row').slice(1).map(row => within(row.cells[0]).getByRole('link').textContent))
    .toEqual(['Яна', 'Алексей', ivan.fullName, anna.fullName]);
  const select = screen.getByRole('combobox', { name: 'Роль' });
  fireEvent.click(screen.getByRole('button', { name: 'Суперадминистраторы · 1' }));
  expect(select).toHaveValue('SUPER_ADMIN');
  expect(screen.getByText('Показаны 1–1 из 1')).toBeInTheDocument();
  expect(screen.getByText('Яна')).toBeInTheDocument();
  fireEvent.change(select, { target: { value: 'ADMIN' } });
  expect(screen.getByRole('button', { name: 'Администраторы · 2' })).toHaveAttribute('aria-pressed', 'true');
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'иван' } });
  expect(screen.getByText(ivan.fullName)).toBeInTheDocument();
  expect(screen.queryByText('Алексей')).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Трекеры · 0' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Сбросить' }));
  expect(screen.getByText('Показаны 1–4 из 4')).toBeInTheDocument();
});

test('does not request the administrator catalog for an administrator viewing blocked trackers', async () => {
  mount('/list-trackers?tab=locked', { role: 'ADMIN' });
  await screen.findByRole('link', { name: anna.fullName });
  expect(fetchAdministrators).not.toHaveBeenCalled();
});

test('does not present a partial blocked directory as complete when one role catalog fails', async () => {
  fetchAdministrators.mockResolvedValue({ ok: false, status: 500 });
  mount('/list-trackers?tab=locked', { role: 'SUPER_ADMIN' });
  expect(await screen.findByRole('alert')).toHaveTextContent('Не удалось загрузить пользователей');
  expect(screen.queryByRole('link', { name: anna.fullName })).not.toBeInTheDocument();
});
