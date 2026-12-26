import { workspaceFetch, selectedWorkspaceOrganization } from './organization-workspace-fetch';
import { backendURLBackend, backendURLMeeting, backendURLSSO } from './constants';
import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import '@testing-library/jest-dom';
import AdminStreamsPage from '../accets/admin-streams/AdminStreamsPage';
import TrackerDirectoryPage from '../accets/list-trackers/TrackerDirectoryPage';
import StreamSettings from '../accets/admin-streams/StreamSettings';
import OrganizationWorkspaceContext from '../accets/organizations/OrganizationWorkspaceContext';
import { readAllPages } from './read-all-pages';

jest.mock('../utils/csrf-utils', () => ({ getCsrfConfigForFetch: () => ({ 'X-CSRF-TOKEN': 'test-token' }) }));
jest.mock('../accets/stream-page-create/create-stream-page', () => function StreamEditor() { return <div>Редактор потока</div>; });

const response = (data, status = 200) => ({ ok: status >= 200 && status < 300, status, redirected: false,
  headers: new Headers({ 'Content-Type': 'application/json' }), json: async () => data });
const post = { method: 'POST', credentials: 'include', body: JSON.stringify({ filters: [] }) };
const own = { id: 'team-one', organizationId: 'org-one', username: 'anna', name: 'Команда' };
beforeEach(() => {
  window.history.replaceState({}, '', '/organizations/org-one/workspace/streams');
  global.fetch = jest.fn();
});
afterEach(() => window.history.replaceState({}, '', '/'));

test('all-page consumers reuse the complete scoped collection without nested pagination', async () => {
  fetch.mockImplementation(async url => response({ content: [{ ...own, id: `team-${new URL(url).searchParams.get('page')}` }], totalPages: 3 }));
  const rows = await readAllPages(page => workspaceFetch(`${backendURLBackend}/api/v1/admin/team-cards?page=${page}&size=1`, post));
  expect(rows.map(row => row.id)).toEqual(['team-0', 'team-1', 'team-2']);
  expect(fetch).toHaveBeenCalledTimes(3);
});

test('meeting batches share one verified catalog per load and invalidate it after writes', async () => {
  const signal = new AbortController().signal;
  const second = { ...own, id: 'team-two' };
  fetch.mockImplementation(async url => new URL(url).pathname.endsWith('/admin/team-cards')
    ? response({ content: [own, second], totalPages: 1 }) : response({ content: [], totalPages: 1 }));
  await Promise.all([own, second].map(row => workspaceFetch(`${backendURLMeeting}/api/v1/meetings?teamCardId=${row.id}`, { signal })));
  const catalogCalls = () => fetch.mock.calls.filter(([url]) => new URL(url).pathname.endsWith('/admin/team-cards'));
  expect(catalogCalls()).toHaveLength(1);
  await workspaceFetch(`${backendURLBackend}/api/v1/admin/team-card?teamCardId=${own.id}`, { method: 'PATCH', signal });
  await workspaceFetch(`${backendURLMeeting}/api/v1/meetings?teamCardId=${own.id}`, { signal });
  expect(catalogCalls()).toHaveLength(2);
  window.history.replaceState({}, '', '/organizations/other/workspace/streams');
  await expect(workspaceFetch(`${backendURLMeeting}/api/v1/meetings?teamCardId=${own.id}`, { signal })).rejects.toThrow('не относятся');
  expect(catalogCalls()).toHaveLength(3);
});

test('verified user info is returned without a duplicate request', async () => {
  fetch.mockResolvedValue(response(own));
  expect(await (await workspaceFetch(`${backendURLSSO}/api/v1/users/anna/info`)).json()).toEqual(own);
  expect(fetch).toHaveBeenCalledTimes(1);
});

