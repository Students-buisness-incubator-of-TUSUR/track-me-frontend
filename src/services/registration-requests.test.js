import { loadRegistrationRequests, resolveRegistrationRequest } from './registration-requests';
import { fetchAdministrators, fetchTrackers } from './requests';
jest.mock('./requests', () => ({ fetchAdministrators: jest.fn(), fetchTrackers: jest.fn() }));
const tracker = { id: 'u1', username: 'anna', fullName: 'Анна', enabled: false, organizationId: 'org-1', roles: ['TRACKER'] };
const pending = { ...tracker, requestedRole: 'TRACKER' };
const page = (content, totalPages = 1) => ({ ok: true, json: async () => ({ content, page: { totalPages } }) });
beforeEach(() => {
  jest.clearAllMocks();
  fetchTrackers.mockResolvedValue(page([]));
  fetchAdministrators.mockResolvedValue(page([]));
  global.fetch = jest.fn().mockResolvedValue({ ok: true });
});

test('loads inactive unlocked users of both roles across all pages, scoped to the current organization', async () => {
  fetchTrackers.mockResolvedValueOnce(page([{ ...tracker, enabled: true }], 2)).mockResolvedValueOnce(page([tracker, { ...tracker, id: 'foreign', organizationId: 'org-2' }], 2));
  fetchAdministrators.mockResolvedValue(page([{ ...tracker, id: 'admin', username: 'admin', roles: ['ADMIN'] }, { ...tracker, id: 'super', roles: ['ADMIN', 'SUPER_ADMIN'] }]));
  expect(await loadRegistrationRequests('org-1')).toEqual([pending, expect.objectContaining({ id: 'admin', requestedRole: 'ADMIN' })]);
  expect(fetchTrackers).toHaveBeenCalledTimes(2);
  for (const [options] of [...fetchTrackers.mock.calls, ...fetchAdministrators.mock.calls]) expect(options.filters).toEqual([{ fieldName: 'accountNonLocked', type: 'EQ', value: true }]);
});

test('approval enables a still-pending user and confirms the fresh state', async () => {
  fetchTrackers.mockResolvedValueOnce(page([tracker])).mockResolvedValueOnce(page([{ ...tracker, enabled: true }]));
  await resolveRegistrationRequest(pending, 'approve');
  expect(fetch).toHaveBeenCalledWith(expect.stringContaining('/users/enable?username=anna'), expect.objectContaining({ method: 'POST', credentials: 'include' }));
});

test('rejecting an inactive user locks it and verifies membership in the locked directory', async () => {
  fetchTrackers.mockResolvedValue(page([tracker]));
  await resolveRegistrationRequest(pending, 'reject');
  expect(fetch.mock.calls[0][0]).toContain('/users/disable?username=anna');
  expect(fetchTrackers.mock.calls[1][0].filters).toContainEqual({ fieldName: 'accountNonLocked', type: 'EQ', value: false });
});

test.each(['approve', 'reject'])('retries %s safely after a previously completed mutation', async kind => {
  if (kind === 'approve') fetchTrackers.mockResolvedValue(page([{ ...tracker, enabled: true }]));
  if (kind === 'reject') fetchTrackers.mockResolvedValueOnce(page([])).mockResolvedValueOnce(page([tracker]));
  await resolveRegistrationRequest(pending, kind);
  expect(fetch).not.toHaveBeenCalled();
});

test('does not reject an account which another administrator already activated', async () => {
  fetchTrackers.mockResolvedValue(page([{ ...tracker, enabled: true }]));
  await expect(resolveRegistrationRequest(pending, 'reject')).rejects.toThrow('Состояние пользователя изменилось');
  expect(fetch).not.toHaveBeenCalled();
});

test('failed read-back is not announced as confirmed activation', async () => {
  fetchTrackers.mockResolvedValue(page([tracker]));
  await expect(resolveRegistrationRequest(pending, 'approve')).rejects.toThrow('не подтверждён');
});
