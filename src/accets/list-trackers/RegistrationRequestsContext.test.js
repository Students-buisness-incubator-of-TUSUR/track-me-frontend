import { useContext } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import { MemoryRouter } from 'react-router-dom';
import { RegistrationRequestsContext, RegistrationRequestsProvider } from './RegistrationRequestsContext';
import ConnectedRegistrationRequests from './ConnectedRegistrationRequests';
import { loadRegistrationRequests, resolveRegistrationRequest } from '../../services/registration-requests';
jest.mock('../../services/registration-requests');
jest.mock('../app-shell/AppShell', () => ({ children }) => <main>{children}</main>);
const user = { username: 'owner', organizationId: 'org-1', roles: ['SUPER_ADMIN'] };
const request = { id: 'u1', username: 'anna', fullName: 'Анна', organizationId: 'org-1', requestedRole: 'TRACKER' };
function Count() {
  const context = useContext(RegistrationRequestsContext);
  return <p>Ожидают: {context.requests?.length ?? 'недоступно'}</p>;
}
function mount(identity = user) {
  return render(<MemoryRouter><RegistrationRequestsProvider user={identity}><Count /><ConnectedRegistrationRequests /></RegistrationRequestsProvider></MemoryRouter>);
}
beforeEach(() => {
  jest.clearAllMocks();
  loadRegistrationRequests.mockResolvedValue([request]);
  resolveRegistrationRequest.mockResolvedValue(undefined);
});

test('approval updates the shared count and managed list together', async () => {
  mount();
  expect(await screen.findByText('Ожидают: 1')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Подтвердить заявку: Анна' }));
  expect(await screen.findByText('Ожидают: 0')).toBeInTheDocument();
  expect(screen.queryByRole('heading', { name: 'Анна' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Отменить' })).not.toBeInTheDocument();
  expect(resolveRegistrationRequest).toHaveBeenCalledWith(request, 'approve');
});

test('rejection uses account blocking without offering an unsupported reason field', async () => {
  mount();
  fireEvent.click(await screen.findByRole('button', { name: 'Отклонить заявку: Анна' }));
  expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  expect(screen.getByText(/Аккаунт будет заблокирован/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Отклонить', exact: true }));
  expect(await screen.findByText('Ожидают: 0')).toBeInTheDocument();
  expect(resolveRegistrationRequest).toHaveBeenCalledWith(request, 'reject');
});

test('failed confirmation retains the request and its shared badge count', async () => {
  resolveRegistrationRequest.mockRejectedValue(new Error('Ошибка подтверждения'));
  mount();
  fireEvent.click(await screen.findByRole('button', { name: 'Подтвердить заявку: Анна' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Ошибка подтверждения');
  expect(screen.getByText('Ожидают: 1')).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Анна' })).toBeInTheDocument();
});

test.each(['TRACKER', 'ADMIN', 'OVERLORD'])('does not load the superadmin registry for %s', async role => {
  mount({ ...user, roles: [role] });
  expect(screen.getByText('Ожидают: недоступно')).toBeInTheDocument();
  expect(loadRegistrationRequests).not.toHaveBeenCalled();
});
