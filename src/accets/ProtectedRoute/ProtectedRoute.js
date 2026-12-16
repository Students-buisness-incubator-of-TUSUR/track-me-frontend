import { Navigate } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import { useEffect, useState, useMemo, useCallback } from 'react';
import { setUser, clearUser } from '../../store/userSlice';
import LoginService from '../../services/login-service';
import { startActivitySession } from '../../services/activity-session';
import { readSessionStatus, reportUserActivity } from '../../services/session-api';
import { getPrimaryRole } from '../../utils/user-role';
import { useWorkspaceRole, workspaceLocation } from '../organizations/OrganizationWorkspaceContext';

function GlobalRedirect({ to }) {
    useEffect(() => { window.location.replace(to); }, [to]);
    return <a href={to}>Перейти ко входу</a>;
}

const ProtectedRoute = ({ children, requiredRole }) => {
    const user = useSelector(state => state.user.user);
    const dispatch = useDispatch();
    const { getUserInfo } = useMemo(() => LoginService(), []);

    const [isCheckingAuth, setIsCheckingAuth] = useState(true);
    const [verifiedUser, setVerifiedUser] = useState(null);
    const [authError, setAuthError] = useState('');
    const workspaceRole = useWorkspaceRole(getPrimaryRole(verifiedUser?.roles));

    const checkAuth = useCallback(async () => {
        setIsCheckingAuth(true);
        setAuthError('');
        try {
            const userInfo = await getUserInfo();
            setVerifiedUser(userInfo || null);
            if (userInfo) {
                dispatch(setUser(userInfo));
            } else {
                dispatch(clearUser());
            }
        } catch (error) {
            setVerifiedUser(null);
            console.error("Auth check failed:", error);
            if (error.response?.status === 401) dispatch(clearUser());
            else setAuthError(error.response?.status === 403 ? 'Нет доступа. Возможно, организация заблокирована или срок её действия закончился. Обратитесь к администратору.' : 'Не удалось проверить доступ. Попробуйте ещё раз.');
        } finally {
            setIsCheckingAuth(false);
        }
    }, [getUserInfo, dispatch]);

    useEffect(() => {
        checkAuth();

        return startActivitySession({
            readStatus: readSessionStatus,
            heartbeat: reportUserActivity,
            onExpired: () => dispatch(clearUser()),
        });
    }, [checkAuth, dispatch]);

    if (isCheckingAuth) {
        return <div>Loading...</div>;
    }

    if (authError) return <section role="alert"><h1>Не удалось открыть раздел</h1><p>{authError}</p><button onClick={checkAuth}>Повторить</button></section>;

    if (!user) {
        if (workspaceLocation(window.location.pathname)) return <GlobalRedirect to="/?sessionExpired=true" />;
        return <Navigate to="/?sessionExpired=true" replace />;
    }

    if (verifiedUser && getPrimaryRole(verifiedUser.roles) !== 'OVERLORD' && !verifiedUser.organizationId) {
        return <section role="alert"><h1>Организация не указана</h1><p>Обратитесь к администратору, чтобы привязать аккаунт к организации.</p></section>;
    }

    if (requiredRole) {
        const userRoles = verifiedUser?.roles || user.roles || [];
        const hasRequiredRole = userRoles.includes(requiredRole) || userRoles.includes(`ROLE_${requiredRole}`) ||
            (requiredRole === 'SUPER_ADMIN' && workspaceRole === 'SUPER_ADMIN');

        if (!hasRequiredRole) {
            if (workspaceLocation(window.location.pathname)) return <GlobalRedirect to="/no-access" />;
            return <Navigate to="/no-access" replace />;
        }
    }

    return children;
};

export default ProtectedRoute;
