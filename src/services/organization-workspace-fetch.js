import { backendURLBackend, backendURLMeeting, backendURLSSO } from './constants';
import { getCsrfConfigForFetch } from '../utils/csrf-utils';

export function selectedWorkspaceOrganization() {
  const match = /^\/organizations\/([^/]+)\/workspace(?:\/|$)/.exec(window.location.pathname);
  if (!match) return null;
  try {
    const id = decodeURIComponent(match[1]);
    if (!id || id.includes('/')) throw new Error('Invalid organization');
    return id;
  } catch { throw new Error('Некорректный адрес организации.'); }
}

const unavailable = () => new Error('Действие недоступно в выбранной организации: API не поддерживает её изоляцию.');
const foreign = () => new Error('Данные не относятся к выбранной организации.');
const jsonHeaders = () => ({ 'Content-Type': 'application/json', Accept: 'application/json', ...getCsrfConfigForFetch() });
const jsonResponse = data => ({ ok: true, status: 200, redirected: false,
  headers: new Headers({ 'Content-Type': 'application/json' }),
  json: async () => data, text: async () => JSON.stringify(data) });

// Reuse a verified catalog only within one cancellable page load, never across sessions.
const teamCatalogs = new WeakMap();
let catalogRevision = 0;
export function resetWorkspaceCatalogs() { catalogRevision += 1; }

function loadTeamCatalog(org, options) {
  const { signal } = options;
  const entry = { org, revision: catalogRevision, complete: true };
  entry.index = readPages(new URL(`${backendURLBackend}/api/v1/admin/team-cards`), teamListOptions(options), org, true)
    .then(rows => new Map(ownedRows(rows, org).map(row => [row.id, row])))
    .catch(error => {
      if (signal && teamCatalogs.get(signal) === entry) teamCatalogs.delete(signal);
      throw error;
    });
  if (signal) teamCatalogs.set(signal, entry);
  return entry;
}

async function teamCatalog(id, org, options) {
  const { signal } = options;
  if (signal?.aborted) throw new DOMException('Загрузка отменена.', 'AbortError');
  const cached = signal && teamCatalogs.get(signal);
  if (cached?.org === org && cached.revision === catalogRevision) {
    const index = await cached.index;
    if (cached.revision !== catalogRevision) return teamCatalog(id, org, options);
    if (cached.complete || index.has(id)) return index;
  }
  const entry = loadTeamCatalog(org, options);
  const result = await entry.index;
  if (entry.revision !== catalogRevision) return teamCatalog(id, org, options);
  return result;
}

async function readJson(response) {
  if (!response.ok || response.redirected) {
    const error = new Error(`Не удалось проверить данные организации (HTTP ${response.status}).`);
    error.status = response.status;
    throw error;
  }
  if (!response.headers.get('content-type')?.includes('json')) throw new Error('Сервис вернул некорректные данные организации.');
  return response.json();
}

function pageRequestOptions(options, original, organizationId, useServerFilter) {
  const filters = original.filters || [];
  const scopedFilters = useServerFilter
    ? [...filters.filter(filter => filter.fieldName !== 'organizationId'), { fieldName: 'organizationId', type: 'EQ', value: organizationId }]
    : filters;
  const requestOptions = { ...options };
  if (options.method?.toUpperCase() === 'POST') requestOptions.body = JSON.stringify({ ...original, filters: scopedFilters });
  return requestOptions;
}

// OVERLORD legitimately reads global APIs. Scope their real data locally because SSO
// has no organization filter and some backend versions reject UUID filters.
async function readPages(url, options, organizationId, serverFilter = false) {
  const original = JSON.parse(options.body || '{"filters":[]}');
  let useServerFilter = serverFilter;
  const all = [];
  let page = 0;
  let totalPages = 1;
  do {
    const target = new URL(url);
    target.searchParams.set('page', String(page));
    target.searchParams.set('size', '100');
    const requestOptions = pageRequestOptions(options, original, organizationId, useServerFilter);
    const response = await window.fetch(target.toString(), requestOptions);
    if (selectedWorkspaceOrganization() !== organizationId) throw new Error('Организация изменилась. Повторите действие.');
    if (response.status === 400 && useServerFilter && page === 0) { useServerFilter = false; continue; }
    const data = await readJson(response);
    const content = Array.isArray(data) ? data : data.content;
    if (!Array.isArray(content)) throw new Error('Некорректный список данных организации.');
    all.push(...content);
    totalPages = data.page?.totalPages ?? data.totalPages ?? 1;
    if (!Number.isInteger(totalPages) || totalPages < 0) throw new Error('Некорректная пагинация сервера.');
    page += 1;
  } while (page < totalPages);
  return all;
}