test('a loaded team-list snapshot also authorizes its meeting batch without rereading the catalog', async () => {
  const signal = new AbortController().signal;
  fetch.mockImplementation(async url => response({ content: new URL(url).pathname.endsWith('/admin/team-cards') ? [own] : [], totalPages: 1 }));
  await readAllPages(page => workspaceFetch(`${backendURLBackend}/api/v1/admin/team-cards?page=${page}`, { ...post, signal }));
  await workspaceFetch(`${backendURLMeeting}/api/v1/meetings?teamCardId=${own.id}`, { signal });
  expect(fetch.mock.calls.filter(([url]) => new URL(url).pathname.endsWith('/admin/team-cards'))).toHaveLength(1);
});

test.each(['list', 'preflight'])('a late %s snapshot cannot survive a concurrent catalog invalidation', async kind => {
  const { resetWorkspaceCatalogs } = jest.requireActual('./organization-workspace-fetch');
  const signal = new AbortController().signal;
  let finish;
  let catalogReads = 0;
  fetch.mockImplementation(async url => {
    if (!new URL(url).pathname.endsWith('/admin/team-cards')) return response({ content: [], totalPages: 1 });
    catalogReads += 1;
    if (catalogReads === 1) return new Promise(resolve => { finish = resolve; });
    return response({ content: [], totalPages: 1 });
  });
  const url = `${backendURLMeeting}/api/v1/meetings?teamCardId=${own.id}`;
  const pending = kind === 'list'
    ? workspaceFetch(`${backendURLBackend}/api/v1/admin/team-cards`, { ...post, signal })
    : workspaceFetch(url, { signal });
  resetWorkspaceCatalogs();
  finish(response({ content: [own], totalPages: 1 }));
  if (kind === 'list') {
    await pending;
    await expect(workspaceFetch(url, { signal })).rejects.toThrow('не относятся');
  } else await expect(pending).rejects.toThrow('не относятся');
  expect(catalogReads).toBe(2);
  expect(fetch.mock.calls.some(([target]) => new URL(target).pathname.endsWith('/meetings'))).toBe(false);
});

test('a report without any team grades retains a missing user grade rather than zero', async () => {
  fetch.mockImplementation(async url => response({ content: new URL(url).pathname.endsWith('/admin/team-cards')
    ? [own] : [{ teamId: own.id, username: own.username, averageTeamGrade: null }], totalPages: 1 }));
  const data = await (await workspaceFetch(`${backendURLBackend}/api/v1/team-cards/reports`, post)).json();
  expect(data.content[0].averageUserGrade).toBeNull();
});

