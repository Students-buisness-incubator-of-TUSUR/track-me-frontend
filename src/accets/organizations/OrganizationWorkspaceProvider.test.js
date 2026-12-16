import { act } from 'react';
import { render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import { MemoryRouter } from 'react-router-dom';
import OrganizationWorkspaceProvider from './OrganizationWorkspaceProvider';
import OrganizationWorkspaceContext, { useWorkspaceRole, workspaceLocation, workspacePath } from './OrganizationWorkspaceContext';
import { useContext } from 'react';
import * as api from '../../services/organizations';

jest.mock('../../services/organizations');
jest.mock('react-redux', () => ({ useSelector: selector => selector({ user: { user: { username: 'owner', roles: ['OVERLORD'] } } }) }));

const first = { id: 'one', name: 'Первая организация' };
const second = { id: 'two', name: 'Вторая организация' };
function Content() {
  const { organization } = useContext(OrganizationWorkspaceContext);
  const role = useWorkspaceRole('OVERLORD');
  return <p>{organization.name} · {role}</p>;
}
const page = id => <MemoryRouter><OrganizationWorkspaceProvider organizationId={id}><Content /></OrganizationWorkspaceProvider></MemoryRouter>;

beforeEach(() => {
  jest.clearAllMocks();
  sessionStorage.clear();
  localStorage.clear();
  api.listOrganizations.mockResolvedValue([first, second]);
  api.getOrganization.mockImplementation(async id => id === 'one' ? first : second);
});

test('opening a workspace checks the organization, scopes restoration, and selects superadmin UI only', async () => {
  localStorage.setItem('streamId', 'foreign-stream');
  sessionStorage.setItem('trackerPageState', '{"page":2}');
  render(page('one'));
  expect(await screen.findByText('Первая организация · SUPER_ADMIN')).toBeInTheDocument();
  expect(localStorage.getItem('streamId')).toBe('foreign-stream');
  expect(sessionStorage.getItem('trackerPageState')).toBeNull();
  expect(api.getOrganization).toHaveBeenCalledWith('one', expect.any(AbortSignal));
});

test('a late response for the previous organization never restores its workspace', async () => {
  let finish;
  api.getOrganization.mockImplementation(id => id === 'one' ? new Promise(resolve => { finish = resolve; }) : Promise.resolve(second));
  const { rerender } = render(page('one'));
  rerender(page('two'));
  expect(await screen.findByText('Вторая организация · SUPER_ADMIN')).toBeInTheDocument();
  await act(async () => finish(first));
  expect(screen.getByText('Вторая организация · SUPER_ADMIN')).toBeInTheDocument();
  expect(sessionStorage.getItem('trackme.workspaceScope')).toBe(JSON.stringify(['owner', 'two']));
  expect(screen.queryByText('Первая организация · SUPER_ADMIN')).not.toBeInTheDocument();
});

test('failed or mismatched organization checks do not render protected data', async () => {
  api.getOrganization.mockResolvedValue(first);
  render(page('two'));
  expect(await screen.findByRole('alert')).toHaveTextContent('Не удалось подтвердить организацию');
  expect(screen.queryByText(/ · SUPER_ADMIN/)).not.toBeInTheDocument();
});

test('workspace address persists selection and keeps ordinary routes outside the workspace', () => {
  expect(workspacePath('one')).toBe('/organizations/one/workspace/streams');
  expect(workspaceLocation('/organizations/one/workspace/teamcard/t1/edit')).toEqual({ organizationId: 'one', basename: '/organizations/one/workspace' });
  expect(workspaceLocation('/organizations/one')).toBeNull();
  expect(workspaceLocation('/organizations/%E0%A4%A/workspace/streams')).toBeNull();
  expect(workspaceLocation('/organizations/one%2Ftwo/workspace/streams')).toBeNull();
});
