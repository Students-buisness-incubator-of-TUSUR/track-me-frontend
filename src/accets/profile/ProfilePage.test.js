import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import '@testing-library/jest-dom';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import ProfilePage from './ProfilePage';
import { fetchTeams, fetchUserInfo, fetchUserPhoto, updateUserInfo, updateUserPhoto } from '../../services/requests';

jest.mock('../app-shell/AppShell', () => function Shell({ children }) { return <main>{children}</main>; });
jest.mock('../../services/requests', () => ({
  fetchTeams: jest.fn(), fetchUserInfo: jest.fn(), fetchUserPhoto: jest.fn(),
  updateUserInfo: jest.fn(), updateUserPhoto: jest.fn(),
}));

const user = { username: 'anna', fullName: 'Анна Смирнова', email: 'anna@example.com',
  phoneNumber: '+79135551234', roles: ['TRACKER'], avatarUrl: '/avatar/anna', enabled: true };
const other = { ...user, username: 'ivan', fullName: 'Иван Петров', email: 'ivan@example.com' };
const response = data => ({ ok: true, status: 200, json: async () => data });
const blobResponse = () => ({ ok: true, status: 200, blob: async () => new Blob(['photo'], { type: 'image/png' }) });

function OriginState() {
  return <output data-testid="origin-state">{JSON.stringify(useLocation().state)}</output>;
}

function mount(path = '/profile') {
  return render(<MemoryRouter initialEntries={[path]}><Routes>
    <Route path="/profile" element={<ProfilePage />} />
    <Route path="/profile/:username" element={<ProfilePage />} />
    <Route path="*" element={<OriginState />} />
  </Routes></MemoryRouter>);
}

async function loaded() {
  return screen.findByRole('textbox', { name: 'ФИО *' });
}

test('preserves the profile source when opening all personal teams', async () => {
  mount('/profile?tab=teams#list');
  await loaded();
  fireEvent.click(screen.getByRole('link', { name: /Все мои команды/ }));
  expect(JSON.parse(screen.getByTestId('origin-state').textContent)).toEqual({ from: '/profile?tab=teams#list', returnState: null });
});

beforeEach(() => {
  jest.clearAllMocks();
  fetchUserInfo.mockResolvedValue(response(user));
  fetchUserPhoto.mockImplementation(async () => blobResponse());
  fetchTeams.mockResolvedValue(response({ content: [], page: { totalPages: 1 } }));
  updateUserInfo.mockResolvedValue(response());
  updateUserPhoto.mockResolvedValue(response());
  URL.createObjectURL = jest.fn().mockReturnValue('blob:profile');
  URL.revokeObjectURL = jest.fn();
});

test('renders the editable personal data card and saves only changed data', async () => {
  mount();
  const name = await loaded();
  const save = screen.getByRole('button', { name: 'Сохранить' });
  expect(save).toBeDisabled();
  expect(screen.getByRole('textbox', { name: 'Имя пользователя' })).toHaveAttribute('readonly');
  fireEvent.change(name, { target: { value: ' Анна Петрова ' } });
  expect(save).toBeEnabled();
  fetchUserInfo.mockResolvedValueOnce(response({ ...user, fullName: 'Анна Петрова' }));
  fireEvent.click(save);
  expect(await screen.findByRole('status')).toHaveTextContent('Изменения сохранены');
  expect(updateUserInfo).toHaveBeenCalledWith({ newUserData: {
    fullName: 'Анна Петрова', email: user.email, phoneNumber: user.phoneNumber, avatarUrl: user.avatarUrl,
  } });
  expect(updateUserInfo.mock.calls[0][0].newUserData).not.toHaveProperty('roles');
  expect(updateUserInfo.mock.calls[0][0].newUserData).not.toHaveProperty('username');
  expect(fetchUserInfo).toHaveBeenCalledTimes(2);
  expect(save).toBeDisabled();
});

