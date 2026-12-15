import { fetchUserInfo } from './requests';

export async function withTrackerNames(teams, users = []) {
  const names = new Map(users.filter(user => user.username && user.fullName?.trim())
    .map(user => [user.username, user.fullName.trim()]));
  for (const team of teams) {
    if (!names.has(team.username) && team.trackerFullName?.trim()) names.set(team.username, team.trackerFullName.trim());
  }
  const missing = [...new Set(teams.map(team => team.username).filter(username => username && !names.has(username)))];
  // Assigned administrators may be absent from the tracker directory. Read each missing profile only once per list load.
  await Promise.allSettled(missing.map(async username => {
    const response = await fetchUserInfo({ username });
    if (!response.ok || response.redirected) return;
    const user = await response.json();
    if (user.username === username && user.fullName?.trim()) names.set(username, user.fullName.trim());
  }));
  return teams.map(team => ({ ...team, trackerFullName: names.get(team.username) || '' }));
}