test('empty organization workspace offers stream creation inside the selected organization', async () => {
  fetch.mockResolvedValue(response({ content: [], totalPages: 1 }));
  render(<MemoryRouter><OrganizationWorkspaceContext.Provider value={{ organization: { id: 'org-one' }, organizations: [] }}><AdminStreamsPage role="SUPER_ADMIN" /></OrganizationWorkspaceContext.Provider></MemoryRouter>);
  expect(await screen.findByText('Пока нет потоков')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Создать первый поток' })).toHaveAttribute('href', '/create-stream');
  expect(screen.getByRole('link', { name: /Создать поток/ })).toHaveAttribute('href', '/create-stream');
  expect(screen.queryByRole('button', { name: 'Создать поток' })).not.toBeInTheDocument();
});

test('ordinary roles and organization catalog retain native requests exactly', async () => {
  window.history.replaceState({}, '', '/streams');
  const nativeResponse = response({ value: 1 });
  fetch.mockResolvedValue(nativeResponse);
  expect(selectedWorkspaceOrganization()).toBeNull();
  expect(await workspaceFetch('https://example.test/data', post)).toBe(nativeResponse);
  expect(fetch).toHaveBeenCalledWith('https://example.test/data', post);
});

test('loads every server page before filtering organization and applying requested pagination', async () => {
  fetch.mockImplementation(async url => response({ content: url.includes('page=0')
    ? [{ id: 'foreign', organizationId: 'other' }]
    : [own, { ...own, id: 'team-two' }], page: { totalPages: 2 } }));
  const result = await workspaceFetch(`${backendURLBackend}/api/v1/admin/team-cards?page=1&size=1`, post);
  expect(await result.json()).toMatchObject({ content: [{ id: 'team-two' }], page: { totalPages: 2, totalElements: 2, number: 1 } });
  expect(fetch).toHaveBeenCalledTimes(2);
  for (const [, options] of fetch.mock.calls) expect(JSON.parse(options.body).filters).toContainEqual({ fieldName: 'organizationId', type: 'EQ', value: 'org-one' });
});

test('only UUID filter HTTP 400 permits a global all-page fallback; a 403 does not', async () => {
  fetch.mockResolvedValueOnce(response({}, 400)).mockResolvedValueOnce(response({ content: [own, { ...own, organizationId: 'other' }], totalPages: 1 }));
  expect((await (await workspaceFetch(`${backendURLBackend}/api/v1/admin/streams`, post)).json()).content).toEqual([own]);
  expect(JSON.parse(fetch.mock.calls[1][1].body).filters).toEqual([]);
  fetch.mockReset().mockResolvedValue(response({}, 403));
  await expect(workspaceFetch(`${backendURLBackend}/api/v1/admin/streams`, post)).rejects.toThrow('403');
  expect(fetch).toHaveBeenCalledTimes(1);
});

test('SSO users are filtered after all pages without sending unsupported organization filters', async () => {
  fetch.mockImplementation(async url => response({ content: url.includes('page=0') ? [{ ...own, organizationId: 'other' }] : [own], page: { totalPages: 2 } }));
  const result = await workspaceFetch(`${backendURLSSO}/api/v1/users/administrators?page=0&size=100`, post);
  expect((await result.json()).content).toEqual([own]);
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(fetch.mock.calls.every(([, options]) => JSON.parse(options.body).filters.length === 0)).toBe(true);
});

test('missing organization IDs and authentication HTML are not rendered as scoped data', async () => {
  fetch.mockResolvedValue(response({ content: [{ id: 'unknown' }], totalPages: 1 }));
  await expect(workspaceFetch(`${backendURLBackend}/api/v1/admin/team-cards`, post)).rejects.toThrow('не относятся');
  fetch.mockResolvedValue({ ok: true, status: 200, headers: new Headers({ 'Content-Type': 'text/html' }) });
  await expect(workspaceFetch(`${backendURLSSO}/api/v1/users/trackers`, post)).rejects.toThrow('некорректные данные');
});

test('creating a stream in a workspace injects the selected organization and verifies the response', async () => {
  const created = { id: 'stream-new', name: 'Новый поток', organizationId: 'org-one' };
  fetch.mockResolvedValue(response(created));
  const request = { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'Новый поток', ntiMarketIds: ['m1'] }) };
  const result = await (await workspaceFetch(`${backendURLBackend}/api/v1/admin/stream`, request)).json();
  expect(result).toEqual(created);
  expect(fetch).toHaveBeenCalledTimes(1);
  const [url, options] = fetch.mock.calls[0];
  expect(new URL(url).pathname).toBe('/backend/api/v1/admin/stream');
  expect(options.method).toBe('POST');
  expect(options.credentials).toBe('include');
  expect(JSON.parse(options.body)).toEqual({ name: 'Новый поток', ntiMarketIds: ['m1'], organizationId: 'org-one' });
  expect(request.body).toBe(JSON.stringify({ name: 'Новый поток', ntiMarketIds: ['m1'] }));
});

test('stream creation rejects another requested or returned organization before rendering data', async () => {
  const request = { method: 'POST', body: JSON.stringify({ name: 'Чужой поток', organizationId: 'other' }) };
  await expect(workspaceFetch(`${backendURLBackend}/api/v1/admin/stream`, request)).rejects.toThrow('не относятся');
  expect(fetch).not.toHaveBeenCalled();
  fetch.mockResolvedValue(response({ id: 'stream-other', name: 'Чужой поток', organizationId: 'other' }));
  await expect(workspaceFetch(`${backendURLBackend}/api/v1/admin/stream`, { method: 'POST', body: JSON.stringify({ name: 'Поток' }) })).rejects.toThrow('не относятся');
  fetch.mockResolvedValue(response({ organizationId: 'org-one' }));
  await expect(workspaceFetch(`${backendURLBackend}/api/v1/admin/stream`, { method: 'POST', body: JSON.stringify({ name: 'Поток' }) })).rejects.toThrow('некорректные данные потока');
});

