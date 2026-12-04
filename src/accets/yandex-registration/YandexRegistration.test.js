import '@testing-library/jest-dom';
import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import YandexRegistration, { validateRegistration } from './YandexRegistration';

const organization = { id: '18a0b45d-a27f-4dc5-b7c1-a6ee4a696ce3', name: 'Университет' };
const valid = { username: 'newuser', role: 'TRACKER', organizationId: organization.id, licenseAccepted: true, policyAccepted: true, consent: true, phoneNumber: '' };
const response = (data, ok = true) => ({ ok, headers: { get: () => 'application/json' }, json: async () => data });
beforeEach(() => {
    global.fetch = jest.fn().mockResolvedValueOnce(response({ ssoUri: 'http://localhost:9000' }))
        .mockResolvedValueOnce(response({ pending: true, email: 'test@yandex.ru', csrfHeader: 'X-CSRF-TOKEN', csrfToken: 'csrf' }))
        .mockResolvedValueOnce(response([organization]));
    HTMLDialogElement.prototype.showModal = jest.fn();
    HTMLDialogElement.prototype.close = jest.fn();
});
afterEach(() => jest.restoreAllMocks());
test.each(['licenseAccepted', 'policyAccepted', 'consent'])('requires %s independently', key => {
    expect(validateRegistration({ ...valid, [key]: false })).toHaveProperty(key);
});
test('rejects privileged roles and malformed usernames', () => {
    expect(validateRegistration({ ...valid, role: 'SUPER_ADMIN', username: '@' })).toHaveProperty('role');
    expect(validateRegistration({ ...valid, username: 'a' })).toHaveProperty('username');
});

test('requires an organization returned by the real available endpoint', async () => {
    expect(validateRegistration({ ...valid, organizationId: '' })).toHaveProperty('organizationId');
    expect(validateRegistration({ ...valid, organizationId: 'unknown' }, [organization])).toHaveProperty('organizationId');
    render(<YandexRegistration />);
    await screen.findByRole('option', { name: organization.name });
    expect(global.fetch).toHaveBeenLastCalledWith('http://localhost:9000/api/v1/organizations/available', expect.objectContaining({ credentials: 'include', signal: expect.anything() }));
    expect(screen.getByLabelText('Организация')).toHaveValue('');
    fireEvent.change(screen.getByLabelText(/Имя пользователя/), { target: { value: 'newuser' } });
    fireEvent.change(screen.getByLabelText('Роль'), { target: { value: 'TRACKER' } });
    screen.getAllByRole('checkbox').forEach(box => fireEvent.click(box));
    expect(screen.getByRole('button', { name: 'Завершить регистрацию' })).toBeDisabled();
    fireEvent.submit(screen.getByRole('form', { name: 'Регистрация' }));
    expect(screen.getByText('Выберите организацию из списка.')).toBeInTheDocument();
    expect(global.fetch).toHaveBeenCalledTimes(3);
});

test.each(['network', 'http', 'invalid'])('organization %s error is recoverable without losing form values', async failure => {
    global.fetch.mockReset().mockResolvedValueOnce(response({ ssoUri: 'http://localhost:9000' }))
        .mockResolvedValueOnce(response({ pending: true, email: 'test@yandex.ru' }));
    if (failure === 'network') global.fetch.mockRejectedValueOnce(new Error('offline'));
    else global.fetch.mockResolvedValueOnce(response(failure === 'invalid' ? {} : [], failure !== 'http'));
    global.fetch.mockResolvedValueOnce(response([organization]));
    render(<YandexRegistration />);
    await screen.findByRole('alert');
    expect(screen.getByLabelText('Организация')).toBeDisabled();
    fireEvent.change(screen.getByLabelText(/Имя пользователя/), { target: { value: 'newuser' } });
    fireEvent.click(screen.getByRole('button', { name: 'Повторить загрузку организаций' }));
    await screen.findByRole('option', { name: organization.name });
    expect(screen.getByLabelText('Организация')).toBeEnabled();
    expect(screen.getByLabelText(/Имя пользователя/)).toHaveValue('newuser');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
});

test('empty available list blocks registration instead of choosing a default organization', async () => {
    global.fetch.mockReset().mockResolvedValueOnce(response({ ssoUri: 'http://localhost:9000' }))
        .mockResolvedValueOnce(response({ pending: true, email: 'test@yandex.ru' }))
        .mockResolvedValueOnce(response([]));
    render(<YandexRegistration />);
    await screen.findByText('Нет организаций, доступных для регистрации.');
    expect(screen.getByLabelText('Организация')).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Завершить регистрацию' })).toBeDisabled();
});

