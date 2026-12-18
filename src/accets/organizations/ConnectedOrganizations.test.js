import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { act } from 'react';
import '@testing-library/jest-dom';
import { Link, MemoryRouter, Route, Routes } from 'react-router-dom';
import ConnectedOrganizations from './ConnectedOrganizations';
import * as api from '../../services/organizations';
import { loadRegistrationRequests, resolveRegistrationRequest } from '../../services/registration-requests';
jest.mock('../../services/registration-requests', () => ({ loadRegistrationRequests: jest.fn(async () => []), resolveRegistrationRequest: jest.fn() }));
jest.mock('../../services/organizations');
jest.mock('react-redux', () => ({ useSelector: selector => selector({ user: { user: { username: 'owner' } } }) }));
jest.mock('../app-shell/AppShell', () => ({ children }) => <main>{children}</main>);
const organization = { id: 'one', name: 'Университет', status: 'ACTIVE', active: true, registrationEnd: '', expired: false };
function mount(path = '/organizations') {
  return render(<MemoryRouter initialEntries={[path]}><Link to="/organizations/two?tab=administrators">Другая организация</Link><Routes><Route path="/organizations" element={<ConnectedOrganizations />} /><Route path="/organizations/:organizationId" element={<ConnectedOrganizations />} /></Routes></MemoryRouter>);
}
beforeEach(() => {
  jest.clearAllMocks();
  loadRegistrationRequests.mockResolvedValue([]);
  api.listOrganizations.mockResolvedValue([organization]);
  api.getOrganization.mockResolvedValue(organization);
  api.listOrganizationUsers.mockResolvedValue([]);
});

const pendingTracker = { id: 'pending', username: 'anna', fullName: 'Анна', roles: ['TRACKER'],
  requestedRole: 'TRACKER', organizationId: 'one', enabled: false, accountNonLocked: true };

