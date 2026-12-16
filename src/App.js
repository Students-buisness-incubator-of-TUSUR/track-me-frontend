import YandexRegistration from './accets/yandex-registration/YandexRegistration';
import React from "react";
import './App.css';
import {createBrowserRouter, RouterProvider, Navigate, Route, Routes, useLocation, useNavigate, useParams, useSearchParams} from "react-router-dom";
import Stream from "./accets/stream-page/stream-page.js";
import AdminStreamsPage, { AdminStreamPage } from './accets/admin-streams/AdminStreamsPage';
import TrackerPage from "./accets/teamcard/TrackerPage.js";
import ProfilePage from "./accets/profile/ProfilePage.js";
import CreateStream from "./accets/stream-page-create/create-stream-page.js";
import TrackerList from "./accets/list-trackers/TrackerList.js";
import TrackerDirectoryPage from './accets/list-trackers/TrackerDirectoryPage';
import MeetingCard from "./accets/meeting-card/meeting-card.js";
import MeetingCard2 from "./accets/team-card-2/meeting-card-team.js";
import TeamCard from "./accets/komand/team-card.js";
import HomePage from "./accets/home/HomePage";
import AfterLogin from "./accets/after-login/AfterLogin";
import TeamCardCreate from "./accets/create-teamcard/team-card-create.js";
import MeetingCreate from "./accets/meeting-card/MeetingCreate.js";
import TrackerMeetingReportPage from "./accets/tracker-meeting-report-page/TrackerMeetingReportPage.js";
import TrackerMeetingsPage from "./accets/tracker-meetings/TrackerMeetingsPage.js";
import MyTeamsPage from "./accets/tracker-meetings/MyTeamsPage.js";
import AppShell from './accets/app-shell/AppShell';
import StatusPage, { RouteErrorBoundary } from './accets/app-shell/StatusPage';
import { useSelector } from 'react-redux';
import { getPrimaryRole } from './utils/user-role';
import { returnTarget } from './utils/team-navigation';
import ConnectedOrganizations from './accets/organizations/ConnectedOrganizations';
import OrganizationIdentityContext from './accets/organizations/OrganizationIdentityContext';
import OrganizationWorkspaceContext, { useWorkspaceRole, workspaceLocation } from './accets/organizations/OrganizationWorkspaceContext';
import OrganizationWorkspaceProvider from './accets/organizations/OrganizationWorkspaceProvider';
import ConnectedRegistrationRequests from './accets/list-trackers/ConnectedRegistrationRequests';
import { RegistrationRequestsProvider } from './accets/list-trackers/RegistrationRequestsContext';
import FeedbackWidget from "./accets/FeedbackWidget/FeedbackWidget.js";
import ProtectedRoute from "./accets/ProtectedRoute/ProtectedRoute.js"; // Импортируем компонент защиты
import ReportPage from "./accets/report-page/ReportPage.js";
import MeetingReportPage from "./accets/meeting-report-page/MeetingReportPage.js";

const AdminPage = () => <Navigate to="/after-login" replace />;
const SuperAdminPage = () => <Navigate to="/after-login" replace />;
const RoleFrontendPreview = process.env.NODE_ENV === 'development'
    ? React.lazy(() => import('./accets/organizations/RoleFrontendPreview')) : null;

function TeamsPage() {
    const user = useSelector(state => state.user.user);
    return useWorkspaceRole(getPrimaryRole(user?.roles)) === 'TRACKER' ? <MyTeamsPage /> : <TrackerPage />;
}

function StreamsPage() {
    const user = useSelector(state => state.user.user);
    const role = useWorkspaceRole(getPrimaryRole(user?.roles));
    if (role === 'OVERLORD') return <StatusPage kind="forbidden" />;
    return ['ADMIN', 'SUPER_ADMIN'].includes(role) ? <AdminStreamsPage role={role} /> : <Stream />;
}

function StreamDetailsPage() {
    const user = useSelector(state => state.user.user);
    const role = useWorkspaceRole(getPrimaryRole(user?.roles));
    return ['ADMIN', 'SUPER_ADMIN'].includes(role) ? <AdminStreamPage role={role} /> : <StatusPage kind="forbidden" />;
}

function TrackersPage() {
    const user = useSelector(state => state.user.user);
    const role = useWorkspaceRole(getPrimaryRole(user?.roles));
    if (role === 'OVERLORD') return <StatusPage kind="forbidden" />;
    return ['ADMIN', 'SUPER_ADMIN'].includes(role) ? <TrackerDirectoryPage role={role} currentUsername={user?.username} /> : <TrackerList />;
}