function ownedRows(rows, organizationId) {
  if (rows.some(row => typeof row.organizationId !== 'string' || !row.organizationId)) throw foreign();
  return rows.filter(row => row.organizationId === organizationId);
}

function pageResponse(rows, url) {
  const number = Math.max(0, Number(url.searchParams.get('page')) || 0);
  const size = Math.max(1, Number(url.searchParams.get('size')) || 20);
  const totalPages = Math.ceil(rows.length / size);
  return { ...jsonResponse({ content: rows.slice(number * size, (number + 1) * size),
    page: { number, size, totalElements: rows.length, totalPages },
    number, size, totalElements: rows.length, totalPages, last: number + 1 >= totalPages }), allContent: rows };
}

async function entity(url, organizationId, options) {
  const result = await readJson(await window.fetch(url, { credentials: 'include', signal: options.signal, headers: { Accept: 'application/json' } }));
  if (selectedWorkspaceOrganization() !== organizationId) throw new Error('Организация изменилась. Повторите действие.');
  if (result.organizationId !== organizationId) throw foreign();
  return result;
}
const stream = async (id, org, options) => {
  if (!id) throw foreign();
  const result = await entity(`${backendURLBackend}/api/v1/admin/stream/${encodeURIComponent(id)}`, org, options);
  if (result.id !== id) throw foreign();
  return result;
};
const team = async (id, org, options, username) => {
  if (!id) throw foreign();
  // The personal GET checks per-team ACL and can deny OVERLORD despite its admin access.
  // The administrative single-card endpoint additionally requires the real owner username.
  const result = username
    ? await entity(`${backendURLBackend}/api/v1/admin/team-card?${new URLSearchParams({ id, username })}`, org, options)
    : (await teamCatalog(id, org, options)).get(id);
  if (!result || result.id !== id || result.organizationId !== org) throw foreign();
  return result;
};
const user = async (username, org, options) => {
  if (!username) throw foreign();
  const result = await entity(`${backendURLSSO}/api/v1/users/${encodeURIComponent(username)}/info`, org, options);
  if (result.username !== username) throw foreign();
  return result;
};
const teamListOptions = options => ({ method: 'POST', credentials: 'include', signal: options.signal, headers: jsonHeaders(), body: JSON.stringify({ filters: [] }) });

async function allTeams(org, options) {
  return readPages(new URL(`${backendURLBackend}/api/v1/admin/team-cards`), teamListOptions(options), org, false);
}

function routeTeamId() {
  return new URLSearchParams(window.location.search).get('teamId') ||
    /\/workspace\/(?:teamcard|meeting-create)\/([^/]+)/.exec(window.location.pathname)?.[1];
}

async function checkMeeting(id, explicitTeamId, org, options) {
  const teamId = explicitTeamId || routeTeamId();
  await team(teamId, org, options);
  const url = new URL(`${backendURLMeeting}/api/v1/meetings`);
  url.searchParams.set('teamCardId', teamId);
  const meetings = await readPages(url, { credentials: 'include', signal: options.signal }, org);
  if (!meetings.some(meeting => meeting.id === id && meeting.teamCardId === teamId)) throw foreign();
}

async function checkUserTeams(username, org, options) {
  await user(username, org, options);
  // The generic admin list excludes cards without a stream; reassignment does not.
  const rows = await readJson(await window.fetch(`${backendURLBackend}/api/v1/admin/team-cards/by-user?${new URLSearchParams({ username })}`, {
    credentials: 'include', signal: options.signal, headers: { Accept: 'application/json' },
  }));
  if (!Array.isArray(rows)) throw foreign();
  await Promise.all(rows.map(row => team(row.id, org, options, username)));
  if (selectedWorkspaceOrganization() !== org) throw new Error('Организация изменилась. Повторите действие.');
  return rows;
}