test('disabled superadmins can be reactivated separately from active members and registration requests', async () => {
  const member = { ...pendingTracker, id: 'super', username: 'super', fullName: 'Суперадминистратор', roles: ['ROLE_SUPER_ADMIN'] };
  api.listOrganizationUsers.mockResolvedValue([member, pendingTracker]);
  api.setOrganizationUserEnabled.mockResolvedValue({ ...member, enabled: true });
  mount('/organizations/one?tab=administrators');
  const disabledTab = await screen.findByRole('button', { name: 'Отключённые суперадминистраторы · 1' });
  expect(screen.getByRole('button', { name: 'Администраторы · 0' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Трекеры · 0' })).toBeInTheDocument();
  expect(screen.queryByText('Суперадминистратор')).not.toBeInTheDocument();
  fireEvent.click(disabledTab);
  fireEvent.click(screen.getByText('Действия'));
  fireEvent.click(screen.getByRole('button', { name: 'Активировать пользователя' }));
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Подтвердить' }));
  await screen.findByRole('button', { name: 'Администраторы · 1' });
  expect(api.setOrganizationUserEnabled).toHaveBeenCalledWith('one', member, true);
  expect(screen.queryByRole('button', { name: /Отключённые суперадминистраторы/ })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Администраторы · 1' }));
  expect(screen.getByText('Суперадминистратор')).toBeInTheDocument();
});

test('no separate reactivation tab is offered when only inactive trackers or administrators exist', async () => {
  api.listOrganizationUsers.mockResolvedValue([pendingTracker, { ...pendingTracker, username: 'admin', roles: ['ADMIN'] }]);
  mount('/organizations/one?tab=administrators');
  await screen.findByRole('button', { name: 'Администраторы · 0' });
  expect(screen.queryByRole('button', { name: /Отключённые суперадминистраторы/ })).not.toBeInTheDocument();
});

test('approving a request immediately synchronizes the already loaded member actions', async () => {
  api.listOrganizationUsers.mockResolvedValue([pendingTracker]);
  loadRegistrationRequests.mockResolvedValue([pendingTracker]);
  resolveRegistrationRequest.mockResolvedValue(undefined);
  mount('/organizations/one');
  fireEvent.click(await screen.findByRole('button', { name: 'Подтвердить заявку: Анна' }));
  await screen.findByRole('button', { name: 'Заявки · 0' });
  fireEvent.click(screen.getByRole('button', { name: 'Трекеры · 1' }));
  fireEvent.click(await screen.findByText('Действия'));
  expect(screen.getByRole('button', { name: 'Отключить пользователя' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Активировать пользователя' })).not.toBeInTheDocument();
});

test('a pending approval excludes member changes until its confirmed state is applied', async () => {
  let finishApproval;
  api.listOrganizationUsers.mockResolvedValue([{ ...pendingTracker, enabled: true }]);
  loadRegistrationRequests.mockResolvedValue([pendingTracker]);
  resolveRegistrationRequest.mockImplementation(() => new Promise(resolve => { finishApproval = resolve; }));
  api.setOrganizationUserEnabled.mockResolvedValue({ ...pendingTracker, enabled: false });
  mount('/organizations/one');
  fireEvent.click(await screen.findByRole('button', { name: 'Подтвердить заявку: Анна' }));
  fireEvent.click(within(screen.getByRole('navigation', { name: 'Разделы организации' })).getByRole('button', { name: 'Трекеры · 1' }));
  fireEvent.click(await screen.findByText('Действия'));
  fireEvent.click(screen.getByRole('button', { name: 'Отключить пользователя' }));
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Подтвердить' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Дождитесь завершения предыдущего действия с этим пользователем.');
  expect(api.setOrganizationUserEnabled).not.toHaveBeenCalled();
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Отмена' }));
  await act(async () => finishApproval());
  fireEvent.click(await screen.findByRole('button', { name: 'Отключить пользователя' }));
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Подтвердить' }));
  await waitFor(() => expect(api.setOrganizationUserEnabled).toHaveBeenCalledWith('one', expect.objectContaining({ username: 'anna' }), false));
  expect(await screen.findByRole('button', { name: 'Трекеры · 0' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Отключить пользователя' })).not.toBeInTheDocument();
});

test('failed approval releases the shared member lock for a later account action', async () => {
  api.listOrganizationUsers.mockResolvedValue([{ ...pendingTracker, enabled: true }]);
  loadRegistrationRequests.mockResolvedValueOnce([pendingTracker]).mockResolvedValue([]);
  resolveRegistrationRequest.mockRejectedValue(new Error('Ошибка подтверждения'));
  api.setOrganizationUserEnabled.mockResolvedValue(pendingTracker);
  mount('/organizations/one');
  fireEvent.click(await screen.findByRole('button', { name: 'Подтвердить заявку: Анна' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Ошибка подтверждения');
  fireEvent.click(within(screen.getByRole('navigation', { name: 'Разделы организации' })).getByRole('button', { name: 'Трекеры · 1' }));
  fireEvent.click(await screen.findByText('Действия'));
  fireEvent.click(screen.getByRole('button', { name: 'Отключить пользователя' }));
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Подтвердить' }));
  expect(await screen.findByRole('button', { name: 'Трекеры · 0' })).toBeInTheDocument();
});

test('a late initial member snapshot cannot undo an already approved request', async () => {
  let finishMembers;
  api.listOrganizationUsers.mockImplementation(() => new Promise(resolve => { finishMembers = resolve; }));
  loadRegistrationRequests.mockResolvedValue([pendingTracker]);
  resolveRegistrationRequest.mockResolvedValue(undefined);
  mount('/organizations/one');
  fireEvent.click(await screen.findByRole('button', { name: 'Подтвердить заявку: Анна' }));
  await screen.findByRole('button', { name: 'Заявки · 0' });
  await act(async () => finishMembers([pendingTracker]));
  fireEvent.click(screen.getByRole('button', { name: 'Трекеры · 1' }));
  fireEvent.click(await screen.findByText('Действия'));
  expect(screen.getByRole('button', { name: 'Отключить пользователя' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Активировать пользователя' })).not.toBeInTheDocument();
});

test('a late member snapshot from another organization never replaces current members', async () => {
  let finishMembers;
  const second = { ...organization, id: 'two', name: 'Вторая организация' };
  api.getOrganization.mockImplementation(async id => id === 'two' ? second : organization);
  api.listOrganizationUsers.mockImplementation(id => id === 'one'
    ? new Promise(resolve => { finishMembers = resolve; })
    : Promise.resolve([{ ...pendingTracker, username: 'boris', fullName: 'Борис', organizationId: 'two', roles: ['ADMIN'], enabled: true }]));
  mount('/organizations/one?tab=trackers');
  await screen.findByRole('heading', { name: 'Университет' });
  fireEvent.click(screen.getByRole('link', { name: 'Другая организация' }));
  await screen.findByText('Борис');
  await act(async () => finishMembers([pendingTracker]));
  expect(screen.getByText('Борис')).toBeInTheDocument();
  expect(screen.queryByText('Анна')).not.toBeInTheDocument();
});

test('only approved trackers appear in the organization count and list', async () => {
  api.listOrganizationUsers.mockResolvedValue([pendingTracker]);
  loadRegistrationRequests.mockResolvedValue([pendingTracker]);
  resolveRegistrationRequest.mockResolvedValue(undefined);
  mount('/organizations/one?tab=trackers');
  await screen.findByRole('button', { name: 'Трекеры · 0' });
  expect(screen.queryByText('Анна')).not.toBeInTheDocument();
  fireEvent.click(await screen.findByRole('button', { name: 'Заявки · 1' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Подтвердить заявку: Анна' }));
  const tabs = within(screen.getByRole('navigation', { name: 'Разделы организации' }));
  fireEvent.click(await tabs.findByRole('button', { name: 'Трекеры · 1' }));
  expect(screen.getByText('@anna')).toBeInTheDocument();
  expect(screen.queryByText(/^Роль:/)).not.toBeInTheDocument();
});

test('a pending administrator joins the administrators tab only after approval', async () => {
  const admin = { ...pendingTracker, roles: ['ADMIN'], requestedRole: 'ADMIN' };
  api.listOrganizationUsers.mockResolvedValue([admin]);
  loadRegistrationRequests.mockResolvedValue([admin]);
  resolveRegistrationRequest.mockResolvedValue(undefined);
  mount('/organizations/one?tab=administrators');
  await screen.findByRole('button', { name: 'Администраторы · 0' });
  expect(screen.queryByText('Анна')).not.toBeInTheDocument();
  fireEvent.click(await screen.findByRole('button', { name: 'Заявки · 1' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Подтвердить заявку: Анна' }));
  const tabs = within(screen.getByRole('navigation', { name: 'Разделы организации' }));
  fireEvent.click(await tabs.findByRole('button', { name: 'Администраторы · 1' }));
  expect(await screen.findByText('Анна')).toBeInTheDocument();
  expect(screen.queryByText(/^Роль:/)).not.toBeInTheDocument();
});

test('a confirmed admin promotion refreshes pending registration requests', async () => {
  const admin = { ...pendingTracker, roles: ['ADMIN'], requestedRole: 'ADMIN', enabled: true };
  api.listOrganizationUsers.mockResolvedValue([admin]);
  loadRegistrationRequests.mockResolvedValueOnce([pendingTracker]).mockResolvedValue([]);
  api.promoteOrganizationAdmin.mockResolvedValue({ ...admin, roles: ['SUPER_ADMIN'] });
  mount('/organizations/one?tab=administrators');
  await screen.findByRole('button', { name: 'Заявки · 1' });
  fireEvent.click(await screen.findByText('Действия'));
  fireEvent.click(screen.getByRole('button', { name: 'Сделать суперадминистратором' }));
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Назначить' }));
  expect(await screen.findByRole('button', { name: 'Заявки · 0' })).toBeInTheDocument();
  expect(screen.getByText('Анна')).toBeInTheDocument();
  expect(screen.queryByText('Сделать суперадминистратором')).not.toBeInTheDocument();
});

test('real forms expose only name and optional expiration date, and refresh after create', async () => {
  api.createOrganization.mockResolvedValue({ ...organization, id: 'two', name: 'Новая организация' });
  mount();
  await screen.findByText('Университет');
  fireEvent.click(screen.getByRole('button', { name: 'Создать организацию' }));
  const dialog = within(screen.getByRole('dialog'));
  expect(dialog.queryByLabelText(/Телефон/)).not.toBeInTheDocument();
  expect(dialog.queryByLabelText(/Почта/)).not.toBeInTheDocument();
  fireEvent.change(dialog.getByLabelText('Название организации *'), { target: { value: 'Новая организация' } });
  fireEvent.click(dialog.getByRole('button', { name: 'Создать организацию' }));
  expect(await screen.findByText('Новая организация')).toBeInTheDocument();
  expect(api.createOrganization).toHaveBeenCalledWith({ name: 'Новая организация', registrationEnd: '' });
});

test('real delete uses the name rather than collecting an unsupported password', async () => {
  api.deleteOrganization.mockResolvedValue(undefined);
  mount();
  fireEvent.click(await screen.findByRole('button', { name: 'Изменить: Университет' }));
  fireEvent.click(screen.getByRole('button', { name: 'Удалить организацию' }));
  fireEvent.click(screen.getByRole('button', { name: 'Продолжить удаление' }));
  expect(screen.queryByLabelText('Пароль')).not.toBeInTheDocument();
  const submit = screen.getByRole('button', { name: 'Удалить навсегда' });
  expect(submit).toBeDisabled();
  fireEvent.change(screen.getByLabelText('Название организации'), { target: { value: 'Университет' } });
  fireEvent.click(submit);
  expect(await screen.findByText('Организаций пока нет.')).toBeInTheDocument();
  expect(api.deleteOrganization).toHaveBeenCalledWith('one', { confirmation: 'Университет' });
});

test('loading errors can be retried without showing a fake empty list', async () => {
  api.listOrganizations.mockRejectedValueOnce(new Error('Нет доступа'));
  mount();
  expect(await screen.findByRole('alert')).toHaveTextContent('Нет доступа');
  expect(screen.queryByText('Организаций пока нет.')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Повторить' }));
  expect(await screen.findByText('Университет')).toBeInTheDocument();
});

test('detail membership is scoped and only the server-supported promotion is offered', async () => {
  api.listOrganizationUsers.mockResolvedValue([{ id: 'u1', fullName: 'Админ', username: 'admin', roles: ['ADMIN'], organizationId: 'one', enabled: true }]);
  mount('/organizations/one?tab=administrators');
  expect(await screen.findByText('Админ')).toBeInTheDocument();
  expect(api.listOrganizationUsers).toHaveBeenCalledWith('one');
  fireEvent.click(screen.getByText('Действия'));
  expect(screen.queryByRole('button', { name: 'Сделать оверлордом' })).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Сделать суперадминистратором' })).toBeEnabled();
  expect(screen.queryByRole('button', { name: 'Связаться' })).not.toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Открыть организацию' })).toHaveAttribute('href', '/organizations/one/workspace/streams');
  expect(await screen.findByRole('button', { name: 'Заявки · 0' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Потоки и команды' })).not.toBeInTheDocument();
});

test('a late save for organization A never replaces organization B after navigation', async () => {
  const second = { ...organization, id: 'two', name: 'Вторая организация' };
  api.getOrganization.mockImplementation(async id => id === 'two' ? second : organization);
  let finish;
  api.updateOrganization.mockImplementation(() => new Promise(resolve => { finish = resolve; }));
  mount('/organizations/one?tab=administrators');
  fireEvent.click(await screen.findByRole('button', { name: 'Изменить' }));
  fireEvent.change(screen.getByLabelText('Название организации *'), { target: { value: 'Сохранённая первая' } });
  fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }));
  fireEvent.click(screen.getByRole('link', { name: 'Другая организация' }));
  expect(await screen.findByRole('heading', { name: 'Вторая организация' })).toBeInTheDocument();
  await act(async () => finish({ ...organization, name: 'Сохранённая первая' }));
  expect(screen.getByRole('heading', { name: 'Вторая организация' })).toBeInTheDocument();
  expect(screen.queryByRole('heading', { name: 'Сохранённая первая' })).not.toBeInTheDocument();
});
