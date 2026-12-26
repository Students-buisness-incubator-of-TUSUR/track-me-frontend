import { render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import App from './App';

let mockUser;
jest.mock('axios', () => ({ create: jest.fn(), get: jest.fn(), post: jest.fn() }));
jest.mock('react-redux', () => ({
  ...jest.requireActual('react-redux'),
  useSelector: selector => selector({ user: { user: mockUser } }),
}));
jest.mock('./accets/ProtectedRoute/ProtectedRoute', () => function Guard({ requiredRole, children }) {
  return !requiredRole || mockUser.roles.some(role => role.replace(/^ROLE_/, '') === requiredRole) ? children : <div>Access denied</div>;
});
jest.mock('./accets/FeedbackWidget/FeedbackWidget', () => () => null);
jest.mock('./accets/admin-streams/AdminStreamsPage', () => ({
  __esModule: true,
  default: ({ role }) => <div>New streams {role}</div>,
  AdminStreamPage: ({ role }) => <div>Stream details {role}</div>,
}));
jest.mock('./accets/stream-page/stream-page', () => () => <div>Legacy streams</div>);
jest.mock('./accets/list-trackers/TrackerDirectoryPage', () => ({ role, category = 'trackers', currentUsername }) => <div>Directory {role} {category} {currentUsername}</div>);
jest.mock('./accets/organizations/ConnectedOrganizations', () => function Organizations() {
  const { useParams } = require('react-router-dom');
  return <div>{useParams().organizationId ? 'Organization details UI' : 'Organizations UI'}</div>;
});
jest.mock('./accets/list-trackers/RegistrationRequestsPage', () => () => <div>Registration requests UI</div>);
jest.mock('./accets/app-shell/StatusPage', () => ({
  __esModule: true,
  default: ({ kind }) => <div>Status {kind}</div>,
  RouteErrorBoundary: ({ children }) => children,
}));
jest.mock('./accets/organizations/OrganizationWorkspaceProvider', () => {
  const React = require('react');
  const WorkspaceContext = require('./accets/organizations/OrganizationWorkspaceContext').default;
  return function WorkspaceProvider({ children }) {
    return <WorkspaceContext.Provider value={{ organization: { id: 'one', name: 'ТУСУР' }, organizations: [] }}>{children}</WorkspaceContext.Provider>;
  };
});
jest.mock('./accets/stream-page-create/create-stream-page', () => () => <div>Create stream form</div>);

function mount(path, role) {
  mockUser = { username: 'owner', roles: [role] };
  window.history.replaceState({}, '', path);
  render(<App />);
}

test.each(['SUPER_ADMIN', 'ROLE_SUPER_ADMIN'])('routes %s to the new stream dashboard', role => {
  mount('/streams', role);
  expect(screen.getByText('New streams SUPER_ADMIN')).toBeInTheDocument();
  expect(screen.queryByText('Legacy streams')).not.toBeInTheDocument();
});

test('allows a superadministrator to open a shared stream without requiring an ADMIN alias', () => {
  mount('/streams/stream-1', 'SUPER_ADMIN');
  expect(screen.getByText('Stream details SUPER_ADMIN')).toBeInTheDocument();
});

test('keeps administrator management restricted while passing the current identity to its UI', () => {
  mount('/list-admins', 'SUPER_ADMIN');
  expect(screen.getByText('Directory SUPER_ADMIN administrators owner')).toBeInTheDocument();
});

test('does not expose administrator management to an ordinary administrator', () => {
  mount('/list-admins', 'ADMIN');
  expect(screen.getByText('Status forbidden')).toBeInTheDocument();
});

test('protects the requests route and exposes the organization interface only to Overlord', () => {
  mount('/registration-requests', 'ADMIN');
  expect(screen.getByText('Access denied')).toBeInTheDocument();
});

test('routes Overlord to its organization interface', () => {
  mount('/organizations', 'OVERLORD');
  expect(screen.getByText('Organizations UI')).toBeInTheDocument();
});

test('protects organization details from an ordinary administrator', () => {
  mount('/organizations/one', 'ADMIN');
  expect(screen.getByText('Access denied')).toBeInTheDocument();
});

test('allows Overlord to open organization details', () => {
  mount('/organizations/one', 'OVERLORD');
  expect(screen.getByText('Organization details UI')).toBeInTheDocument();
});

test('allows Overlord to create a stream inside the selected organization workspace', () => {
  mount('/organizations/one/workspace/create-stream', 'OVERLORD');
  expect(screen.getByText('Create stream form')).toBeInTheDocument();
});

test('does not allow Overlord to create a stream outside an organization workspace', () => {
  mount('/create-stream', 'OVERLORD');
  expect(screen.getByText('Status forbidden')).toBeInTheDocument();
});
