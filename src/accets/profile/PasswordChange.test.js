import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';
import PasswordChange from './PasswordChange';

jest.mock('../../utils/csrf-utils', () => ({ getCsrfConfigForFetch: () => ({ 'X-CSRF-TOKEN': 'test' }) }));
beforeEach(() => { global.fetch = jest.fn().mockResolvedValue({ ok: true }); });
function open() { render(<PasswordChange username="anna" />); fireEvent.click(screen.getByRole('button', { name: 'Сменить пароль' })); }
function fill() {
  fireEvent.change(screen.getByLabelText('Текущий пароль'), { target: { value: 'old-test-123' } });
  fireEvent.change(screen.getByLabelText('Новый пароль'), { target: { value: 'new-test-456' } });
  fireEvent.change(screen.getByLabelText('Повторите новый пароль'), { target: { value: 'new-test-456' } });
}
test('validates confirmation and focuses the first missing field', () => {
  open();
  fireEvent.click(screen.getByRole('button', { name: 'Изменить пароль' }));
  expect(screen.getByText('Введите текущий пароль')).toBeInTheDocument();
  expect(screen.getByLabelText('Текущий пароль')).toHaveFocus();
  expect(fetch).not.toHaveBeenCalled();
});
test('sends passwords in form body, not URL, and clears fields after success', async () => {
  open(); fill();
  fireEvent.click(screen.getByRole('button', { name: 'Изменить пароль' }));
  expect(await screen.findByRole('status')).toHaveTextContent('Пароль изменён');
  const [url, request] = fetch.mock.calls[0];
  expect(url).toMatch(/\/api\/v1\/account\/changePassword$/);
  expect(new URL(url).search).toBe('');
  expect(request.headers['Content-Type']).toMatch(/application\/x-www-form-urlencoded/);
  expect(request.body.get('oldPassword')).toBe('old-test-123');
  expect(request.body.get('newPassword')).toBe('new-test-456');
  expect(request.credentials).toBe('include');
  fireEvent.click(screen.getByRole('button', { name: 'Сменить пароль' }));
  expect(screen.getByLabelText('Текущий пароль')).toHaveValue('');
  expect(screen.getByLabelText('Новый пароль')).toHaveValue('');
});
test('keeps the modal open on server failure and supports correcting current password', async () => {
  fetch.mockResolvedValueOnce({ ok: false, status: 400 });
  open(); fill();
  fireEvent.click(screen.getByRole('button', { name: 'Изменить пароль' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Проверьте текущий пароль');
  expect(screen.getByRole('dialog')).toBeInTheDocument();
  expect(screen.getByLabelText('Новый пароль')).toHaveValue('new-test-456');
});

test.each([
  { ok: true, redirected: true },
  { ok: true, headers: new Headers({ 'Content-Type': 'text/html; charset=UTF-8' }) },
])('does not announce success when the session redirects to a login page: %j', async response => {
  fetch.mockResolvedValueOnce(response);
  open(); fill();
  fireEvent.click(screen.getByRole('button', { name: 'Изменить пароль' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Сессия истекла');
  expect(screen.getByRole('dialog')).toBeInTheDocument();
  expect(screen.queryByText('Пароль изменён')).not.toBeInTheDocument();
});

test('accepts a successful empty backend response without requiring JSON', async () => {
  fetch.mockResolvedValueOnce({ ok: true, status: 204, headers: new Headers() });
  open(); fill();
  fireEvent.click(screen.getByRole('button', { name: 'Изменить пароль' }));
  expect(await screen.findByRole('status')).toHaveTextContent('Пароль изменён');
});
test('does not send duplicate requests and clears secrets on cancel', async () => {
  let resolve;
  fetch.mockImplementation(() => new Promise(done => { resolve = done; }));
  open(); fill();
  fireEvent.click(screen.getByRole('button', { name: 'Изменить пароль' }));
  fireEvent.click(screen.getByRole('button', { name: 'Сохраняем…' }));
  expect(fetch).toHaveBeenCalledTimes(1);
  resolve({ ok: false, status: 400 });
  await waitFor(() => expect(screen.getByRole('button', { name: 'Отмена' })).toBeEnabled());
  fireEvent.click(screen.getByRole('button', { name: 'Отмена' }));
  fireEvent.click(screen.getByRole('button', { name: 'Сменить пароль' }));
  expect(screen.getByLabelText('Текущий пароль')).toHaveValue('');
});
