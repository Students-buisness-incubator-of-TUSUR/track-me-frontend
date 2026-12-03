import { backendURLSSO } from './constants';
import { getCsrfConfigForFetch } from '../utils/csrf-utils';
import { readAllPages } from './read-all-pages';
import { fetchStreams, fetchTeams } from './requests';

const base = `${backendURLSSO}/api/v1/organizations`;
async function request(url, options = {}, json = true) {
  const response = await fetch(url, { credentials: 'include', ...options,
    headers: { Accept: 'application/json', ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...(options.method && options.method !== 'GET' ? getCsrfConfigForFetch() : {}), ...options.headers } });
  if (!response.ok) {
    let message = '';
    try { if (response.headers.get('content-type')?.includes('json')) message = (await response.json()).message || ''; } catch { /* Use the status fallback. */ }
    const error = new Error(message || ({ 401: 'Сессия истекла. Войдите снова.', 403: 'Нет доступа к организации.', 404: 'Организация не найдена.' }[response.status]) || 'Не удалось выполнить действие. Попробуйте ещё раз.');
    error.status = response.status;
    throw error;
  }
  // An authentication redirect can return HTML with status 200; it is never data or success.
  if (response.redirected) throw new Error('Сессия истекла. Войдите снова.');
  if (!json) return;
  if (!response.headers.get('content-type')?.includes('json')) throw new Error('Сервис вернул некорректный ответ. Войдите снова.');
  return response.json();
}
function organization(data) {
  if (!data || typeof data.id !== 'string' || typeof data.name !== 'string' || !['ACTIVE', 'BLOCKED'].includes(data.status)) throw new Error('Некорректные данные организации.');
  return { ...data, active: data.status === 'ACTIVE' && !data.expired, registrationEnd: data.expirationDate || '' };
}
export async function listOrganizations(signal) {
  const data = await request(base, { signal });
  if (!Array.isArray(data)) throw new Error('Некорректный список организаций.');
  return data.map(organization);
}
export async function getOrganization(id, signal) {
  return organization(await request(`${base}/${encodeURIComponent(id)}`, { signal }));
}
const payload = draft => ({ name: draft.name.trim(), expirationDate: draft.registrationEnd || null });
export async function createOrganization(draft) {
  const created = organization(await request(base, { method: 'POST', body: JSON.stringify(payload(draft)) }));
  return getOrganization(created.id);
}
export async function updateOrganization(id, draft) {
  await request(`${base}/${encodeURIComponent(id)}`, { method: 'PUT', body: JSON.stringify(payload(draft)) });
  return getOrganization(id);
}
export async function toggleOrganization(id, active) {
  await request(`${base}/${encodeURIComponent(id)}/${active ? 'unblock' : 'block'}`, { method: 'POST' }, false);
  const data = await getOrganization(id);
  if ((data.status === 'ACTIVE') !== active) throw new Error('Статус организации не изменился. Обновите список.');
  return data;
}
export async function deleteOrganization(id, { confirmation }) {
  await request(`${base}/${encodeURIComponent(id)}?${new URLSearchParams({ confirmation })}`, { method: 'DELETE' }, false);
  try { await getOrganization(id); } catch (error) { if (error.status === 404) return;
    throw error; }
  throw new Error('Удаление не подтверждено. Обновите список организаций.');
}
export async function listOrganizationUsers(id) {
  // OVERLORD is authorized to read the global directory; its API has no organization filter.
  // Read every server page before filtering. Never infer pending applications from enabled=false.
  const lists = await Promise.all(['trackers', 'administrators', 'super-administrators'].map(category =>
    readAllPages(page => fetch(`${backendURLSSO}/api/v1/users/${category}?page=${page}&size=100&sort=fullName,asc`, {
      method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json', ...getCsrfConfigForFetch() }, body: JSON.stringify({ filters: [] }),
    }))));
  return [...new Map(lists.flat().filter(user => user.organizationId === id).map(user => [user.id, user])).values()];
}
export async function promoteOrganizationAdmin(id, user, role) {
  if (role !== 'SUPER_ADMIN' || user.organizationId !== id) throw new Error('Недоступное назначение роли.');
  await request(`${backendURLSSO}/api/v1/users/promote?${new URLSearchParams({ username: user.username })}`, { method: 'POST' }, false);
  const updated = await request(`${backendURLSSO}/api/v1/users/${encodeURIComponent(user.username)}/info`);
  if (updated.username !== user.username || updated.organizationId !== id || !updated.roles?.some(value => value.replace(/^ROLE_/, '') === 'SUPER_ADMIN')) throw new Error('Назначение роли не подтверждено. Обновите список.');
  // The account-info DTO currently omits id; keep the directory identity for stable row updates.
  return { ...user, ...updated, id: user.id };
}

export async function setOrganizationUserEnabled(id, user, enabled) {
  if (!id || user.organizationId !== id) throw new Error('Пользователь не относится к этой организации.');
  await request(`${backendURLSSO}/api/v1/users/${enabled ? 'enable' : 'disable'}?${new URLSearchParams({ username: user.username })}`, { method: 'POST' }, false);
  const updated = await request(`${backendURLSSO}/api/v1/users/${encodeURIComponent(user.username)}/info`);
  if (updated.username !== user.username || updated.organizationId !== id || updated.enabled !== enabled) throw new Error('Статус пользователя не подтверждён. Обновите список.');
  return { ...user, ...updated, id: user.id };
}

export async function loadOrganizationWorkspace(id) {
  if (!id) throw new Error('Организация не выбрана.');
  const filters = [{ fieldName: 'organizationId', type: 'EQ', value: id }];
  async function load(fetchPage) {
    let items;
    let clientFilter = false;
    try {
      items = await readAllPages(async page => {
        const response = await fetchPage({ page, size: 100, admin: true, filters });
        if (response.status === 400) {
          const error = new Error('Сервер не принял фильтр организации.');
          error.status = 400;
          throw error;
        }
        return response;
      });
    } catch (error) {
      if (error.status !== 400) throw error;
      // Some deployed commons versions reject UUID filters. OVERLORD can read the global
      // directory: fetch every page, then filter by the explicit DTO organizationId.
      items = await readAllPages(page => fetchPage({ page, size: 100, admin: true, filters: [] }));
      clientFilter = true;
    }
    if (items.some(item => typeof item.organizationId !== 'string' || !item.organizationId)) throw new Error('Сервер не указал организацию данных. Просмотр остановлен.');
    if (!clientFilter && items.some(item => item.organizationId !== id)) throw new Error('Сервер вернул данные другой организации. Просмотр остановлен.');
    return clientFilter ? items.filter(item => item.organizationId === id) : items;
  }
  const [streams, teams] = await Promise.all([
    load(fetchStreams), load(fetchTeams),
  ]);
  return { streams, teams };
}
