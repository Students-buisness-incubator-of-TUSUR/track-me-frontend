import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import '@testing-library/jest-dom';
import OrganizationDetailsPage from './OrganizationDetailsPage';
jest.mock('../app-shell/AppShell', () => ({ children }) => <main>{children}</main>);
const organization = { id: 'o1', name: 'Университет', active: true, registrationEnd: '2099-12-31', email: 'org@example.org' };
const mount = props => render(<MemoryRouter><OrganizationDetailsPage {...props} /></MemoryRouter>);

test('shows applicant roles in the organization requests tab', () => {
  mount({ organization, requests: [
    { id: 'r1', fullName: 'Анна', requestedRole: 'TRACKER' },
    { id: 'r2', fullName: 'Иван', requestedRole: 'ADMIN' },
  ] });
  expect(screen.getByText('Роль: Трекер')).toBeInTheDocument();
  expect(screen.getByText('Роль: Администратор')).toBeInTheDocument();
});

test('does not fetch unscoped data or pretend an unknown organization exists', () => {
  mount({});
  expect(screen.getByRole('heading', { name: 'Организация пока недоступна' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Открыть организацию' })).not.toBeInTheDocument();
});

test('switches scoped tabs and exposes contacts and a shared editor', () => {
  mount({ organization, requests: [], administrators: [{ id: 'u1', fullName: 'Мария', roles: ['SUPER_ADMIN'] }], trackers: [] });
  expect(screen.getByRole('button', { name: 'Открыть организацию' })).toBeDisabled();
  fireEvent.click(screen.getByRole('button', { name: 'Администраторы · 1' }));
  expect(screen.getByText('Мария')).toBeInTheDocument();
  expect(screen.queryByText(/^Роль:/)).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Связаться' }));
  expect(screen.getByRole('link', { name: 'org@example.org' })).toHaveAttribute('href', 'mailto:org@example.org');
  fireEvent.click(screen.getByRole('button', { name: 'Закрыть' }));
  fireEvent.click(screen.getByRole('button', { name: 'Изменить' }));
  expect(screen.getByLabelText('Название организации *')).toHaveValue('Университет');
  expect(screen.getByRole('button', { name: 'Сохранить' })).toBeDisabled();
  fireEvent.click(screen.getByRole('button', { name: 'Отмена' }));
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

test('role promotion needs explicit confirmation and keeps callback failure visible', async () => {
  const onAssignRole = jest.fn().mockRejectedValue(new Error('Нет прав'));
  mount({ organization, requests: [], administrators: [{ id: 'u1', fullName: 'Мария', username: 'maria', roles: ['ADMIN'] }], onAssignRole });
  fireEvent.click(screen.getByRole('button', { name: 'Администраторы · 1' }));
  fireEvent.click(screen.getByText('Действия'));
  fireEvent.click(screen.getByRole('button', { name: 'Сделать суперадминистратором' }));
  expect(onAssignRole).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Назначить' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Нет прав');
  expect(onAssignRole).toHaveBeenCalledWith('o1', expect.objectContaining({ id: 'u1' }), 'SUPER_ADMIN');
  expect(screen.getByRole('dialog')).toBeInTheDocument();
});
