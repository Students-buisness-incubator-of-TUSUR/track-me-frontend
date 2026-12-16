import { render, screen, waitFor } from '@testing-library/react';
import { useDispatch, useSelector } from 'react-redux';
import { Navigate } from 'react-router-dom';
import ProtectedRoute from './ProtectedRoute';
import LoginService from '../../services/login-service';
import { setUser } from '../../store/userSlice';

// Import jest-dom for toBeInTheDocument
import '@testing-library/jest-dom';
import OrganizationWorkspaceContext from '../organizations/OrganizationWorkspaceContext';
jest.mock('../../services/session-api', () => ({
  readSessionStatus: jest.fn(async () => ({ serverTime: Date.now(), lastActivityAt: Date.now() })),
  reportUserActivity: jest.fn(async () => ({})),
}));

// Mock dependencies
jest.mock('react-redux', () => ({
  useDispatch: jest.fn(),
  useSelector: jest.fn(),
}));
jest.mock('react-router-dom', () => ({
  Navigate: jest.fn(() => null), // Mock Navigate as a component returning null
}));
jest.mock('../../services/login-service', () => {
  return jest.fn(() => ({
    getUserInfo: jest.fn(),
  }));
});
jest.mock('../../store/userSlice', () => ({
  setUser: jest.fn(),
  clearUser: jest.fn(),
}));

