const rolePriority = ['OVERLORD', 'SUPER_ADMIN', 'ADMIN', 'TRACKER'];

export function getPrimaryRole(roles = []) {
  const normalized = (Array.isArray(roles) ? roles : []).filter(role => typeof role === 'string').map(role => role.replace(/^ROLE_/, ''));
  return rolePriority.find(role => normalized.includes(role)) || '';
}

export function getStartPage(roles) {
  const role = getPrimaryRole(roles);
  if (role === 'OVERLORD') return '/organizations';
  if (role === 'TRACKER') return '/my-meetings';
  if (role === 'ADMIN' || role === 'SUPER_ADMIN') return '/streams';
  return '/profile';
}
