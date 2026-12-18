// Reports can be edited out of order. Use the meeting date, not the last edit.
export function withLastMeetingStatus(teams, meetings = []) {
  const latest = new Map();
  for (const meeting of meetings) {
    if (!['COMPLETED', 'FINALLY_COMPLETED'].includes(meeting.status)) continue;
    const time = Date.parse(meeting.startDate);
    if (Number.isFinite(time) && time > (latest.get(meeting.teamId)?.time ?? -Infinity)) {
      latest.set(meeting.teamId, { time, status: meeting.teamStatus || null });
    }
  }
  return teams.map(team => {
    const report = latest.get(team.id);
    const fallback = team.meetingsCompletedCount === 0 ? null : team.status;
    return { ...team, status: report ? report.status : fallback };
  });
}