describe('ProtectedRoute', () => {
  let mockDispatch;
  let mockGetUserInfo;

  beforeEach(() => {
    // Clear mocks before each test
    jest.clearAllMocks();
    mockDispatch = jest.fn();
    useDispatch.mockReturnValue(mockDispatch);
    // Set up mockGetUserInfo
    mockGetUserInfo = jest.fn();
    LoginService.mockImplementation(() => ({
      getUserInfo: mockGetUserInfo,
    }));
    useSelector.mockImplementation((selector) =>
      selector({ user: { user: null } })
    );
  });

  test('renders loading state while checking auth', () => {
    mockGetUserInfo.mockReturnValue(new Promise(() => {}));
    render(<ProtectedRoute>Content</ProtectedRoute>);
    expect(screen.getByText('Loading...')).toBeInTheDocument();
  });

  test.each(['TRACKER', 'ADMIN', 'SUPER_ADMIN'])('blocks %s data pages when the fresh account has no organization', async role => {
    const user = { id: 1, roles: [role] };
    useSelector.mockImplementation(selector => selector({ user: { user } }));
    mockGetUserInfo.mockResolvedValue(user);
    render(<ProtectedRoute>Protected data</ProtectedRoute>);
    expect(await screen.findByRole('heading', { name: 'Организация не указана' })).toBeInTheDocument();
    expect(screen.queryByText('Protected data')).not.toBeInTheDocument();
  });

  test('allows OVERLORD without an organization claim', async () => {
    const user = { id: 1, roles: ['OVERLORD'] };
    useSelector.mockImplementation(selector => selector({ user: { user } }));
    mockGetUserInfo.mockResolvedValue(user);
    render(<ProtectedRoute>Organizations</ProtectedRoute>);
    expect(await screen.findByText('Organizations')).toBeInTheDocument();
  });

  test('OVERLORD can use superadmin screens in a verified workspace', async () => {
    const user = { id: 1, roles: ['OVERLORD'] };
    useSelector.mockImplementation(selector => selector({ user: { user } }));
    mockGetUserInfo.mockResolvedValue(user);
    render(<OrganizationWorkspaceContext.Provider value={{ organization: { id: 'one' } }}>
      <ProtectedRoute requiredRole="SUPER_ADMIN">Organization requests</ProtectedRoute>
    </OrganizationWorkspaceContext.Provider>);
    expect(await screen.findByText('Organization requests')).toBeInTheDocument();
  });

  test('OVERLORD cannot use unscoped superadmin screens', async () => {
    const user = { id: 1, roles: ['OVERLORD'] };
    useSelector.mockImplementation(selector => selector({ user: { user } }));
    mockGetUserInfo.mockResolvedValue(user);
    render(<ProtectedRoute requiredRole="SUPER_ADMIN">Organization requests</ProtectedRoute>);
    await waitFor(() => expect(Navigate).toHaveBeenCalled());
    expect(screen.queryByText('Organization requests')).not.toBeInTheDocument();
  });

  test('never renders cached protected data after a failed account check', async () => {
    const user = { id: 1, roles: ['ADMIN'], organizationId: 'org-1' };
    useSelector.mockImplementation(selector => selector({ user: { user } }));
    mockGetUserInfo.mockRejectedValue({ response: { status: 403 } });
    render(<ProtectedRoute>Protected data</ProtectedRoute>);
    expect(await screen.findByRole('alert')).toHaveTextContent('организация заблокирована');
    expect(screen.queryByText('Protected data')).not.toBeInTheDocument();
  });

  test('renders children when user is authenticated', async () => {
    // Mock authenticated user
    useSelector.mockImplementation((selector) =>
      selector({ user: { user: { id: 1, name: 'Test User' } } })
    );
    // Mock successful getUserInfo
    mockGetUserInfo.mockResolvedValue({ id: 1, name: 'Test User', organizationId: 'org-1' });

    render(<ProtectedRoute>Content</ProtectedRoute>);

    // Wait for auth check to complete
    await waitFor(() => {
      expect(screen.getByText('Content')).toBeInTheDocument();
    });
    expect(Navigate).not.toHaveBeenCalled();
  });

  

  test('allows only the required role', async () => {
    const tracker = { id: 1, roles: ['TRACKER'], organizationId: 'org-1' };
    useSelector.mockImplementation((selector) => selector({ user: { user: tracker } }));
    mockGetUserInfo.mockResolvedValue(tracker);

    render(<ProtectedRoute requiredRole="TRACKER">Tracker report</ProtectedRoute>);

    await waitFor(() => {
      expect(screen.getByText('Tracker report')).toBeInTheDocument();
    });
  });

  test('redirects a user without the required role', async () => {
    const admin = { id: 1, roles: ['ADMIN'], organizationId: 'org-1' };
    useSelector.mockImplementation((selector) => selector({ user: { user: admin } }));
    mockGetUserInfo.mockResolvedValue(admin);

    render(<ProtectedRoute requiredRole="TRACKER">Tracker report</ProtectedRoute>);

    await waitFor(() => {
      expect(Navigate).toHaveBeenCalledWith(
        expect.objectContaining({ to: '/no-access', replace: true }),
        undefined
      );
    });
  });

  test('dispatches setUser on successful auth check', async () => {
    const userInfo = { id: 1, name: 'Test User' };
    mockGetUserInfo.mockResolvedValue(userInfo);

    render(<ProtectedRoute>Content</ProtectedRoute>);

    // Wait for auth check to complete
    await waitFor(() => {
      expect(mockDispatch).toHaveBeenCalledWith(setUser(userInfo));
    });
    expect(mockGetUserInfo).toHaveBeenCalledTimes(1);
  });

  

  

  test('calls checkAuth only once on mount', async () => {
    mockGetUserInfo.mockResolvedValue({ id: 1, name: 'Test User' });

    render(<ProtectedRoute>Content</ProtectedRoute>);

    // Wait for auth check to complete
    await waitFor(() => {
      expect(mockGetUserInfo).toHaveBeenCalledTimes(1);
    });
  });

  test('handles dependencies correctly in useEffect', async () => {
    const userInfo = { id: 1, name: 'Test User' };
    mockGetUserInfo.mockResolvedValue(userInfo);

    const { rerender } = render(<ProtectedRoute>Content</ProtectedRoute>);

    await waitFor(() => {
      expect(mockGetUserInfo).toHaveBeenCalledTimes(1);
    });

    // Rerender with same dependencies
    rerender(<ProtectedRoute>Content</ProtectedRoute>);

    await waitFor(() => {
      expect(mockGetUserInfo).toHaveBeenCalledTimes(1); // Should not call again
    });
  });
});
