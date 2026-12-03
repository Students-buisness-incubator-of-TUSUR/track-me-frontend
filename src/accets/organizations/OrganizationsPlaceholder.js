import AppShell from '../app-shell/AppShell';

export default function OrganizationsPlaceholder() {
  return <AppShell role="OVERLORD">
    <div className="tm-placeholder-title"><h1>Организации</h1>
      <p>Раздел подготовлен для роли оверлорда.</p></div>
    <output className="tm-placeholder-card" style={{ display: 'block' }}>
      <h2>Организации пока недоступны</h2>
      <p>Список, выбор и управление организациями появятся после подключения API. Сейчас изменения не сохраняются.</p>
    </output>
  </AppShell>;
}