test.each(['TRACKER', 'ADMIN'])('%s sends the full normalized profile when only reminders change', async role => {
  const profile = { ...user, roles: [role], fullName: ' Анна Смирнова ', email: ' anna@example.com ',
    phoneNumber: '+7 (913) 555-12-34' };
  fetchUserInfo.mockResolvedValueOnce(response(profile))
    .mockResolvedValueOnce(response({ ...profile, meetingRemindersEnabled: false }));
  mount();
  const checkbox = await screen.findByRole('checkbox', { name: /Получать напоминания о встречах/ });
  expect(checkbox).toBeChecked();
  expect(checkbox).toHaveAccessibleDescription(/Хотите получать .*за 3 дня и за 1 день до её начала\?/);
  fireEvent.click(checkbox);
  expect(checkbox).not.toBeChecked();
  expect(checkbox).toHaveAccessibleDescription(/Включите, чтобы получать .*за 3 дня и за 1 день/);
  fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }));
  expect(await screen.findByRole('status')).toHaveTextContent('Изменения сохранены');
  expect(updateUserInfo).toHaveBeenCalledWith({ newUserData: {
    fullName: user.fullName, email: user.email, phoneNumber: user.phoneNumber,
    avatarUrl: user.avatarUrl, meetingRemindersEnabled: false,
  } });
  expect(checkbox).not.toBeChecked();
  expect(screen.getByRole('button', { name: 'Сохранить' })).toBeDisabled();
});

test.each(['TRACKER', 'ADMIN'])('%s can change reminders without a phone when the server supports it', async role => {
  const profile = { ...user, roles: [role], phoneNumber: null, meetingRemindersEnabled: true };
  fetchUserInfo.mockResolvedValueOnce(response(profile))
    .mockResolvedValueOnce(response({ ...profile, meetingRemindersEnabled: false }));
  mount();
  fireEvent.click(await screen.findByRole('checkbox'));
  fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }));
  expect(await screen.findByRole('status')).toHaveTextContent('Изменения сохранены');
  expect(updateUserInfo).toHaveBeenCalledWith({ newUserData: { meetingRemindersEnabled: false } });
});

test('sends the full profile when re-enabling reminders for a complete account', async () => {
  fetchUserInfo.mockResolvedValueOnce(response({ ...user, meetingRemindersEnabled: false }))
    .mockResolvedValueOnce(response({ ...user, meetingRemindersEnabled: true }));
  mount();
  fireEvent.click(await screen.findByRole('checkbox'));
  fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }));
  expect(await screen.findByRole('status')).toHaveTextContent('Изменения сохранены');
  expect(updateUserInfo).toHaveBeenCalledWith({ newUserData: {
    fullName: user.fullName, email: user.email, phoneNumber: user.phoneNumber,
    avatarUrl: user.avatarUrl, meetingRemindersEnabled: true,
  } });
});

test('requires a valid profile when the server does not expose the reminder setting', async () => {
  fetchUserInfo.mockResolvedValueOnce(response({ ...user, phoneNumber: null }));
  mount();
  fireEvent.click(await screen.findByRole('checkbox'));
  fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }));
  expect(screen.getByText('Введите телефон: от 10 до 15 цифр')).toBeInTheDocument();
  expect(updateUserInfo).not.toHaveBeenCalled();
});

test('restores a saved opt-out on cancel and saves re-enabling with profile changes', async () => {
  fetchUserInfo.mockResolvedValueOnce(response({ ...user, meetingRemindersEnabled: false }))
    .mockResolvedValueOnce(response({ ...user, meetingRemindersEnabled: true, fullName: 'Анна' }));
  mount();
  const checkbox = await screen.findByRole('checkbox');
  expect(checkbox).not.toBeChecked();
  fireEvent.click(checkbox);
  fireEvent.click(screen.getByRole('button', { name: 'Отменить изменения' }));
  expect(checkbox).not.toBeChecked();
  expect(updateUserInfo).not.toHaveBeenCalled();
  fireEvent.click(checkbox);
  fireEvent.change(await loaded(), { target: { value: 'Анна' } });
  fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }));
  expect(await screen.findByRole('status')).toHaveTextContent('Изменения сохранены');
  expect(updateUserInfo).toHaveBeenCalledWith({ newUserData: expect.objectContaining({
    meetingRemindersEnabled: true, fullName: 'Анна',
  }) });
  expect(checkbox).toBeChecked();
});