test('stream creation preserves backend error responses without exposing a partial stream', async () => {
  const backendError = response({ message: 'Организация не найдена.' }, 400);
  fetch.mockResolvedValue(backendError);
  const result = await workspaceFetch(`${backendURLBackend}/api/v1/admin/stream`, { method: 'POST', body: JSON.stringify({ name: 'Поток' }) });
  expect(result).toBe(backendError);
  expect(await result.json()).toEqual({ message: 'Организация не найдена.' });
});

test('changing organization while reading the created stream body rejects the stale response', async () => {
  fetch.mockResolvedValueOnce({
    ok: true, status: 200, headers: new Headers({ 'Content-Type': 'application/json' }),
    json: async () => {
      window.history.replaceState({}, '', '/organizations/org-two/workspace/streams');
      return { id: 'stream-new', name: 'Новый поток', organizationId: 'org-one' };
    },
  });
  await expect(workspaceFetch(`${backendURLBackend}/api/v1/admin/stream`, { method: 'POST', body: JSON.stringify({ name: 'Новый поток' }) })).rejects.toThrow('Организация изменилась');
});

test.each([
  [`${backendURLBackend}/api/v1/admin/stream`, 'GET'],
  [`${backendURLBackend}/api/v1/admin/reports/low-grade`, 'GET'],
  [`${backendURLBackend}/api/v1/team-cards/reports/excel`, 'POST'],
])('unsupported global operation %s is blocked before any HTTP request', async (url, method) => {
  await expect(workspaceFetch(url, { method })).rejects.toThrow('API не поддерживает');
  expect(fetch).not.toHaveBeenCalled();
});

test('cross-organization team mutations are rejected before the write', async () => {
  fetch.mockResolvedValue(response({ content: [{ ...own, organizationId: 'other' }], totalPages: 1 }));
  await expect(workspaceFetch(`${backendURLBackend}/api/v1/admin/team-card?teamCardId=team-one`, { method: 'PATCH' })).rejects.toThrow('не относятся');
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(fetch.mock.calls[0][1].method).toBe('POST');
});

test('changing a team tracker verifies current ownership independently of the destination username', async () => {
  const url = `${backendURLBackend}/api/v1/admin/team-card?teamCardId=${own.id}&username=new-tracker`;
  const patch = { method: 'PATCH', body: JSON.stringify({ name: own.name }) };
  fetch.mockImplementation(async (requestUrl, options) => {
    if (options.method === 'PATCH') return response({ ...own, username: 'new-tracker' });
    if (new URL(requestUrl).pathname.endsWith('/admin/team-cards')) return response({ content: [own], totalPages: 1 });
    if (String(requestUrl).includes('/users/new-tracker/info')) return response({ username: 'new-tracker', organizationId: 'org-one' });
    throw new Error('The destination tracker must not be used to read the old team');
  });
  expect((await (await workspaceFetch(url, patch)).json()).username).toBe('new-tracker');
  expect(fetch).toHaveBeenLastCalledWith(url, patch);
});

test('team creation verifies both selected stream and tracker before sending its original payload', async () => {
  fetch.mockImplementation(async (url, options) => options.method === 'POST' ? response(own)
    : response({ id: 'stream-one', username: 'anna', organizationId: 'org-one' }));
  const url = `${backendURLBackend}/api/v1/admin/team-card?streamId=stream-one&username=anna`;
  await workspaceFetch(url, post);
  expect(fetch).toHaveBeenCalledTimes(3);
  expect(fetch).toHaveBeenLastCalledWith(url, post);
});

