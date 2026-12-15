import { render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import { MemoryRouter } from 'react-router-dom';
import AppShell from './AppShell';
import OrganizationIdentityContext from '../organizations/OrganizationIdentityContext';
import { RegistrationRequestsContext } from '../list-trackers/RegistrationRequestsContext';
import OrganizationWorkspaceContext from '../organizations/OrganizationWorkspaceContext';

test('shows the tracker journey and does not pretend organizations are available', () => {
  render(<MemoryRouter initialEntries={['/my-meetings']}><AppShell role="TRACKER" reportCount={2}>Контент</AppShell></MemoryRouter>);

  expect(screen.getByRole('navigation', { name: 'Основные разделы' })).toHaveTextContent('Мои встречи');
  expect(screen.getByRole('navigation', { name: 'Основные разделы' })).toHaveTextContent('Мои команды');
  expect(screen.getByRole('link', { name: 'Мои встречи 2' })).toHaveAttribute('aria-current', 'page');
  expect(screen.getByRole('button', { name: 'Организация появится позже' })).toBeDisabled();
});

test('keeps users active on administrator list and displays only a supplied request count', () => {
  const { rerender } = render(<MemoryRouter initialEntries={['/list-admins']}><AppShell role="SUPER_ADMIN" requestCount={3} /></MemoryRouter>);
  expect(screen.getByRole('link', { name: 'Пользователи 3' })).toHaveAttribute('aria-current', 'page');
  rerender(<MemoryRouter initialEntries={['/list-admins']}><AppShell role="SUPER_ADMIN" /></MemoryRouter>);
  expect(screen.getByRole('link', { name: 'Пользователи' })).toHaveAttribute('aria-current', 'page');
});

test.each(['TRACKER', 'ADMIN', 'SUPER_ADMIN'])('shows %s organization from the current verified account', role => {
  render(<MemoryRouter><OrganizationIdentityContext.Provider value={{ organizationId: 'org-1', organizationName: 'Университет' }}><AppShell role={role} /></OrganizationIdentityContext.Provider></MemoryRouter>);
  expect(screen.getByText('Университет')).toBeInTheDocument();
  expect(screen.queryByText('Организация появится позже')).not.toBeInTheDocument();
});

test('shows the shared pending-account count outside the requests page', () => {
  render(<MemoryRouter initialEntries={['/streams']}><RegistrationRequestsContext.Provider value={{ requests: [{ id: 'one' }, { id: 'two' }] }}><AppShell role="SUPER_ADMIN" /></RegistrationRequestsContext.Provider></MemoryRouter>);
  expect(screen.getByRole('link', { name: 'Пользователи 2' })).toBeInTheDocument();
});

test('OVERLORD workspace has scoped superadmin navigation, organization menu, and a global exit', () => {
  const workspace = { organization: { id: 'one', name: 'Первая организация' }, organizations: [{ id: 'one', name: 'Первая организация' }, { id: 'two', name: 'Вторая организация' }] };
  render(<MemoryRouter basename="/organizations/one/workspace" initialEntries={['/organizations/one/workspace/streams']}>
    <OrganizationWorkspaceContext.Provider value={workspace}><AppShell role="OVERLORD" /></OrganizationWorkspaceContext.Provider>
  </MemoryRouter>);
  expect(screen.getByRole('link', { name: 'Потоки' })).toHaveAttribute('href', '/organizations/one/workspace/streams');
  expect(screen.getByRole('link', { name: 'Пользователи' })).toHaveAttribute('href', '/organizations/one/workspace/registration-requests');
  expect(screen.getByRole('combobox', { name: 'Организация' })).toHaveValue('one');
  expect(screen.getByRole('option', { name: 'Вторая организация' })).toHaveValue('two');
  expect(screen.getByRole('link', { name: 'Все организации' })).toHaveAttribute('href', '/organizations');
  expect(screen.getByText('Вы в организации')).toBeInTheDocument();
});