function AdministratorsPage() {
    const user = useSelector(state => state.user.user);
    const role = useWorkspaceRole(getPrimaryRole(user?.roles));
    return role === 'SUPER_ADMIN' ? <TrackerDirectoryPage role={role} category="administrators" currentUsername={user?.username} /> : <StatusPage kind="forbidden" />;
}

function StreamFormPage() {
    const user = useSelector(state => state.user.user);
    const workspace = React.useContext(OrganizationWorkspaceContext);
    const { id } = useParams();
    const role = useWorkspaceRole(getPrimaryRole(user?.roles));
    if (role === 'OVERLORD' || (workspace && !id)) return <StatusPage kind="forbidden" />;
    return <AppShell role={role}><CreateStream openStreamDetails={['ADMIN', 'SUPER_ADMIN'].includes(role)} /></AppShell>;
}

function TeamCreatePage() {
    const [params] = useSearchParams();
    return <TeamCardCreate initialStreamId={params.get('streamId')} />;
}

function MeetingCreatePage() {
    const { teamId } = useParams();
    const navigate = useNavigate();
    const location = useLocation();
    const user = useSelector(state => state.user.user);
    const role = useWorkspaceRole(getPrimaryRole(user?.roles));
    return <AppShell role={role}>
        <h1>Планирование встречи</h1>
        <MeetingCreate teamId={teamId} userRole={role} showSuccess onClose={() => navigate(
            returnTarget(location.state, returnTarget({ from: location.state?.meetingFrom }, `/teamcard/${teamId}`)),
            { state: location.state?.from || location.state?.returnTo ? location.state.returnState : location.state?.meetingReturnState || location.state?.teamReturnContext }
        )} />
    </AppShell>;
}