test('shows the default reminder setting when the server omits it after saving', async () => {
  mount();
  const checkbox = await screen.findByRole('checkbox');
  fireEvent.click(checkbox);
  fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Не удалось подтвердить сохранение');
  expect(checkbox).toBeChecked();
  expect(screen.getByRole('button', { name: 'Сохранить' })).toBeDisabled();
});

test('uses the saved profile when the server does not confirm the reminder change', async () => {
  mount();
  const name = await loaded();
  const checkbox = await screen.findByRole('checkbox');
  const save = screen.getByRole('button', { name: 'Сохранить' });
  fireEvent.change(name, { target: { value: 'Анна Петрова' } });
  fireEvent.click(checkbox);
  fetchUserInfo.mockResolvedValueOnce(response({ ...user, fullName: 'Анна Петрова', meetingRemindersEnabled: true }));
  fireEvent.click(save);
  expect(await screen.findByRole('alert')).toHaveTextContent('Не удалось подтвердить сохранение');
  expect(checkbox).toBeChecked();
  expect(save).toBeDisabled();
  fireEvent.change(name, { target: { value: 'Черновик' } });
  fireEvent.click(screen.getByRole('button', { name: 'Отменить изменения' }));
  expect(name).toHaveValue('Анна Петрова');
});

test('normalizes unchanged whitespace without making a write and restores a cancelled draft', async () => {
  mount();
  const name = await loaded();
  fireEvent.change(name, { target: { value: ' Анна Смирнова ' } });
  expect(screen.getByRole('button', { name: 'Сохранить' })).toBeDisabled();
  fireEvent.change(name, { target: { value: 'Другое имя' } });
  fireEvent.click(screen.getByRole('button', { name: 'Отменить изменения' }));
  expect(name).toHaveValue(user.fullName);
  expect(updateUserInfo).not.toHaveBeenCalled();
});

test('validates required fields, focuses the first error and keeps the draft', async () => {
  mount();
  const name = await loaded();
  fireEvent.change(name, { target: { value: '' } });
  fireEvent.change(screen.getByRole('textbox', { name: 'Почта *' }), { target: { value: 'invalid' } });
  fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }));
  expect(screen.getByRole('alert')).toHaveTextContent('Проверьте выделенные поля');
  expect(name).toHaveFocus();
  expect(name).toHaveAttribute('aria-invalid', 'true');
  expect(screen.getByText('Введите корректную почту')).toBeInTheDocument();
  expect(updateUserInfo).not.toHaveBeenCalled();
});

test('preserves a server validation error and draft instead of replacing it with generic success', async () => {
  updateUserInfo.mockResolvedValueOnce({ ok: false, status: 400, json: async () => ({ message: 'Эта почта уже используется' }) });
  mount();
  const name = await loaded();
  fireEvent.change(name, { target: { value: 'Новое имя' } });
  fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Эта почта уже используется');
  expect(name).toHaveValue('Новое имя');
  expect(screen.getByRole('button', { name: 'Сохранить' })).toBeEnabled();
});

test('does not claim verified saving if the read-back fails', async () => {
  mount();
  const name = await loaded();
  fetchUserInfo.mockResolvedValueOnce({ ok: false, status: 500 });
  fireEvent.change(name, { target: { value: 'Новое имя' } });
  fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('проверить сохранение не удалось');
  expect(screen.queryByText('Изменения сохранены')).not.toBeInTheDocument();
  expect(name).toHaveValue('Новое имя');
  expect(screen.getByRole('button', { name: 'Сохранить' })).toBeDisabled();
});

