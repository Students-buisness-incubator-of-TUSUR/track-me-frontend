import { AppHeader } from '../app-shell/AppShell';

export default function Header({ userRole = '' }) {
  return <AppHeader role={userRole} />;
}
