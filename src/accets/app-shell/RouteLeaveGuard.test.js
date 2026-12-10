import 'whatwg-fetch';
import { act, fireEvent, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import { createMemoryRouter, Link, RouterProvider } from 'react-router-dom';
import RouteLeaveGuard from './RouteLeaveGuard';

test('blocks browser Back and keeps the edit route after cancellation', async () => {
  const router = createMemoryRouter([
    { path: '/first', element: <h1>Начало</h1> },
    { path: '/edit', element: <><RouteLeaveGuard when /><h1>Редактирование</h1></> },
  ], { initialEntries: ['/first', '/edit'] });
  render(<RouterProvider router={router} />);
  await act(async () => { await router.navigate(-1); });
  expect(screen.getByRole('dialog', { name: 'Сохранить изменения?' })).toBeInTheDocument();
  expect(router.state.location.pathname).toBe('/edit');
  fireEvent.click(screen.getByRole('button', { name: 'Остаться на странице' }));
  expect(router.state.location.pathname).toBe('/edit');
  await act(async () => { await router.navigate(-1); });
  fireEvent.click(screen.getByRole('button', { name: 'Уйти без сохранения' }));
  expect(await screen.findByRole('heading', { name: 'Начало' })).toBeInTheDocument();
});

test('guards programmatic navigation and reads the current dirty flag at navigation time', async () => {
  let dirty = true;
  const router = createMemoryRouter([
    { path: '/first', element: <h1>Начало</h1> },
    { path: '/edit', element: <><RouteLeaveGuard when={() => dirty} /><Link to="/first">Уйти</Link></> },
  ], { initialEntries: ['/edit'] });
  render(<RouterProvider router={router} />);
  await act(async () => { await router.navigate('/first'); });
  expect(screen.getByRole('dialog')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Остаться на странице' }));
  dirty = false;
  fireEvent.click(screen.getByRole('link', { name: 'Уйти' }));
  expect(await screen.findByRole('heading', { name: 'Начало' })).toBeInTheDocument();
});