function ApplicationRoutes() {
    const identity = useSelector(state => state.user.user);
    const workspace = React.useContext(OrganizationWorkspaceContext);
    const scopedIdentity = React.useMemo(() => workspace
        ? { ...identity, organizationId: workspace.organization.id, organizationName: workspace.organization.name, roles: ['SUPER_ADMIN'] }
        : identity, [identity, workspace]);
    const { pathname } = useLocation();
    // OVERLORD has global backend access, not an implicit selected-organization workspace.
    const unsupportedWorkspace = !workspace && getPrimaryRole(identity?.roles) === 'OVERLORD' &&
        !['/', '/after-login', '/no-access'].includes(pathname) &&
        !/^\/(organizations|profile|ui-preview)(\/|$)/.test(pathname);
    return (
            <OrganizationIdentityContext.Provider value={scopedIdentity}><RegistrationRequestsProvider user={scopedIdentity}><div>
                <RouteErrorBoundary>{unsupportedWorkspace ? <StatusPage kind="forbidden" /> : <Routes>
                    {process.env.NODE_ENV === 'development' && <Route path="/ui-preview/roles" element={<React.Suspense fallback={<p>Загрузка предпросмотра…</p>}><RoleFrontendPreview /></React.Suspense>} />}
                    <Route path="/yandex-registration" element={<YandexRegistration />} />
                    <Route path="/social-registration" element={<YandexRegistration />} />
                    {/* Публичные маршруты (не требуют авторизации) */}
                    <Route path="/" element={workspace ? <Navigate to="/streams" replace /> : <HomePage />} />
                    <Route path="/after-login" element={workspace ? <Navigate to="/streams" replace /> : <AfterLogin />} />
                    
                    {/* Защищённые маршруты (требуют авторизации) */}
                    <Route path="/my-meetings" element={
                        <ProtectedRoute requiredRole="TRACKER">
                            <TrackerMeetingsPage />
                        </ProtectedRoute>
                    } />
                    {!workspace && <Route path="/organizations" element={
                        <ProtectedRoute requiredRole="OVERLORD">
                            <ConnectedOrganizations />
                        </ProtectedRoute>
                    } />}
                    {!workspace && <Route path="/organizations/:organizationId" element={
                        <ProtectedRoute requiredRole="OVERLORD"><ConnectedOrganizations /></ProtectedRoute>
                    } />}
                    <Route path="/meeting-create/:teamId" element={
                        <ProtectedRoute>
                            <MeetingCreatePage />
                        </ProtectedRoute>
                    } />
                    <Route path="/streams" element={
                        <ProtectedRoute>
                            <StreamsPage />
                        </ProtectedRoute>
                    } />
                    <Route path="/streams/:streamId" element={
                        <ProtectedRoute><StreamDetailsPage /></ProtectedRoute>
                    } />
                    <Route path="/create-stream" element={
                        <ProtectedRoute>
                            <StreamFormPage />
                        </ProtectedRoute>
                    } />
                    <Route path="/edit-stream/:id" element={
                        <ProtectedRoute>
                            <StreamFormPage />
                        </ProtectedRoute>
                    } />
                    <Route path="/admin" element={
                        <ProtectedRoute>
                            <AdminPage />
                        </ProtectedRoute>
                    } />
                    <Route path="/superadmin" element={
                        <ProtectedRoute>
                            <SuperAdminPage />
                        </ProtectedRoute>
                    } />
                    <Route path="/team-cards" element={
                        <ProtectedRoute>
                            <TeamsPage />
                        </ProtectedRoute>
                    } />
                    <Route path="/team-cards-PR" element={
                        <ProtectedRoute>
                            <MeetingCard2 />
                        </ProtectedRoute>
                    } />
                    <Route path="/profile" element={
                        <ProtectedRoute>
                            <ProfilePage />
                        </ProtectedRoute>
                    } />
                    <Route path="/list-admins" element={
                        <ProtectedRoute>
                            <AdministratorsPage />
                        </ProtectedRoute>
                    } />
                    <Route path="/registration-requests" element={
                        <ProtectedRoute requiredRole="SUPER_ADMIN"><ConnectedRegistrationRequests /></ProtectedRoute>
                    } />
                    <Route path="/list-trackers" element={
                        <ProtectedRoute>
                            <TrackersPage />
                        </ProtectedRoute>
                    } />
                    <Route path="/metcard" element={
                        <ProtectedRoute>
                            <MeetingCard />
                        </ProtectedRoute>
                    } />
                    <Route path="/team-card" element={
                        <ProtectedRoute>
                            <TeamCard />
                        </ProtectedRoute>
                    } />
                    <Route path="/teamcard/create" element={
                        <ProtectedRoute>
                            <TeamCreatePage />
                        </ProtectedRoute>
                    } />
                    <Route path="/teamcard/:id/edit" element={
                        <ProtectedRoute>
                            <TeamCard />
                        </ProtectedRoute>
                    } />
                    <Route path="/teamcard/:id" element={
                        <ProtectedRoute>
                            <TeamCard />
                        </ProtectedRoute>
                    } />
                    <Route path="/meeting/new" element={
                        <ProtectedRoute>
                            <MeetingCard />
                        </ProtectedRoute>
                    } />
                    <Route path="/all-team-cards" element={
                        <ProtectedRoute>
                            <TrackerPage showAllCards={true} />
                        </ProtectedRoute>
                    } />
                    <Route path="/meeting/:meetingId" element={
                        <ProtectedRoute>
                            <MeetingCard />
                        </ProtectedRoute>
                    } />
                    <Route path="/profile/:username" element={
                        <ProtectedRoute>
                            <ProfilePage />
                        </ProtectedRoute>
                    } />
                    <Route path="/tracker-report" element={
                        <ProtectedRoute requiredRole="TRACKER">
                            <TrackerMeetingReportPage />
                        </ProtectedRoute>
                    } />
                    <Route path="/report" element={
                        <ProtectedRoute>
                        <ReportPage />
                        </ProtectedRoute>
                    } />
                    <Route path="/report/:streamId" element={
                        <ProtectedRoute>
                            <MeetingReportPage />
                        </ProtectedRoute>
                    } />
                    <Route path="/no-access" element={<StatusPage kind="forbidden" />} />
                    <Route path="*" element={<StatusPage />} />
                </Routes>}</RouteErrorBoundary>
                <FeedbackWidget />
            </div></RegistrationRequestsProvider></OrganizationIdentityContext.Provider>
    );
}

function App() {
    const [router] = React.useState(() => {
        const workspace = workspaceLocation(window.location.pathname);
        // A basename keeps every existing link, detail return, and reload inside the selected organization.
        return createBrowserRouter([{ path: '*', element: workspace
            ? <ProtectedRoute requiredRole="OVERLORD"><OrganizationWorkspaceProvider organizationId={workspace.organizationId}><ApplicationRoutes /></OrganizationWorkspaceProvider></ProtectedRoute>
            : <ApplicationRoutes /> }], { basename: workspace?.basename || '/' });
    });
    return <RouterProvider router={router} />;
}

export default App;