async function teamReports(url, options, org) {
  if (url.pathname.endsWith('/excel')) throw unavailable();
  const teams = ownedRows(await allTeams(org, options), org);
  const ids = new Set(teams.map(item => item.id));
  const records = (await readPages(url, options, org, true)).filter(record => ids.has(record.teamId));
  // The fallback server average may span organizations. Recompute from the scoped,
  // deduplicated team records using the same mean-of-team-grades definition.
  const byUser = new Map();
  const seen = new Set();
  records.forEach(record => {
    if (seen.has(record.teamId) || record.averageTeamGrade == null) return;
    seen.add(record.teamId);
    const grades = byUser.get(record.username) || [];
    grades.push(Number(record.averageTeamGrade));
    byUser.set(record.username, grades);
  });
  return pageResponse(records.map(record => {
    const grades = byUser.get(record.username) || [];
    const average = grades.length ? grades.reduce((sum, grade) => sum + grade, 0) / grades.length : null;
    return { ...record, averageUserGrade: average === null ? null : Math.round((average + Number.EPSILON) * 100) / 100 };
  }), url);
}

async function streamRequest(id, context) {
  const { path, method, org, options, send } = context;
  if (method === 'GET' && !path.endsWith('/image')) {
    const response = await send();
    // Deletion callers must see the real missing-entity response when verifying.
    if (!response.ok) return response;
    const data = await readJson(response);
    if (data.id !== id || data.organizationId !== org) throw foreign();
    if (selectedWorkspaceOrganization() !== org) throw new Error('Организация изменилась. Повторите действие.');
    return jsonResponse(data);
  }
  await stream(id, org, options);
  return send();
}

async function teamRequest({ params, method, org, options, send }) {
  const cardId = params.get('teamCardId') || params.get('id');
  if (method === 'GET') return jsonResponse(await team(cardId, org, options, params.get('username')));
  // On PATCH, username is the new assignee, not proof of the current owner.
  if (method !== 'POST') await team(cardId, org, options, method === 'DELETE' ? params.get('username') : undefined);
  if (params.get('streamId')) await stream(params.get('streamId'), org, options);
  if (method === 'POST' && !params.get('streamId')) throw foreign();
  if (params.get('username')) await user(params.get('username'), org, options);
  return send();
}

async function collectionPage({ url, options, org, path }) {
  const revision = catalogRevision;
  const rows = ownedRows(await readPages(url, options, org, true), org);
  if (path.endsWith('/team-cards') && options.signal && revision === catalogRevision) {
    teamCatalogs.set(options.signal, { org, revision, complete: false,
      index: Promise.resolve(new Map(rows.map(row => [row.id, row]))) });
  }
  return pageResponse(rows, url);
}

async function createWorkspaceStream(context) {
  const { org, options, send } = context;
  const payload = JSON.parse(options.body || '{}');
  if (payload.organizationId != null && payload.organizationId !== org) throw foreign();
  const response = await send({ ...options, body: JSON.stringify({ ...payload, organizationId: org }) });
  if (!response.ok) return response;
  const data = await readJson(response);
  if (selectedWorkspaceOrganization() !== org) throw new Error('Организация изменилась. Повторите действие.');
  if (!data || typeof data.id !== 'string' || !data.id) throw new Error('Сервис вернул некорректные данные потока.');
  if (data.organizationId !== org) throw foreign();
  return jsonResponse(data);
}

async function streamOperationRequest(context) {
  const { path, method, params, org, options, send } = context;
  if (path === '/api/v1/admin/stream') {
    if (method !== 'POST') throw unavailable();
    return createWorkspaceStream(context);
  }
  if (path === '/api/v1/streams/nti-markets') return send();
  if (path === '/api/v1/team-card/count') {
    await stream(params.get('streamId'), org, options);
    return send();
  }
  const streamMatch = /^\/api\/v1\/(?:admin\/stream|streams)\/([^/]+)(?:\/image)?$/.exec(path);
  if (streamMatch) return streamRequest(decodeURIComponent(streamMatch[1]), context);
  return null;
}

async function teamManagementRequest(context) {
  const { path, params, org, options, send } = context;
  if (path === '/api/v1/admin/team-cards/by-user') {
    return jsonResponse(await checkUserTeams(params.get('username'), org, options));
  }
  if (path === '/api/v1/admin/team-cards/reassign') {
    const body = JSON.parse(options.body || '{}');
    await Promise.all([checkUserTeams(body.fromUsername, org, options), user(body.toUsername, org, options)]);
    return send();
  }
  if (/^\/api\/v1\/(?:admin\/)?team-card(?:\/passive)?$/.test(path)) return teamRequest(context);
  return null;
}