test('a late preflight cannot send a write after switching organizations', async () => {
  fetch.mockImplementation(async () => {
    window.history.replaceState({}, '', '/organizations/org-two/workspace/streams');
    return response(own);
  });
  await expect(workspaceFetch(`${backendURLBackend}/api/v1/admin/team-card?teamCardId=team-one`, { method: 'PATCH' })).rejects.toThrow('Организация изменилась');
  expect(fetch).toHaveBeenCalledTimes(1);
});

test('meeting operations verify both the parent team and membership of the meeting', async () => {
  const url = `${backendURLMeeting}/api/v1/update-meeting/meeting-one?teamCardId=team-one`;
  fetch.mockResolvedValueOnce(response({ content: [own], totalPages: 1 })).mockResolvedValueOnce(response({ content: [{ id: 'meeting-one', teamCardId: 'team-one' }], totalPages: 1 })).mockResolvedValueOnce(response({ id: 'meeting-one' }));
  await workspaceFetch(url, { method: 'PATCH' });
  expect(fetch).toHaveBeenLastCalledWith(url, { method: 'PATCH' });
  expect(fetch.mock.calls[1][1].body).toBeUndefined();
  fetch.mockReset().mockResolvedValueOnce(response({ content: [own], totalPages: 1 })).mockResolvedValueOnce(response({ content: [{ id: 'different', teamCardId: 'team-one' }], totalPages: 1 }));
  await expect(workspaceFetch(url, { method: 'PATCH' })).rejects.toThrow('не относятся');
  expect(fetch).toHaveBeenCalledTimes(2);
});

test.each(['meetings', 'team'])('OVERLORD loads %s through admin data even when the personal team endpoint denies access', async kind => {
  const meeting = { id: 'meeting-one', teamCardId: own.id };
  fetch.mockImplementation(async url => {
    const target = new URL(url);
    if (target.pathname.endsWith('/admin/team-cards')) return response({
      content: target.searchParams.get('page') === '0' ? [] : [own], totalPages: 2,
    });
    if (target.pathname.endsWith('/team-card')) return response({}, 403);
    if (target.pathname.endsWith('/meetings')) return response({ content: [meeting], totalPages: 1 });
    throw new Error(`Unexpected request: ${url}`);
  });
  const url = kind === 'meetings' ? `${backendURLMeeting}/api/v1/meetings?teamCardId=${own.id}` : `${backendURLBackend}/api/v1/team-card?id=${own.id}`;
  const data = await (await workspaceFetch(url)).json();
  expect(data).toEqual(kind === 'meetings' ? { content: [meeting], totalPages: 1 } : own);
  expect(fetch.mock.calls.some(([requestUrl]) => new URL(requestUrl).pathname.endsWith('/team-card'))).toBe(false);
  expect(fetch.mock.calls.filter(([requestUrl]) => new URL(requestUrl).pathname.endsWith('/admin/team-cards'))).toHaveLength(2);
});

test('denied administrative team access still blocks the meetings request', async () => {
  fetch.mockResolvedValue(response({}, 403));
  await expect(workspaceFetch(`${backendURLMeeting}/api/v1/meetings?teamCardId=${own.id}`)).rejects.toThrow('403');
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(fetch.mock.calls[0][0]).toContain('/admin/team-cards');
});

test('a foreign organization team never authorizes loading its meetings', async () => {
  fetch.mockResolvedValue(response({ content: [{ ...own, organizationId: 'other' }], totalPages: 1 }));
  await expect(workspaceFetch(`${backendURLMeeting}/api/v1/meetings?teamCardId=${own.id}`)).rejects.toThrow('не относятся');
  expect(fetch).toHaveBeenCalledTimes(1);
});

test('meeting export is scoped by a verified stream and keeps the original response', async () => {
  const exportResponse = response(null);
  fetch.mockResolvedValueOnce(response({ id: 'stream-one', organizationId: 'org-one' })).mockResolvedValueOnce(exportResponse);
  expect(await workspaceFetch(`${backendURLMeeting}/api/v1/meetings/reports/excel?streamId=stream-one`, post)).toBe(exportResponse);
});

