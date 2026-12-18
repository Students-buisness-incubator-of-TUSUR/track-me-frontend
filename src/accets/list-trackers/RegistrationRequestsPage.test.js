import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import '@testing-library/jest-dom';
import RegistrationRequestsPage from './RegistrationRequestsPage';

jest.mock('../app-shell/AppShell', () => ({ children }) => <main>{children}</main>);
const request = { id: 'r1', fullName: 'Анна', requestedRole: 'TRACKER', email: 'anna@example.org', submittedAt: '2026-11-16', registrationSource: 'EMAIL' };
const admin = { ...request, id: 'r2', fullName: 'Иван', requestedRole: 'ADMIN' };
function mount(props) { return render(<MemoryRouter><RegistrationRequestsPage {...props} /></MemoryRouter>); }

test.each([false, true])('shows an explicit role for each pending applicant (embedded=%s)', embedded => {
  mount({ requests: [request, admin], embedded });
  expect(screen.getByText('Роль: Трекер')).toBeInTheDocument();
  expect(screen.getByText('Роль: Администратор')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Администраторы · 1' }));
  expect(screen.queryByText('Роль: Трекер')).not.toBeInTheDocument();
  expect(screen.getByText('Роль: Администратор')).toBeInTheDocument();
});

test('unavailable data is not presented as an empty list', () => {
  mount({});
  expect(screen.getByText('Заявки сейчас недоступны')).toBeInTheDocument();
  expect(screen.queryByText('Заявок пока нет')).not.toBeInTheDocument();
});

test('filters explicit applications by role without treating disabled users as applications', () => {
  mount({ requests: [request, admin] });
  fireEvent.click(screen.getByRole('button', { name: 'Администраторы · 1' }));
  expect(screen.queryByRole('heading', { name: 'Анна' })).not.toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Иван' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Подтвердить заявку: Иван' })).toBeDisabled();
});

test('confirms once, then supports undo only through an explicit callback', async () => {
  let resolve;
  const onApprove = jest.fn(() => new Promise(done => { resolve = done; }));
  const onUndo = jest.fn().mockResolvedValue(undefined);
  mount({ requests: [request], onApprove, onUndo });
  const button = screen.getByRole('button', { name: 'Подтвердить заявку: Анна' });
  fireEvent.click(button);
  fireEvent.click(button);
  expect(onApprove).toHaveBeenCalledTimes(1);
  resolve();
  fireEvent.click(await screen.findByRole('button', { name: 'Отменить' }));
  expect(await screen.findByRole('heading', { name: 'Анна' })).toBeInTheDocument();
  expect(onUndo).toHaveBeenCalledWith(request);
});

test('failed rejection keeps its reason and request for retry', async () => {
  const onReject = jest.fn().mockRejectedValue(new Error('Ошибка сервера'));
  mount({ requests: [request], onReject });
  fireEvent.click(screen.getByRole('button', { name: 'Отклонить заявку: Анна' }));
  const dialog = within(screen.getByRole('dialog'));
  fireEvent.change(dialog.getByRole('textbox'), { target: { value: 'Нужны уточнения' } });
  fireEvent.click(dialog.getByRole('button', { name: 'Отклонить' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Ошибка сервера');
  expect(dialog.getByRole('textbox')).toHaveValue('Нужны уточнения');
  expect(onReject).toHaveBeenCalledWith(request, 'Нужны уточнения');
  expect(screen.getByRole('heading', { name: 'Анна' })).toBeInTheDocument();
});

test('false operation result never removes a request or announces success', async () => {
  mount({ requests: [request], onApprove: () => false });
  fireEvent.click(screen.getByRole('button', { name: 'Подтвердить заявку: Анна' }));
  expect(await screen.findByRole('alert')).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Анна' })).toBeInTheDocument();
  expect(screen.queryByText('Заявка подтверждена')).not.toBeInTheDocument();
});

test('malformed application cannot be approved', () => {
  mount({ requests: [{ ...request, requestedRole: 'SUPER_ADMIN' }], onApprove: jest.fn() });
  expect(screen.getByRole('button', { name: 'Подтвердить заявку: Анна' })).toBeDisabled();
});
