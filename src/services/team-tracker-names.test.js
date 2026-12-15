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
  expect(fetchUserInfo).toHaveBeenCalledWith({ username: 'admin-login' });
  expect(teams[0]).not.toHaveProperty('trackerFullName');
});

test('does not replace a missing or mismatched name with a username or break the team list', async () => {
  fetchUserInfo.mockResolvedValueOnce({ ok: true, json: async () => ({ username: 'foreign-user', fullName: 'Другое имя' }) })
    .mockRejectedValueOnce(new Error('offline'));
  expect(await withTrackerNames([{ username: 'one' }, { username: 'two' }])).toEqual([
    { username: 'one', trackerFullName: '' }, { username: 'two', trackerFullName: '' },
  ]);
});