test('user deletion cannot globally reassign teams belonging to another organization', async () => {
  fetch.mockResolvedValueOnce(response(own)).mockResolvedValueOnce(response([{ id: 'foreign-team', name: 'Команда без потока' }]))
    .mockResolvedValueOnce(response({ ...own, id: 'foreign-team', organizationId: 'other' }));
  await expect(workspaceFetch(`${backendURLSSO}/api/v1/users?username=anna`, { method: 'DELETE' })).rejects.toThrow('не относятся');
  expect(fetch).toHaveBeenCalledTimes(3);
  expect(fetch.mock.calls.every(([, options]) => options.method !== 'DELETE')).toBe(true);
});

test.each([
  `${backendURLBackend}/api/v1/admin/team-cards/by-user?username=anna`,
  `${backendURLSSO}/api/v1/users/anna/teams`,
])('user-team read %s preserves streamless cards and verifies each actual team', async url => {
  const orphan = { id: 'orphan', name: 'Команда без потока' };
  fetch.mockResolvedValueOnce(response(own)).mockResolvedValueOnce(response([orphan]))
    .mockResolvedValueOnce(response({ ...own, ...orphan, streams: [] }));
  expect(await (await workspaceFetch(url)).json()).toEqual([orphan]);
  expect(fetch.mock.calls[1][0]).toContain('/admin/team-cards/by-user?username=anna');
  expect(fetch.mock.calls[2][0]).toContain('/admin/team-card?id=orphan&username=anna');
  fetch.mockReset().mockResolvedValueOnce(response(own)).mockResolvedValueOnce(response([orphan]))
    .mockResolvedValueOnce(response({ ...own, ...orphan, organizationId: 'other' }));
  await expect(workspaceFetch(url)).rejects.toThrow('не относятся');
  expect(fetch.mock.calls.every(([, options]) => options.method === undefined)).toBe(true);
});

test('missing stream verification preserves the actual status after deletion', async () => {
  const missing = response({}, 404);
  fetch.mockResolvedValue(missing);
  expect(await workspaceFetch(`${backendURLBackend}/api/v1/admin/stream/deleted`)).toBe(missing);
  expect(fetch).toHaveBeenCalledTimes(1);
});

test('malformed organization URLs fail closed and never issue a request', async () => {
  window.history.replaceState({}, '', '/organizations/%E0%A4%A/workspace/streams');
  await expect(workspaceFetch(`${backendURLBackend}/api/v1/admin/streams`, post)).rejects.toThrow('Некорректный адрес');
  expect(fetch).not.toHaveBeenCalled();
});

test.each([
  `${backendURLBackend}/api/v1/unknown-organization-operation`,
  'https://other.example/backend/api/v1/admin/team-cards',
])('unknown or mismatched-origin API %s cannot bypass scope', async url => {
  await expect(workspaceFetch(url, post)).rejects.toThrow('API не поддерживает');
  expect(fetch).not.toHaveBeenCalled();
});

test('real stream deletion completes both confirmation steps and verifies the actual 404', async () => {
  const selectedStream = { id: 'stream-one', name: 'Поток организации', organizationId: 'org-one' };
  let deleted = false;
  fetch.mockImplementation(async (url, options) => {
    if (new URL(url).pathname.endsWith('/admin/stream/stream-one')) {
      if (options.method === 'DELETE') { deleted = true; return response(null, 204); }
      return deleted ? response({}, 404) : response(selectedStream);
    }
    return response({ content: [], totalPages: 1 });
  });
  render(<MemoryRouter initialEntries={['/settings']} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}><Routes>
    <Route path="/settings" element={<StreamSettings stream={selectedStream} />} />
    <Route path="/streams" element={<h1>Потоки после удаления</h1>} />
  </Routes></MemoryRouter>);
  fireEvent.click(screen.getByRole('button', { name: 'Удалить поток' }));
  await waitFor(() => expect(screen.getByRole('button', { name: 'Продолжить' })).toBeEnabled());
  fireEvent.click(screen.getByRole('button', { name: 'Продолжить' }));
  fireEvent.change(screen.getByRole('textbox'), { target: { value: selectedStream.name } });
  fireEvent.click(screen.getByRole('button', { name: 'Удалить навсегда' }));
  expect(await screen.findByRole('heading', { name: 'Потоки после удаления' })).toBeInTheDocument();
  expect(fetch.mock.calls.filter(([, options]) => options.method === 'DELETE')).toHaveLength(1);
  expect(deleted).toBe(true);
});

