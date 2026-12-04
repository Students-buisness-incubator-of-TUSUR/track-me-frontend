import { createOrganization, deleteOrganization, getOrganization, listOrganizations, listOrganizationUsers,
  promoteOrganizationAdmin, setOrganizationUserEnabled, loadOrganizationWorkspace, toggleOrganization, updateOrganization } from './organizations';
import { backendURLSSO } from './constants';

const dto = { id: 'org-1', name: 'Университет', status: 'ACTIVE', expirationDate: null, expired: false };
const response = (data, status = 200) => ({ ok: status >= 200 && status < 300, status, headers: new Headers({ 'content-type': 'application/json' }), json: async () => data });
beforeEach(() => { global.fetch = jest.fn(); });

test('reads the real DTO without inventing dates or contact data', async () => {
  fetch.mockResolvedValue(response([dto]));
  expect(await listOrganizations()).toEqual([expect.objectContaining({ ...dto, active: true, registrationEnd: '' })]);
  expect(fetch).toHaveBeenCalledWith(`${backendURLSSO}/api/v1/organizations`, expect.objectContaining({ credentials: 'include' }));
});

test('create and update send only supported fields and read back the exact target', async () => {
  fetch.mockResolvedValue(response(dto));
  const draft = { name: ' Университет ', registrationEnd: '', email: 'not-sent@example.org', active: false };
  await createOrganization(draft);
  expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({ name: 'Университет', expirationDate: null });
  expect(fetch.mock.calls[1][0]).toBe(`${backendURLSSO}/api/v1/organizations/org-1`);
  await updateOrganization('org-1', { ...draft, registrationEnd: '2099-12-31' });
  expect(JSON.parse(fetch.mock.calls[2][1].body)).toEqual({ name: 'Университет', expirationDate: '2099-12-31' });
  expect(fetch.mock.calls[2][1].method).toBe('PUT');
});

test('status changes are confirmed by a fresh GET and do not silently extend an expired period', async () => {
  fetch.mockResolvedValueOnce(response(null)).mockResolvedValueOnce(response({ ...dto, status: 'BLOCKED' }));
  expect((await toggleOrganization('org-1', false)).active).toBe(false);
  expect(fetch.mock.calls[0][0]).toMatch(/\/org-1\/block$/);
});

test('deletion uses the name confirmation and requires a subsequent 404', async () => {
  fetch.mockResolvedValueOnce(response(null, 204)).mockResolvedValueOnce(response({}, 404));
  await deleteOrganization('org-1', { confirmation: 'Университет' });
  const [url, options] = fetch.mock.calls[0];
  expect(new URL(url).searchParams.get('confirmation')).toBe('Университет');
  expect(options.method).toBe('DELETE');
  expect(options.body).toBeUndefined();
  fetch.mockResolvedValue(response(dto));
  await expect(deleteOrganization('org-1', { confirmation: 'Университет' })).rejects.toThrow('Удаление не подтверждено');
});

test('authentication HTML and authorization errors are never interpreted as an empty list', async () => {
  fetch.mockResolvedValue({ ok: true, headers: new Headers({ 'content-type': 'text/html' }) });
  await expect(listOrganizations()).rejects.toThrow('некорректный ответ');
  fetch.mockResolvedValue(response({}, 403));
  await expect(getOrganization('org-1')).rejects.toThrow('Нет доступа');
});

test('organization members are filtered only after reading all pages and deduplicated across roles', async () => {
  const member = { id: 'u1', username: 'admin', organizationId: 'org-1', roles: ['ADMIN'] };
  fetch.mockImplementation(async url => response({ content: url.includes('page=0') ? [{ id: 'foreign', organizationId: 'other' }] : [member], page: { totalPages: 2 } }));
  expect(await listOrganizationUsers('org-1')).toEqual([member]);
  expect(fetch).toHaveBeenCalledTimes(6);
  for (const [, options] of fetch.mock.calls) expect(JSON.parse(options.body)).toEqual({ filters: [] });
});

