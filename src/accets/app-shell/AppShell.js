import { useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { logoutSession } from '../../services/logout-session';
import { getPrimaryRole } from '../../utils/user-role';
import { teamEntryState } from '../../utils/team-navigation';
import './AppShell.css';
import OrganizationIdentityContext from '../organizations/OrganizationIdentityContext';
import { RegistrationRequestsContext } from '../list-trackers/RegistrationRequestsContext';
import OrganizationWorkspaceContext, { workspacePath } from '../organizations/OrganizationWorkspaceContext';
import SelectBox from '../select-box/select-box';
const navigation = {
  TRACKER: [{
    label: 'Мои встречи',
    to: '/my-meetings'
  }, {
    label: 'Мои команды',
    to: '/team-cards'
  }, {
    label: 'Отчёт',
    to: '/tracker-report'
  }],
  ADMIN: [{
    label: 'Потоки',
    to: '/streams'
  }, {
    label: 'Команды',
    to: '/all-team-cards'
  }, {
    label: 'Пользователи',
    to: '/list-trackers'
  }, {
    label: 'Отчёты',
    to: '/report'
  }],
  SUPER_ADMIN: [{
    label: 'Потоки',
    to: '/streams'
  }, {
    label: 'Команды',
    to: '/all-team-cards'
  }, {
    label: 'Пользователи',
    to: '/registration-requests'
  }, {
    label: 'Отчёты',
    to: '/report'
  }],
  OVERLORD: [{
    label: 'Организации',
    to: '/organizations'
  }]
};
function Navigation({
  links,
  reportCount,
  requestCount,
  onNavigate
}) {
  const location = useLocation();
  const {
    pathname
  } = location;
  return links.map(({
    label,
    to
  }) => {
    const users = to === '/registration-requests';
    const usersActive = users && ['/registration-requests', '/list-trackers', '/list-admins'].includes(pathname);
    const NavigationLink = users ? Link : NavLink;
    function _renderContent() {
      return to === '/my-meetings' && reportCount > 0 && <span className="tm-nav-count">{reportCount}</span>;
    }
    function _renderContent2() {
      return users && Number.isInteger(requestCount) && requestCount > 0 && <span className="tm-nav-count">{requestCount}</span>;
    }
    function _getVariant() {
      return pathname === to ? location.state : teamEntryState(location);
    }
    function _getVariant2() {
      return usersActive ? ' is-active' : '';
    }
    return <NavigationLink key={to} to={to} onClick={onNavigate} state={['/report', '/tracker-report'].includes(to) ? _getVariant() : undefined} aria-current={usersActive ? 'page' : undefined} className={users ? `tm-nav-link${_getVariant2()}` : ({
      isActive
    }) => {
      return `tm-nav-link${isActive ? ' is-active' : ''}`;
    }}>
      {label}
      {_renderContent()}
      {_renderContent2()}
    </NavigationLink>;
  });
}
export function AppHeader({
  role = '',
  reportCount = 0,
  requestCount: suppliedRequestCount
}) {
  const identity = useContext(OrganizationIdentityContext);
  const workspace = useContext(OrganizationWorkspaceContext);
  const registrationRequests = useContext(RegistrationRequestsContext);
  const requestCount = suppliedRequestCount ?? (workspace || getPrimaryRole([role]) === 'SUPER_ADMIN' ? registrationRequests?.requests?.length : undefined);
  const organizationLabel = identity?.organizationName || 'Организация не указана';
  const [menuOpen, setMenuOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [logoutError, setLogoutError] = useState('');
  const [loggingOut, setLoggingOut] = useState(false);
  const [online, setOnline] = useState(() => {
    return navigator.onLine !== false;
  });
  const headerRef = useRef(null);
  const profileButtonRef = useRef(null);
  const mobileButtonRef = useRef(null);
  const links = navigation[workspace ? 'SUPER_ADMIN' : getPrimaryRole([role || ''])] || [];
  useLayoutEffect(() => {
    const header = headerRef.current;
    const measure = () => header.style.setProperty('--tm-header-height', `${header.getBoundingClientRect().height}px`);
    measure();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    observer?.observe(header);
    window.addEventListener('resize', measure);
    return () => { observer?.disconnect(); window.removeEventListener('resize', measure); };
  }, [workspace]);
  useEffect(() => {
    const update = () => {
      return setOnline(navigator.onLine !== false);
    };
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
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
  function _renderContent3() {
    return getPrimaryRole([role]) !== 'OVERLORD' && (identity ? <span className="tm-organization" title={organizationLabel}>{organizationLabel}</span> : <button className="tm-organization" type="button" disabled title="Организации появятся позже">
            Организация появится позже
          </button>);
  }
  function _renderContent4() {
    return menuOpen ? 'Закрыть' : 'Меню';
  }
  function _renderContent5() {
    return loggingOut ? 'Выходим…' : 'Выйти';
  }
  function _renderContent6() {
    return profileOpen && <div className="tm-profile-menu" id="tm-profile-menu">
            <Link to="/profile" onClick={() => {
        return setProfileOpen(false);
      }}>Профиль</Link>
            <button type="button" onClick={openFeedback}>Обратная связь</button>
            <button type="button" disabled={loggingOut} onClick={signOut}>{_renderContent5()}</button>
          </div>;
  }
  function _renderContent7() {
    return identity ? organizationLabel : 'Организации появятся позже';
  }
  function _renderContent8() {
    return getPrimaryRole([role]) !== 'OVERLORD' && <span className="tm-mobile-organization">{_renderContent7()}</span>;
  }
  function _renderContent9() {
    return loggingOut ? 'Выходим…' : 'Выйти';
  }
  function _renderContent0() {
    return menuOpen && <nav className="tm-mobile-menu" id="tm-mobile-menu" aria-label="Мобильное меню">
        <Navigation links={links} reportCount={reportCount} requestCount={requestCount} onNavigate={() => {
        return setMenuOpen(false);
      }} />
        {_renderContent8()}
        <Link to="/profile" onClick={() => {
        return setMenuOpen(false);
      }}>Профиль</Link>
        <button type="button" onClick={openFeedback}>Обратная связь</button>
        <button type="button" disabled={loggingOut} onClick={signOut}>{_renderContent9()}</button>
      </nav>;
  }
  function _renderContent1() {
    return !online && <output className="tm-offline-notice">Нет интернета. Проверьте подключение перед сохранением изменений.</output>;
  }
  function _renderContent10() {
    return logoutError && <div className="tm-global-error" role="alert">{logoutError}</div>;
  }
  return <header className="tm-header" ref={headerRef}>
      <div className="tm-header-inner">
        <Link className="tm-brand" to={workspace ? '/streams' : '/after-login'} aria-label="TrackMe — на главную">
          <img src="/icons/trackme-mark.svg" width="28" height="32" alt="" />TrackMe
        </Link>
        <nav className="tm-desktop-nav" aria-label="Основные разделы"><Navigation links={links} reportCount={reportCount} requestCount={requestCount} /></nav>
        <div className="tm-header-actions">
          {workspace ? <SelectBox className="tm-workspace-select" aria-label="Организация" value={workspace.organization.id}
            onChange={event => window.location.assign(workspacePath(event.target.value))}>
            {workspace.organizations.map(organization => <option key={organization.id} value={organization.id}>{organization.name}</option>)}
          </SelectBox> : _renderContent3()}
          <button ref={profileButtonRef} className="tm-profile-toggle" type="button" aria-label="Открыть меню профиля" aria-expanded={profileOpen} aria-controls="tm-profile-menu" onClick={() => {
          setMenuOpen(false);
          setProfileOpen(value => {
            return !value;
          });
        }}>Профиль</button>
          <button ref={mobileButtonRef} className="tm-mobile-toggle" type="button" aria-label={menuOpen ? 'Закрыть меню' : 'Открыть меню'} aria-expanded={menuOpen} aria-controls="tm-mobile-menu" onClick={() => {
          setProfileOpen(false);
          setMenuOpen(value => {
            return !value;
          });
        }}>{_renderContent4()}</button>
          {_renderContent6()}
        </div>
      </div>
      {workspace && <div className="tm-workspace-banner"><span>Вы в организации <strong>{workspace.organization.name}</strong></span><a href="/organizations">Все организации</a></div>}
      {_renderContent0()}
    {_renderContent1()}
    {_renderContent10()}
    </header>;
}
export default function AppShell({
  role = 'TRACKER',
  reportCount = 0,
  requestCount,
  children
}) {
  return <div className="tm-shell">
    <AppHeader role={role} reportCount={reportCount} requestCount={requestCount} />
    <main className="tm-main">{children}</main>
  </div>;
}