test.each(['HTTP', 'network'])('keeps accepted profile fields but leaves reminders unconfirmed after a %s read-back failure', async failure => {
  mount();
  const name = await loaded();
  const checkbox = screen.getByRole('checkbox');
  const save = screen.getByRole('button', { name: 'Сохранить' });
  fireEvent.change(name, { target: { value: ' Анна Петрова ' } });
  fireEvent.click(checkbox);
  if (failure === 'HTTP') fetchUserInfo.mockResolvedValueOnce({ ok: false, status: 500 });
  else fetchUserInfo.mockRejectedValueOnce(new Error('offline'));
  fireEvent.click(save);
  expect(await screen.findByRole('alert')).toHaveTextContent('проверить сохранение не удалось');
  expect(checkbox).not.toBeChecked();
  expect(save).toBeEnabled();
  fireEvent.click(screen.getByRole('button', { name: 'Отменить изменения' }));
  expect(name).toHaveValue('Анна Петрова');
  expect(checkbox).toBeChecked();
  expect(save).toBeDisabled();

  fetchUserInfo.mockResolvedValueOnce(response({ ...user, fullName: 'Анна Петрова', meetingRemindersEnabled: false }));
  fireEvent.click(checkbox);
  fireEvent.click(save);
  expect(await screen.findByRole('status')).toHaveTextContent('Изменения сохранены');
  expect(updateUserInfo).toHaveBeenNthCalledWith(2, { newUserData: {
    fullName: 'Анна Петрова', email: user.email, phoneNumber: user.phoneNumber,
    avatarUrl: user.avatarUrl, meetingRemindersEnabled: false,
  } });
});

test('prevents duplicate profile updates while saving', async () => {
  let finish;
  updateUserInfo.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
  mount();
  const name = await loaded();
  fireEvent.change(name, { target: { value: 'Новое имя' } });
  fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }));
  const saving = screen.getByRole('button', { name: 'Сохраняем…' });
  expect(saving).toBeDisabled();
  fireEvent.click(saving);
  expect(updateUserInfo).toHaveBeenCalledTimes(1);
  finish(response());
  expect(await screen.findByRole('button', { name: 'Сохранить' })).toBeInTheDocument();
});

test('loads and retries a failed profile request', async () => {
  fetchUserInfo.mockRejectedValueOnce(new Error('Нет соединения'));
  mount();
  expect(await screen.findByRole('alert')).toHaveTextContent('Нет соединения');
  fireEvent.click(screen.getByRole('button', { name: 'Повторить' }));
  expect(await loaded()).toHaveValue(user.fullName);
});

test('leaves another user read-only and never uses the current-account update endpoint for them', async () => {
  fetchUserInfo.mockResolvedValueOnce(response({ ...user, roles: ['ADMIN'] })).mockResolvedValueOnce(response(other));
  mount('/profile/ivan');
  const name = await loaded();
  expect(name).toHaveValue(other.fullName);
  expect(name).toHaveAttribute('readonly');
  expect(screen.queryByRole('button', { name: 'Сохранить' })).not.toBeInTheDocument();
  expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
  expect(screen.queryByLabelText('Загрузить фото')).not.toBeInTheDocument();
  expect(fetchUserPhoto).not.toHaveBeenCalled();
  expect(updateUserInfo).not.toHaveBeenCalled();
  expect(screen.getByRole('link', { name: /Все команды пользователя/ })).toHaveAttribute('href', '/all-team-cards?username=ivan');
});

test.each([[403, 'Нет доступа к просмотру этого профиля'], [404, 'Пользователь не найден']])('shows the target profile HTTP %s error', async (status, message) => {
  fetchUserInfo.mockResolvedValueOnce(response({ ...user, roles: ['ADMIN'] })).mockResolvedValueOnce({ ok: false, status });
  mount('/profile/ivan');
  expect(await screen.findByRole('alert')).toHaveTextContent(message);
  expect(updateUserInfo).not.toHaveBeenCalled();
});

