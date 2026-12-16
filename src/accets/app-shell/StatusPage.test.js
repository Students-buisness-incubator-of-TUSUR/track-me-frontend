import { fireEvent, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { useSelector } from 'react-redux';
import StatusPage, { PageErrorBoundary, RouteErrorBoundary } from './StatusPage';
import OrganizationWorkspaceContext from '../organizations/OrganizationWorkspaceContext';

jest.mock('react-redux', () => ({ useSelector: jest.fn() }));
jest.mock('./AppShell', () => function Shell({ children }) { return <main>{children}</main>; });
beforeEach(() => { jest.clearAllMocks(); useSelector.mockReturnValue({ roles: ['TRACKER'] }); });

test('404 returns an authenticated tracker to the real start page', () => {
  render(<MemoryRouter><StatusPage /></MemoryRouter>);
  expect(screen.getByRole('heading', { name: 'Страница не найдена' })).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'На главную' })).toHaveAttribute('href', '/my-meetings');
});

test('workspace 404 returns OVERLORD to its streams instead of nested organization management', () => {
  useSelector.mockReturnValue({ roles: ['OVERLORD'] });
  render(<MemoryRouter basename="/organizations/one/workspace" initialEntries={['/organizations/one/workspace/missing']}><OrganizationWorkspaceContext.Provider value={{ organization: { id: 'one' } }}><StatusPage /></OrganizationWorkspaceContext.Provider></MemoryRouter>);
  expect(screen.getByRole('link', { name: 'На главную' })).toHaveAttribute('href', '/organizations/one/workspace/streams');
});
test('anonymous error pages lead to SSO entry without private navigation', () => {
  useSelector.mockReturnValue(null);
  render(<MemoryRouter><StatusPage kind="forbidden" /></MemoryRouter>);
  expect(screen.getByRole('link', { name: 'Ко входу' })).toHaveAttribute('href', '/');
});
test('a render failure produces a recoverable error page', () => {
  const log = jest.spyOn(console, 'error').mockImplementation(() => {});
  let fail = true;
  function Page() { if (fail) throw new Error('test failure'); return <h1>Загружено</h1>; }
  render(<MemoryRouter><PageErrorBoundary><Page /></PageErrorBoundary></MemoryRouter>);
  expect(screen.getByRole('heading', { name: 'Не получилось загрузить страницу' })).toBeInTheDocument();
  fail = false;
  fireEvent.click(screen.getByRole('button', { name: 'Попробовать ещё раз' }));
  expect(screen.getByRole('heading', { name: 'Загружено' })).toBeInTheDocument();
  log.mockRestore();
});

test('leaving a failed route resets the error fallback', async () => {
  const log = jest.spyOn(console, 'error').mockImplementation(() => {});
  function Page() { const location = useLocation(); if (location.pathname === '/broken') throw new Error('broken'); return <h1>Главная страница</h1>; }
  render(<MemoryRouter initialEntries={['/broken']}><RouteErrorBoundary><Page /></RouteErrorBoundary></MemoryRouter>);
  fireEvent.click(screen.getByRole('link', { name: 'На главную' }));
  expect(await screen.findByRole('heading', { name: 'Главная страница' })).toBeInTheDocument();
  log.mockRestore();
});