test('pending organization loading blocks submission until data arrives', async () => {
    let resolveOrganizations;
    global.fetch.mockReset().mockResolvedValueOnce(response({ ssoUri: 'http://localhost:9000' }))
        .mockResolvedValueOnce(response({ pending: true, email: 'test@yandex.ru' }))
        .mockImplementationOnce(() => new Promise(resolve => { resolveOrganizations = resolve; }));
    render(<YandexRegistration />);
    await screen.findByText('Загрузка организаций…');
    expect(screen.getByLabelText('Организация')).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Завершить регистрацию' })).toBeDisabled();
    resolveOrganizations(response([organization]));
    await waitFor(() => expect(screen.getByLabelText('Организация')).toBeEnabled());
});
test('loads confirmed profile, strips @, requires all consents and submits with session CSRF', async () => {
    global.fetch.mockResolvedValueOnce(response({ registered: true, message: 'Аккаунт ожидает активации' }));
    render(<YandexRegistration />);
    await screen.findByText('test@yandex.ru');
    const button = screen.getByRole('button', { name: 'Завершить регистрацию' });
    expect(button).toBeDisabled();
    expect(screen.getByLabelText('Роль')).toHaveValue('');
    fireEvent.change(screen.getByLabelText(/Имя пользователя/), { target: { value: '@newuser' } });
    expect(screen.getByLabelText(/Имя пользователя/)).toHaveValue('newuser');
    fireEvent.change(screen.getByLabelText('Роль'), { target: { value: 'TRACKER' } });
    await screen.findByRole('option', { name: organization.name });
    fireEvent.change(screen.getByLabelText('Организация'), { target: { value: organization.id } });
    screen.getAllByRole('checkbox').forEach(box => { expect(box).not.toBeChecked(); fireEvent.click(box); });
    expect(button).toBeEnabled();
    fireEvent.click(button);
    await screen.findByRole('heading', { name: 'Заявка принята' });
    expect(global.fetch).toHaveBeenLastCalledWith('http://localhost:9000/client/social/registration', expect.objectContaining({
        credentials: 'include', headers: { 'Content-Type': 'application/json', 'X-CSRF-TOKEN': 'csrf' }, body: JSON.stringify(valid),
    }));
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Вернуться на страницу входа' })).toHaveAttribute('href', '/');
});
test('opens agreement in place and closes it', async () => {
    render(<YandexRegistration />);
    await screen.findByText('test@yandex.ru');
    fireEvent.click(screen.getByRole('button', { name: /лицензионного соглашения/ }));
    expect(HTMLDialogElement.prototype.showModal).toHaveBeenCalled();
    fireEvent.click(screen.getByLabelText('Закрыть соглашение'));
    expect(HTMLDialogElement.prototype.close).toHaveBeenCalled();
});
test('does not display registration when the pending session is missing', async () => {
    global.fetch = jest.fn().mockResolvedValueOnce(response({ ssoUri: 'http://localhost:9000' }))
        .mockResolvedValueOnce(response({ pending: false }));
    render(<YandexRegistration />);
    await screen.findByText(/Сначала подтвердите/);
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
});
test('shows loading errors', async () => {
    global.fetch = jest.fn().mockRejectedValue(new Error('Нет связи с SSO'));
    render(<YandexRegistration />);
    expect(await screen.findByText('Нет связи с SSO')).toBeInTheDocument();
});

test('Google uses the same registration fields as Yandex', async () => {
    global.fetch = jest.fn().mockResolvedValueOnce(response({ ssoUri: 'http://localhost:9000' }))
        .mockResolvedValueOnce(response({ pending: true, provider: 'google', email: 'test@gmail.com', phoneNumber: '+79001234567', csrfHeader: 'X-CSRF-TOKEN', csrfToken: 'csrf' }))
        .mockResolvedValueOnce(response([organization]));
    render(<YandexRegistration />);
    expect(await screen.findByText(/test@gmail.com/)).toBeInTheDocument();
    expect(screen.getByLabelText(/Имя пользователя/)).toBeInTheDocument();
    expect(screen.getByLabelText('Роль')).toBeInTheDocument();
    expect(screen.getByLabelText('Телефон')).toHaveValue('+79001234567');
});

test('accepting the license in the dialog checks only its own consent', async () => {
    render(<YandexRegistration />);
    await screen.findByText('test@yandex.ru');
    fireEvent.click(screen.getByRole('button', { name: /лицензионного соглашения/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Принимаю условия', hidden: true }));
    expect(screen.getByRole('checkbox', { name: 'Принимаю условия лицензионного соглашения' })).toBeChecked();
    expect(screen.getAllByRole('checkbox').filter(box => box.checked)).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Завершить регистрацию' })).toBeDisabled();
    expect(HTMLDialogElement.prototype.close).toHaveBeenCalled();
});

test('validates optional formatted phone and shows field errors on blur', async () => {
    expect(validateRegistration({ ...valid, phoneNumber: '+7 (913) 123-45-67' })).not.toHaveProperty('phoneNumber');
    expect(validateRegistration({ ...valid, phoneNumber: 'bad' })).toHaveProperty('phoneNumber');
    render(<YandexRegistration />);
    await screen.findByText('test@yandex.ru');
    fireEvent.change(screen.getByLabelText(/Имя пользователя/), { target: { value: 'ivan' } });
    expect(screen.getByText(/Слишком короткое имя/)).toBeInTheDocument();
    fireEvent.blur(screen.getByLabelText('Роль'));
    expect(screen.getByText('Выберите роль.')).toBeInTheDocument();
});