test('real streams component and request service display only selected organization data', async () => {
  const selectedStream = { id: 'stream-one', organizationId: 'org-one', name: 'Поток выбранной организации', startDate: '2026-01-01', endDate: '2099-12-31', active: true, meetingsCount: 8 };
  fetch.mockImplementation(async url => response({ content: String(url).includes('/streams')
    ? [selectedStream, { ...selectedStream, id: 'foreign', name: 'Поток другой организации', organizationId: 'other' }]
    : [{ ...own, streams: [selectedStream], meetingsCompletedCount: 2 }], totalPages: 1 }));
  render(<MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}><OrganizationWorkspaceContext.Provider value={{ organization: { id: 'org-one', name: 'Университет' }, organizations: [] }}><AdminStreamsPage role="SUPER_ADMIN" /></OrganizationWorkspaceContext.Provider></MemoryRouter>);
  expect(await screen.findByRole('link', { name: 'Открыть поток Поток выбранной организации' })).toBeInTheDocument();
  expect(screen.queryByText('Поток другой организации')).not.toBeInTheDocument();
});

test('real blocked directory joins tracker and admin APIs without leaking foreign users', async () => {
  fetch.mockImplementation(async url => {
    const path = new URL(url).pathname;
    let rows = [];
    if (path.endsWith('/users/trackers')) rows = [{ ...own, fullName: 'Свой трекер', roles: ['TRACKER'], enabled: false, accountNonLocked: false }, { ...own, id: 'foreign', username: 'foreign', fullName: 'Чужой пользователь', organizationId: 'other' }];
    if (path.endsWith('/users/administrators')) rows = [{ ...own, id: 'admin', username: 'admin', fullName: 'Свой администратор', roles: ['ADMIN'], enabled: false, accountNonLocked: false }];
    return response({ content: rows, totalPages: 1 });
  });
  render(<MemoryRouter initialEntries={['/list-trackers?tab=locked']} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}><TrackerDirectoryPage role="SUPER_ADMIN" currentUsername="owner" /></MemoryRouter>);
  expect(await screen.findByText('Свой трекер')).toBeInTheDocument();
  expect(await screen.findByText('Свой администратор')).toBeInTheDocument();
  expect(screen.queryByText('Чужой пользователь')).not.toBeInTheDocument();
});

test('team report rows and tracker averages are derived only from owned real teams', async () => {
  fetch.mockResolvedValueOnce(response({ content: [own, { ...own, id: 'team-two' }], totalPages: 1 }))
    .mockResolvedValueOnce(response({ content: [
      { teamId: 'team-one', username: 'anna', averageTeamGrade: 3, averageUserGrade: 1 },
      { teamId: 'foreign', username: 'anna', averageTeamGrade: 0, averageUserGrade: 1 },
      { teamId: 'team-two', username: 'anna', averageTeamGrade: 5, averageUserGrade: 1 },
    ], totalPages: 1 }));
  const result = await workspaceFetch(`${backendURLBackend}/api/v1/team-cards/reports?page=0&size=100`, post);
  expect((await result.json()).content).toEqual([
    { teamId: 'team-one', username: 'anna', averageTeamGrade: 3, averageUserGrade: 4 },
    { teamId: 'team-two', username: 'anna', averageTeamGrade: 5, averageUserGrade: 4 },
  ]);
});
