import { Component } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useSelector } from 'react-redux';
import AppShell from './AppShell';
import { getPrimaryRole, getStartPage } from '../../utils/user-role';
import './StatusPage.css';
import { useWorkspaceRole } from '../organizations/OrganizationWorkspaceContext';

const messages = {
  notFound: ['404', 'Страница не найдена', 'Возможно, ссылка устарела или в ней опечатка. Команда или встреча могли быть удалены.'],
  forbidden: ['403', 'Нет доступа', 'Этот раздел недоступен вашему аккаунту. Если доступ нужен для работы — напишите администратору программы.'],
  error: ['Ошибка загрузки', 'Не получилось загрузить страницу', 'Проблема с соединением или на сервере. Попробуйте ещё раз через минуту.'],
};
export default function StatusPage({ kind = 'notFound', onRetry }) {
  const user = useSelector(state => state.user.user);
  const role = useWorkspaceRole(getPrimaryRole(user?.roles));
  const [code, title, text] = messages[kind] || messages.notFound;
  const content = <section className="tm-status-page"><div className="tm-status-code" aria-hidden="true">{code}</div><h1>{title}</h1><p>{text}</p>
    <div>{onRetry && <button type="button" className="tm-status-primary" onClick={onRetry}>Попробовать ещё раз</button>}<Link to={user ? getStartPage([role]) : '/'}>{user ? 'На главную' : 'Ко входу'}</Link></div>
  </section>;
  return user ? <AppShell role={getPrimaryRole(user.roles)}>{content}</AppShell> : <div className="tm-status-public">{content}</div>;
}

export class PageErrorBoundary extends Component {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(error) { console.error('Page render failed', error); }
  componentDidUpdate(previous) {
    if (this.state.failed && previous.resetKey !== this.props.resetKey) this.setState({ failed: false });
  }
  render() {
    return this.state.failed ? <StatusPage kind="error" onRetry={() => this.setState({ failed: false })} /> : this.props.children;
  }
}

export function RouteErrorBoundary({ children }) {
  const location = useLocation();
  return <PageErrorBoundary resetKey={location.key}>{children}</PageErrorBoundary>;
}