test('only the supported promotion is sent and the result is read back', async () => {
  const member = { id: 'u1', username: 'admin', organizationId: 'org-1', roles: ['ADMIN'] };
  await expect(promoteOrganizationAdmin('org-1', member, 'OVERLORD')).rejects.toThrow('Недоступное');
  expect(fetch).not.toHaveBeenCalled();
  fetch.mockResolvedValueOnce(response(null)).mockResolvedValueOnce(response({ ...member, id: null, roles: ['ADMIN', 'SUPER_ADMIN'] }));
  expect((await promoteOrganizationAdmin('org-1', member, 'SUPER_ADMIN')).id).toBe('u1');
  expect(fetch.mock.calls[0][0]).toContain('/users/promote?username=admin');
  expect(fetch.mock.calls[1][0]).toContain('/users/admin/info');
});

test('all workspace pages carry a server organization filter, and foreign results fail closed', async () => {
  fetch.mockImplementation(async url => response({ content: [{ id: `${url.includes('streams') ? 'stream' : 'team'}`, organizationId: 'org-1' }], page: { totalPages: 2 } }));
  expect((await loadOrganizationWorkspace('org-1')).streams).toHaveLength(2);
  expect(fetch).toHaveBeenCalledTimes(4);
  for (const [, options] of fetch.mock.calls) expect(JSON.parse(options.body)).toEqual({ filters: [{ fieldName: 'organizationId', type: 'EQ', value: 'org-1' }] });
  fetch.mockResolvedValue(response({ content: [{ id: 'foreign', organizationId: 'org-2' }] }));
  await expect(loadOrganizationWorkspace('org-1')).rejects.toThrow('другой организации');
});

test('user activation checks organization membership and verifies the updated account', async () => {
  const member = { id: 'u1', username: 'admin', organizationId: 'org-1', roles: ['ADMIN'], enabled: false };
  await expect(setOrganizationUserEnabled('org-2', member, true)).rejects.toThrow('не относится');
  expect(fetch).not.toHaveBeenCalled();
  fetch.mockResolvedValueOnce(response(null)).mockResolvedValueOnce(response({ ...member, id: null, enabled: true }));
  expect(await setOrganizationUserEnabled('org-1', member, true)).toEqual(expect.objectContaining({ id: 'u1', enabled: true }));
  expect(fetch.mock.calls[0][0]).toContain('/users/enable?username=admin');
});

test('a server rejecting UUID filters uses all authorized pages and returns only the selected organization', async () => {
  fetch.mockImplementation(async (url, options) => {
    const { filters } = JSON.parse(options.body);
    if (filters.length) return response({ message: 'Unsupported field type: java.util.UUID' }, 400);
    return response({ content: url.includes('page=0') ? [{ id: 'foreign', organizationId: 'org-2' }] : [{ id: url.includes('streams') ? 's1' : 't1', organizationId: 'org-1' }], page: { totalPages: 2 } });
  });
  expect(await loadOrganizationWorkspace('org-1')).toEqual({ streams: [{ id: 's1', organizationId: 'org-1' }], teams: [{ id: 't1', organizationId: 'org-1' }] });
  expect(fetch).toHaveBeenCalledTimes(6);
});

test('a denied workspace never retries with a global directory request', async () => {
  fetch.mockResolvedValue(response({}, 403));
  await expect(loadOrganizationWorkspace('org-1')).rejects.toThrow('403');
  for (const [, options] of fetch.mock.calls) expect(JSON.parse(options.body).filters).toHaveLength(1);
});

test('compatibility loading rejects responses without organization identity', async () => {
  fetch.mockImplementation(async (url, options) => JSON.parse(options.body).filters.length ? response({}, 400) : response({ content: [{ id: 'unknown' }] }));
  await expect(loadOrganizationWorkspace('org-1')).rejects.toThrow('не указал организацию');
});
