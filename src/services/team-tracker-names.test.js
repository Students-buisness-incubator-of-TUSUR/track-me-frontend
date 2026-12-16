import { withTrackerNames } from './team-tracker-names';
import { fetchUserInfo } from './requests';

jest.mock('./requests', () => ({ fetchUserInfo: jest.fn() }));
beforeEach(() => jest.clearAllMocks());

test('reuses directory names and reads each assigned missing profile once', async () => {
  fetchUserInfo.mockResolvedValue({ ok: true, json: async () => ({ username: 'admin-login', fullName: 'Иван Иванов' }) });
  const teams = [{ username: 'anna' }, { username: 'admin-login' }, { username: 'admin-login' }, {}];
  const result = await withTrackerNames(teams, [{ username: 'anna', fullName: 'Анна Смирнова' }]);
  expect(result.map(team => team.trackerFullName)).toEqual(['Анна Смирнова', 'Иван Иванов', 'Иван Иванов', '']);
  expect(fetchUserInfo).toHaveBeenCalledTimes(1);
  expect(fetchUserInfo).toHaveBeenCalledWith({ username: 'admin-login', signal: expect.any(AbortSignal) });
  expect(teams[0]).not.toHaveProperty('trackerFullName');
});

test('does not replace a missing or mismatched name with a username or break the team list', async () => {
  fetchUserInfo.mockResolvedValueOnce({ ok: true, json: async () => ({ username: 'foreign-user', fullName: 'Другое имя' }) })
    .mockRejectedValueOnce(new Error('offline'));
  expect(await withTrackerNames([{ username: 'one' }, { username: 'two' }])).toEqual([
    { username: 'one', trackerFullName: '' }, { username: 'two', trackerFullName: '' },
  ]);
});

test('a hanging profile times out and is cancelled without losing teams or known names', async () => {
  jest.useFakeTimers();
  try {
    fetchUserInfo.mockImplementation(() => new Promise(() => {}));
    const result = withTrackerNames([{ username: 'unknown' }, { username: 'known', trackerFullName: 'Имя' }]);
    jest.advanceTimersByTime(5000);
    expect(await result).toEqual([{ username: 'unknown', trackerFullName: '' }, { username: 'known', trackerFullName: 'Имя' }]);
    expect(fetchUserInfo.mock.calls[0][0].signal.aborted).toBe(true);
  } finally { jest.useRealTimers(); }
});
