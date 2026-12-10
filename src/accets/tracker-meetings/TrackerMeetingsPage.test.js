import { classifyMeetings, loadTrackerDashboard } from './TrackerMeetingsPage';
import { fetchTeams } from '../../services/requests';

jest.mock('../../services/requests', () => ({ fetchTeams: jest.fn() }));

const response = data => ({ ok: true, json: async () => data });

afterEach(() => {
  jest.restoreAllMocks();
  jest.clearAllMocks();
});

test('loads each team page and its meetings without inventing dashboard data', async () => {
  fetchTeams.mockResolvedValueOnce(response({ content: [{ id: 'a', name: 'Альфа', streams: [] }], page: { totalPages: 2 } }))
    .mockResolvedValueOnce(response({ content: [{ id: 'b', name: 'Бета', streams: [] }], page: { totalPages: 2 } }));
  const request = jest.spyOn(global, 'fetch').mockImplementation(url => {
    const teamId = new URL(url).searchParams.get('teamCardId');
    return Promise.resolve(response({ content: [{ id: `meeting-${teamId}`, startDate: '2026-10-15T19:00:00+07:00', status: 'SCHEDULED' }], page: { totalPages: 1 } }));
  });

  const dashboard = await loadTrackerDashboard();

  expect(fetchTeams).toHaveBeenCalledTimes(2);
  expect(request).toHaveBeenCalledTimes(2);
  expect(dashboard.meetings.map(meeting => meeting.teamName)).toEqual(['Альфа', 'Бета']);
  expect(dashboard.meetings[0].teamId).toBe('a');
});

test('separates upcoming, overdue, and completed meetings for the tracker', () => {
  const now = new Date(2026, 9, 15, 12);
  const meetings = [
    { id: 'today', status: 'SCHEDULED', startDate: '2026-10-15T19:00:00' },
    { id: 'tomorrow', status: 'SCHEDULED', startDate: '2026-10-16T18:30:00' },
    { id: 'due', status: 'SCHEDULED', startDate: '2026-10-12T18:00:00' },
    { id: 'closed', status: 'FINALLY_COMPLETED', startDate: '2026-10-13T17:00:00' },
  ];

  const result = classifyMeetings(meetings, now);

  expect(result.today.map(meeting => meeting.id)).toEqual(['today']);
  expect(result.later.map(meeting => meeting.id)).toEqual(['tomorrow']);
  expect(result.pending.map(meeting => meeting.id)).toEqual(['due']);
  expect(result.past.map(meeting => meeting.id)).toEqual(['closed', 'due']);
});
