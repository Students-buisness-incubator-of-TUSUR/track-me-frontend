const rolePriority = ['OVERLORD', 'SUPER_ADMIN', 'ADMIN', 'TRACKER'];

export function isActiveMember(user) {
  return user.enabled === true && user.accountNonLocked !== false;
}

export function getPrimaryRole(roles = []) {
  const normalized = new Set((Array.isArray(roles) ? roles : []).filter(role => typeof role === 'string').map(role => role.replace(/^ROLE_/, '')));
  return rolePriority.find(role => normalized.has(role)) || '';
}

export function getStartPage(roles) {
  const role = getPrimaryRole(roles);
  if (role === 'OVERLORD') return '/organizations';
  if (role === 'TRACKER') return '/my-meetings';
  if (role === 'ADMIN' || role === 'SUPER_ADMIN') return '/streams';
  return '/profile';
}