test('loads every team page, hides expelled teams and does not report a failed count as zero', async () => {
  fetchTeams.mockResolvedValueOnce(response({ content: [{ id: 'a', name: 'Альфа', enabled: true }], page: { totalPages: 2 } }))
    .mockResolvedValueOnce(response({ content: [{ id: 'b', name: 'Бета', enabled: true }, { id: 'c', name: 'Отчислена', passive: true }], page: { totalPages: 2 } }));
  mount();
  await loaded();
  expect(await screen.findByRole('link', { name: 'Бета' })).toBeInTheDocument();
  expect(screen.queryByRole('link', { name: 'Отчислена' })).not.toBeInTheDocument();
  expect(fetchTeams).toHaveBeenCalledTimes(2);
  expect(fetchTeams.mock.calls[1][0].page).toBe(1);
  expect(screen.getByRole('heading', { name: 'Мои команды 2' })).toBeInTheDocument();
});

test('retries a team loading failure separately from the profile form', async () => {
  fetchTeams.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(response({ content: [{ id: 'a', name: 'Альфа' }] }));
  mount();
  const name = await loaded();
  fireEvent.change(name, { target: { value: 'Несохранённое имя' } });
  const teams = screen.getByRole('complementary');
  expect(await within(teams).findByRole('alert')).toHaveTextContent('Не удалось загрузить команды');
  fireEvent.click(within(teams).getByRole('button', { name: 'Повторить' }));
  expect(await within(teams).findByRole('link', { name: 'Альфа' })).toBeInTheDocument();
  expect(name).toHaveValue('Несохранённое имя');
  expect(fetchUserInfo).toHaveBeenCalledTimes(1);
});

test('restores total and enabled-card counters across every team page', async () => {
  fetchTeams.mockResolvedValueOnce(response({ content: [{ id: 'a', name: 'Активная', enabled: true }], page: { totalPages: 2 } }))
    .mockResolvedValueOnce(response({ content: [{ id: 'b', name: 'Неактивная', enabled: false }, { id: 'c', name: 'Отчисленная', passive: true, enabled: true }], page: { totalPages: 2 } }));
  mount();
  await loaded();
  await screen.findByRole('link', { name: 'Активная' });
  expect(screen.getByText('Всего команд').closest('div')).toHaveTextContent('Всего команд3');
  expect(screen.getByText('Активных команд').closest('div')).toHaveTextContent('Активных команд2');
});

test('does not replace unavailable team counts with fabricated zeroes', async () => {
  fetchTeams.mockRejectedValue(new Error('offline'));
  mount();
  await loaded();
  await within(screen.getByRole('complementary')).findByRole('alert');
  expect(screen.queryByText('Всего команд')).not.toBeInTheDocument();
});



test('does not render unsupported organization or Yandex controls', async () => {
  mount();
  await loaded();
  expect(screen.queryByText('Мои организации')).not.toBeInTheDocument();
  expect(screen.queryByText('Яндекс ID')).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Сменить пароль' })).toBeInTheDocument();
});

test('asks before leaving a modified profile and preserves draft on cancel', async () => {
  mount();
  const name = await loaded();
  fireEvent.change(name, { target: { value: 'Несохранённый профиль' } });
  fireEvent.click(screen.getByRole('link', { name: /Все мои команды/ }));
  expect(screen.getByRole('dialog', { name: 'Сохранить изменения?' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Остаться в профиле' }));
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(name).toHaveValue('Несохранённый профиль');
});


test('does not display or request profile photos', async () => {
  mount();
  await loaded();
  expect(screen.queryByRole('img', { name: 'Фото профиля' })).not.toBeInTheDocument();
  expect(screen.queryByLabelText('Загрузить фото')).not.toBeInTheDocument();
  expect(fetchUserPhoto).not.toHaveBeenCalled();
  expect(updateUserPhoto).not.toHaveBeenCalled();
});
