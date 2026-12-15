import { fetchUserInfo } from './requests';

export async function withTrackerNames(teams, users = []) {
  const names = new Map(users.filter(user => user.username && user.fullName?.trim())
    .map(user => [user.username, user.fullName.trim()]));
  for (const team of teams) {
    if (!names.has(team.username) && team.trackerFullName?.trim()) names.set(team.username, team.trackerFullName.trim());
  }
  const missing = [...new Set(teams.map(team => team.username).filter(username => username && !names.has(username)))];
  // Assigned administrators may be absent from the tracker directory. Read each missing profile only once per list load.
  const controller = new AbortController();
  let timer;
  const profiles = Promise.allSettled(missing.map(async username => {
    const response = await fetchUserInfo({ username, signal: controller.signal });
    if (!response.ok || response.redirected) return;
    const user = await response.json();
    if (user.username === username && user.fullName?.trim()) names.set(username, user.fullName.trim());
  }));
  try {
    await Promise.race([profiles, new Promise(resolve => { timer = setTimeout(resolve, 5000); })]);
  } finally {
    clearTimeout(timer);
    controller.abort();
  }
  return teams.map(team => ({ ...team, trackerFullName: names.get(team.username) || '' }));
}
