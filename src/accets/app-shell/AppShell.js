import { useContext, useEffect, useRef, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { logoutSession } from '../../services/logout-session';
import { getPrimaryRole } from '../../utils/user-role';
import { teamEntryState } from '../../utils/team-navigation';
import './AppShell.css';
import OrganizationIdentityContext from '../organizations/OrganizationIdentityContext';
import { RegistrationRequestsContext } from '../list-trackers/RegistrationRequestsContext';

const navigation = {
  TRACKER: [
    { label: 'Мои встречи', to: '/my-meetings' },
    { label: 'Мои команды', to: '/team-cards' },
    { label: 'Отчёт', to: '/tracker-report' },
  ],
  ADMIN: [
    { label: 'Потоки', to: '/streams' },
    { label: 'Команды', to: '/all-team-cards' },
    { label: 'Пользователи', to: '/list-trackers' },
    { label: 'Отчёты', to: '/report' },
  ],
  SUPER_ADMIN: [
    { label: 'Потоки', to: '/streams' },
    { label: 'Команды', to: '/all-team-cards' },
    { label: 'Пользователи', to: '/registration-requests' },
    { label: 'Отчёты', to: '/report' },
  ],
  OVERLORD: [{ label: 'Организации', to: '/organizations' }],
};

function Navigation({ links, reportCount, requestCount, onNavigate }) {
  const location = useLocation();
  const { pathname } = location;
  return links.map(({ label, to }) => {
    const users = to === '/registration-requests';
    const usersActive = users && ['/registration-requests', '/list-trackers', '/list-admins'].includes(pathname);
    const NavigationLink = users ? Link : NavLink;
    return <NavigationLink key={to} to={to} onClick={onNavigate}
      state={['/report', '/tracker-report'].includes(to) ? pathname === to ? location.state : teamEntryState(location) : undefined}
      aria-current={usersActive ? 'page' : undefined}
      className={users ? `tm-nav-link${usersActive ? ' is-active' : ''}` : ({ isActive }) => `tm-nav-link${isActive ? ' is-active' : ''}`}>
      {label}
      {to === '/my-meetings' && reportCount > 0 && <span className="tm-nav-count">{reportCount}</span>}
      {users && Number.isInteger(requestCount) && requestCount > 0 && <span className="tm-nav-count">{requestCount}</span>}
    </NavigationLink>;
  });
}

export function AppHeader({ role = '', reportCount = 0, requestCount: suppliedRequestCount }) {
  const identity = useContext(OrganizationIdentityContext);
  const registrationRequests = useContext(RegistrationRequestsContext);
  const requestCount = suppliedRequestCount ?? (getPrimaryRole([role]) === 'SUPER_ADMIN' ? registrationRequests?.requests?.length : undefined);
  const organizationLabel = identity?.organizationName || 'Организация не указана';
  const [menuOpen, setMenuOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [logoutError, setLogoutError] = useState('');
  const [loggingOut, setLoggingOut] = useState(false);
  const [online, setOnline] = useState(() => navigator.onLine !== false);
  const headerRef = useRef(null);
  const profileButtonRef = useRef(null);
  const mobileButtonRef = useRef(null);
  const links = navigation[getPrimaryRole([role || ''])] || [];
  useEffect(() => {
    const update = () => setOnline(navigator.onLine !== false);
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => { window.removeEventListener('online', update); window.removeEventListener('offline', update); };
  }, []);

  useEffect(() => {
    function dismiss(event) {
      if (event.type === 'keydown') {
        if (event.key !== 'Escape') return;
        if (profileOpen) profileButtonRef.current?.focus();
        if (menuOpen) mobileButtonRef.current?.focus();
      } else if (headerRef.current?.contains(event.target)) return;
      setProfileOpen(false);
      setMenuOpen(false);
    }
    document.addEventListener('pointerdown', dismiss);
    document.addEventListener('keydown', dismiss);
    return () => {
      document.removeEventListener('pointerdown', dismiss);
      document.removeEventListener('keydown', dismiss);
    };
  }, [profileOpen, menuOpen]);

  async function signOut() {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      setLogoutError('');
      await logoutSession();
    } catch {
      setLogoutError('Не удалось выйти. Попробуйте ещё раз.');
      setLoggingOut(false);
    }
  }

  function openFeedback() {
    setProfileOpen(false);
    setMenuOpen(false);
    window.dispatchEvent(new Event('open-feedback'));
  }

  return <header className="tm-header" ref={headerRef}>
      <div className="tm-header-inner">
        <Link className="tm-brand" to="/after-login" aria-label="TrackMe — на главную">
          <img src="/icons/trackme-mark.svg" width="28" height="32" alt="" />TrackMe
        </Link>
        <nav className="tm-desktop-nav" aria-label="Основные разделы"><Navigation links={links} reportCount={reportCount} requestCount={requestCount} /></nav>
        <div className="tm-header-actions">
          {getPrimaryRole([role]) !== 'OVERLORD' && (identity ? <span className="tm-organization" title={organizationLabel}>{organizationLabel}</span> : <button className="tm-organization" type="button" disabled title="Организации появятся позже">
            Организация появится позже
          </button>)}
          <button ref={profileButtonRef} className="tm-profile-toggle" type="button" aria-label="Открыть меню профиля"
            aria-expanded={profileOpen} aria-controls="tm-profile-menu" onClick={() => { setMenuOpen(false); setProfileOpen(value => !value); }}>Профиль</button>
          <button ref={mobileButtonRef} className="tm-mobile-toggle" type="button" aria-label={menuOpen ? 'Закрыть меню' : 'Открыть меню'}
            aria-expanded={menuOpen} aria-controls="tm-mobile-menu" onClick={() => { setProfileOpen(false); setMenuOpen(value => !value); }}>{menuOpen ? 'Закрыть' : 'Меню'}</button>
          {profileOpen && <div className="tm-profile-menu" id="tm-profile-menu">
            <Link to="/profile" onClick={() => setProfileOpen(false)}>Профиль</Link>
            <button type="button" onClick={openFeedback}>Обратная связь</button>
            <button type="button" disabled={loggingOut} onClick={signOut}>{loggingOut ? 'Выходим…' : 'Выйти'}</button>
          </div>}
        </div>
      </div>
      {menuOpen && <nav className="tm-mobile-menu" id="tm-mobile-menu" aria-label="Мобильное меню">
        <Navigation links={links} reportCount={reportCount} requestCount={requestCount} onNavigate={() => setMenuOpen(false)} />
        {getPrimaryRole([role]) !== 'OVERLORD' && <span className="tm-mobile-organization">{identity ? organizationLabel : 'Организации появятся позже'}</span>}
        <Link to="/profile" onClick={() => setMenuOpen(false)}>Профиль</Link>
        <button type="button" onClick={openFeedback}>Обратная связь</button>
        <button type="button" disabled={loggingOut} onClick={signOut}>{loggingOut ? 'Выходим…' : 'Выйти'}</button>
      </nav>}
    {!online && <div className="tm-offline-notice" role="status">Нет интернета. Проверьте подключение перед сохранением изменений.</div>}
    {logoutError && <div className="tm-global-error" role="alert">{logoutError}</div>}
    </header>;
}

export default function AppShell({ role = 'TRACKER', reportCount = 0, requestCount, children }) {
  return <div className="tm-shell">
    <AppHeader role={role} reportCount={reportCount} requestCount={requestCount} />
    <main className="tm-main">{children}</main>
  </div>;
}
