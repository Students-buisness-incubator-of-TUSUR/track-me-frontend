import { summarizeTrackers, trackerSummaryCsv } from './TrackerSummaryReport';

test('aggregates actual team rows and uses the server-provided tracker grade', () => {
  const rows = summarizeTrackers([
    { username: 'anna', teamId: 'a', averageTeamGrade: 0.2, averageUserGrade: 0.4, meetingsCountFact: 2, meetingsCountPlan: 8 },
    { username: 'anna', teamId: 'b', averageTeamGrade: 0.6, averageUserGrade: 0.4, meetingsCountFact: 3, meetingsCountPlan: 8 },
    { username: 'ivan', teamId: 'c', averageTeamGrade: null, averageUserGrade: null, meetingsCountFact: null },
  ], [{ username: 'anna', fullName: 'Анна' }]);
  const anna = rows.find(row => row.username === 'anna');
  expect(anna).toEqual({ username: 'anna', name: 'Анна', teams: 2, fact: 5, plan: 16, teamGrade: 0.4, userGrade: 0.4 });
  expect(rows.find(row => row.username === 'ivan')).toEqual(expect.objectContaining({ teamGrade: null, userGrade: null, fact: null, plan: null }));
});

test('CSV preserves quotes and neutralizes spreadsheet formulas in user-provided values', () => {
  const csv = trackerSummaryCsv([{ name: '=1+1', username: 'a"b', teams: 1, fact: 2, plan: 8, teamGrade: 0.5, userGrade: null }]);
  expect(csv).toContain('"\'=1+1"');
  expect(csv).toContain('"a""b"');
  expect(csv.startsWith('\uFEFF')).toBe(true);
});