async function backendRequest(context) {
  const { path, method, url, org, options } = context;
  if (/^\/api\/v1\/(?:admin\/)?(?:streams|team-cards)$/.test(path) && method === 'POST') {
    return collectionPage(context);
  }
  if (path.startsWith('/api/v1/team-cards/reports')) return teamReports(url, options, org);
  if (path.startsWith('/api/v1/admin/reports/')) throw unavailable();
  const streamResult = await streamOperationRequest(context);
  if (streamResult) return streamResult;
  const teamResult = await teamManagementRequest(context);
  if (teamResult) return teamResult;
  throw unavailable();
}

async function ssoRequest({ path, method, url, params, org, options, send }) {
  if (/^\/api\/v1\/users\/(trackers|administrators|super-administrators)$/.test(path) && method === 'POST') {
    return pageResponse(ownedRows(await readPages(url, options, org), org), url);
  }
  if (path.startsWith('/api/v1/account/') || path.startsWith('/api/v1/organizations')) return send();
  const userMatch = /^\/api\/v1\/users\/([^/]+)\/(info|photo|teams)$/.exec(path);
  if (userMatch) {
    const username = decodeURIComponent(userMatch[1]);
    if (userMatch[2] === 'teams') return jsonResponse(await checkUserTeams(username, org, options));
    const verifiedUser = await user(username, org, options);
    if (userMatch[2] === 'info' && method === 'GET') return jsonResponse(verifiedUser);
    return send();
  }
  if (/^\/api\/v1\/users(?:\/(enable|disable|unlock|promote))?$/.test(path)) {
    if (method === 'DELETE') await checkUserTeams(params.get('username'), org, options);
    else await user(params.get('username'), org, options);
    return send();
  }
  throw unavailable();
}

async function meetingsRequest({ path, params, org, options, send }) {
  await team(params.get('teamCardId'), org, options);
  const response = await send();
  if (path !== '/api/v1/meetings' || !response.ok) return response;
  const data = await readJson(response);
  const content = Array.isArray(data) ? data : data.content;
  if (!Array.isArray(content) || content.some(meeting => meeting.teamCardId !== params.get('teamCardId'))) throw foreign();
  return jsonResponse(data);
}

async function meetingRequest(context) {
  const { path, params, org, options, send } = context;
  if (path.startsWith('/api/v1/meetings/reports')) { await stream(params.get('streamId'), org, options); return send(); }
  if (path === '/api/v1/meetings' || path === '/api/v1/create-meeting') return meetingsRequest(context);
  const meetingMatch = /^\/api\/v1\/(?:update-meeting|delete-meeting|super-admin-update|admin-update|image)\/([^/]+)$/.exec(path);
  if (meetingMatch) { await checkMeeting(decodeURIComponent(meetingMatch[1]), params.get('teamCardId'), org, options); return send(); }
  throw unavailable();
}

export async function workspaceFetch(input, options = {}) {
  const org = selectedWorkspaceOrganization();
  if (!org) return window.fetch(input, options);
  const url = new URL(input?.url || input, window.location.origin);
  const service = [[backendURLBackend, 'backend'], [backendURLSSO, 'sso'], [backendURLMeeting, 'meeting']]
    .find(([base]) => url.href.startsWith(`${base}/api/`));
  if (!service) {
    // Inconsistent legacy localhost fallbacks must not bypass workspace isolation.
    if (/\/(backend|meeting|sso)\/api(?:\/|$)/.test(url.pathname)) throw unavailable();
    return window.fetch(input, options);
  }
  const path = url.pathname.slice(new URL(service[0]).pathname.length);
  const method = (options.method || 'GET').toUpperCase();
  const send = async (requestOptions = options) => {
    // A user can switch organizations while a preflight is pending.
    if (selectedWorkspaceOrganization() !== org) throw new Error('Организация изменилась. Повторите действие.');
    const mutating = method !== 'GET' && method !== 'HEAD';
    if (mutating) resetWorkspaceCatalogs();
    try { return await window.fetch(input, requestOptions); }
    finally { if (mutating) resetWorkspaceCatalogs(); }
  };
  const params = url.searchParams;
  const context = { path, method, url, params, org, options, send };
  switch (service[1]) {
    case 'backend': return backendRequest(context);
    case 'sso': return ssoRequest(context);
    case 'meeting': return meetingRequest(context);
    default: throw unavailable();
  }
}
