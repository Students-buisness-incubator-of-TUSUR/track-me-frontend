import { backendURLSSO } from './constants';
import { workspaceFetch as fetch } from './organization-workspace-fetch';
import { fetchAdministrators, fetchTrackers } from './requests';
import { readAllPages } from './read-all-pages';
import { getCsrfConfigForFetch } from '../utils/csrf-utils';
import { getPrimaryRole } from '../utils/user-role';

const usersFor = role => role === 'ADMIN' ? fetchAdministrators : fetchTrackers;
async function users(role, organizationId, unlocked, username) {
  const filters = [{ fieldName: 'accountNonLocked', type: 'EQ', value: unlocked }];
  if (username) filters.push({ fieldName: 'username', type: 'EQ', value: username });
  const result = await readAllPages(page => usersFor(role)({ page, size: 100, sort: ['fullName,asc'], filters }));
  return result.filter(user => user.organizationId === organizationId && getPrimaryRole(user.roles) === role && (!username || user.username === username));
}

// Product definition: an unlocked, not-yet-activated account is a registration request.
export async function loadRegistrationRequests(organizationId) {
  if (!organizationId) throw new Error('Организация не указана.');
  const lists = await Promise.all(['TRACKER', 'ADMIN'].map(role => users(role, organizationId, true)));
  return lists.flat().filter(user => user.enabled === false).map(user => ({ ...user,
    id: user.id || user.username, requestedRole: getPrimaryRole(user.roles),
  }));
}

export async function resolveRegistrationRequest(request, kind) {
  const role = request.requestedRole;
  const organizationId = request.organizationId;
  if (!organizationId || !request.username || !['ADMIN', 'TRACKER'].includes(role) || !['approve', 'reject'].includes(kind)) throw new Error('Некорректная заявка.');
  // Re-read before writing: disable on an inactive user means lock, on an active user means deactivate.
  // This also makes retries after a lost response safe: never blindly repeat a stateful disable.
  const unlocked = await users(role, organizationId, true, request.username);
  const target = unlocked.find(user => user.username === request.username);
  if (kind === 'approve' && target?.enabled === true) return;
  if (kind === 'reject' && !target) {
    const locked = await users(role, organizationId, false, request.username);
    if (locked.some(user => user.username === request.username)) return;
  }
  if (!target || (kind === 'reject' && target.enabled !== false)) throw new Error('Состояние пользователя изменилось. Обновите заявки.');
  const response = await fetch(`${backendURLSSO}/api/v1/users/${kind === 'approve' ? 'enable' : 'disable'}?${new URLSearchParams({ username: request.username })}`, {
    method: 'POST', credentials: 'include', headers: { Accept: 'application/json', ...getCsrfConfigForFetch() },
  });
  if (!response.ok || response.redirected) throw new Error('Не удалось обработать заявку. Обновите список и попробуйте ещё раз.');
  const confirmed = await users(role, organizationId, kind !== 'reject', request.username);
  if (!confirmed.some(user => user.username === request.username && user.enabled === (kind === 'approve'))) throw new Error('Результат действия не подтверждён. Обновите список.');
}
