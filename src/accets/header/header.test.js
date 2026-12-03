import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import '@testing-library/jest-dom';
import Header from './header';
import { logoutSession } from '../../services/logout-session';

jest.mock('../../services/logout-session', () => ({ logoutSession: jest.fn() }));

beforeEach(() => { jest.clearAllMocks(); });

function renderHeader(userRole = 'TRACKER') {
  return render(<MemoryRouter initialEntries={['/my-meetings']}><Header userRole={userRole} /></MemoryRouter>);
}

test.each([
  ['TRACKER', ['Мои встречи', 'Мои команды', 'Отчёт']],
  ['ADMIN', ['Потоки', 'Команды', 'Пользователи', 'Отчёты']],
  ['ROLE_SUPER_ADMIN', ['Потоки', 'Команды', 'Пользователи', 'Отчёты']],
  ['OVERLORD', ['Организации']],
])('provides the journey for %s', (role, labels) => {
  renderHeader(role);
  const nav = within(screen.getByRole('navigation', { name: 'Основные разделы' }));
  expect(nav.getAllByRole('link').map(link => link.textContent)).toEqual(labels);
});

test('does not show role-specific navigation for an unknown role', () => {
  renderHeader('');
  expect(within(screen.getByRole('navigation')).queryAllByRole('link')).toHaveLength(0);
});

test('closes the profile menu with Escape and restores focus', () => {
  renderHeader();
  const toggle = screen.getByRole('button', { name: 'Открыть меню профиля' });
  fireEvent.click(toggle);
  expect(screen.getByRole('button', { name: 'Выйти' })).toBeInTheDocument();
  fireEvent.keyDown(document, { key: 'Escape' });
  expect(toggle).toHaveAttribute('aria-expanded', 'false');
  expect(toggle).toHaveFocus();
});

test('closes mobile navigation after selecting a section', () => {
  renderHeader();
  fireEvent.click(screen.getByRole('button', { name: 'Открыть меню' }));
  const mobile = screen.getByRole('navigation', { name: 'Мобильное меню' });
  fireEvent.click(within(mobile).getByRole('link', { name: 'Мои команды' }));
  expect(screen.queryByRole('navigation', { name: 'Мобильное меню' })).not.toBeInTheDocument();
});

test('closes the profile menu on an outside pointer action', () => {
  renderHeader();
  fireEvent.click(screen.getByRole('button', { name: 'Открыть меню профиля' }));
  fireEvent.pointerDown(document.body);
  expect(screen.queryByRole('button', { name: 'Выйти' })).not.toBeInTheDocument();
});

test('dispatches feedback from the mobile menu', () => {
  const dispatch = jest.spyOn(window, 'dispatchEvent');
  renderHeader();
  fireEvent.click(screen.getByRole('button', { name: 'Открыть меню' }));
  fireEvent.click(screen.getByRole('button', { name: 'Обратная связь' }));
  expect(dispatch).toHaveBeenCalledWith(expect.objectContaining({ type: 'open-feedback' }));
  dispatch.mockRestore();
});

test('prevents duplicate logout requests and allows retry after failure', async () => {
  let reject;
  logoutSession.mockImplementationOnce(() => new Promise((resolve, fail) => { reject = fail; }));
  renderHeader();
  fireEvent.click(screen.getByRole('button', { name: 'Открыть меню профиля' }));
  fireEvent.click(screen.getByRole('button', { name: 'Выйти' }));
  expect(screen.getByRole('button', { name: 'Выходим…' })).toBeDisabled();
  reject(new Error('offline'));
  await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Не удалось выйти'));
  logoutSession.mockResolvedValueOnce();
  fireEvent.click(screen.getByRole('button', { name: 'Выйти' }));
  expect(logoutSession).toHaveBeenCalledTimes(2);
});


