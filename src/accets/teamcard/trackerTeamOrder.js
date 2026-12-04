const datePart = (value) => String(value || "").slice(0, 10);

const isActiveStream = (stream, today) => {
  const start = datePart(stream.startDate);
  const end = datePart(stream.endDate);
  return stream.active !== false && Boolean(start && end && start <= today && today <= end);
};

const streamKey = (stream) => String(stream.id || stream.name || "");

const scriptPriority = (name) => {
  const firstLetter = /\p{L}/u.exec(String(name || ""))?.[0] || "";
  if (/[А-ЯЁа-яё]/u.test(firstLetter)) return 0;
  if (/[A-Za-z]/u.test(firstLetter)) return 1;
  return 2;
};

const compareNames = (first, second) => {
  const priority = scriptPriority(first) - scriptPriority(second);
  return priority || String(first || "").localeCompare(String(second || ""), "ru", {
    sensitivity: "base",
    numeric: true,
  });
};

export const compareTeamCards = (first, second, passiveLast = true) =>
  (passiveLast ? Number(first.passive === true) - Number(second.passive === true) : 0) ||
  (Number(second.averageGrade) || 0) - (Number(first.averageGrade) || 0) ||
  compareNames(first.name, second.name) ||
  String(first.id ?? '').localeCompare(String(second.id ?? ''));

export const orderTrackerTeams = (cards, streams, today, { mode = 'personal', streamId = '' } = {}) => {
  const catalog = new Map(streams.flatMap((stream) => [
    stream.id && [String(stream.id), stream],
    stream.name && [stream.name, stream],
  ].filter(Boolean)));

  const entries = cards.map((card) => {
    const teamStreams = (card.streams || []).map((stream) => ({
      ...catalog.get(streamKey(stream)),
      ...stream,
    }));
    teamStreams.sort((first, second) =>
      (mode === 'personal' ? Number(isActiveStream(second, today)) - Number(isActiveStream(first, today)) : 0) ||
      (mode !== 'personal' || (isActiveStream(first, today) && isActiveStream(second, today))
        ? datePart(second.endDate).localeCompare(datePart(first.endDate)) : 0) ||
      (mode === 'personal' ? datePart(second.startDate).localeCompare(datePart(first.startDate)) || compareNames(first.name, second.name) : 0) ||
      streamKey(first).localeCompare(streamKey(second))
    );
    return { card, stream: teamStreams.find(stream => streamId && streamKey(stream) === String(streamId)) || teamStreams[0] || null };
  });

  const activeStreams = entries
    .map(({ stream }) => stream)
    .filter((stream) => stream && isActiveStream(stream, today));
  activeStreams.sort((first, second) =>
    datePart(second.endDate).localeCompare(datePart(first.endDate)) ||
    datePart(second.startDate).localeCompare(datePart(first.startDate)) ||
    compareNames(first.name, second.name)
  );
  const activeStreamKey = activeStreams.length ? streamKey(activeStreams[0]) : null;

  entries.sort((first, second) => {
    const firstActive = Boolean(first.stream && isActiveStream(first.stream, today));
    const secondActive = Boolean(second.stream && isActiveStream(second.stream, today));
    if (mode === 'personal' && firstActive !== secondActive) return firstActive ? -1 : 1;

    const streamDateOrder = mode !== 'personal' || firstActive
      ? datePart(second.stream?.endDate).localeCompare(datePart(first.stream?.endDate)) : 0;
    if (streamDateOrder) return streamDateOrder;

    if (mode === 'personal') {
      const personalStreamOrder = datePart(second.stream?.startDate).localeCompare(datePart(first.stream?.startDate)) ||
        compareNames(first.stream?.name, second.stream?.name);
      if (personalStreamOrder) return personalStreamOrder;
    }

    const streamIdOrder = streamKey(first.stream || {}).localeCompare(streamKey(second.stream || {}));
    if (streamIdOrder) return streamIdOrder;

    // Keep streams intact. Personal active/selected-stream views put expelled teams last;
    // inactive personal streams and "All teams" retain the combined rating order.
    return compareTeamCards(first.card, second.card, mode === 'stream' || (mode === 'personal' && firstActive));
  });

  return {
    activeStreamKey,
    cards: entries.map(({ card, stream }) => ({
      ...card,
      _streamKey: streamKey(stream || {}),
      _primaryStream: stream,
    })),
  };
};

export function paginateTrackerTeams(cards, streams, today, streamsPerPage, options) {
  const groups = new Map();
  for (const card of orderTrackerTeams(cards, streams, today, options).cards) {
    const key = card._streamKey || 'unassigned';
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(card);
  }
  const pages = [];
  let current = [];
  let count = 0;
  for (const group of groups.values()) {
    if (count === streamsPerPage) {
      pages.push(current);
      current = [];
      count = 0;
    }
    current.push(...group);
    count += 1;
  }
  if (current.length || !pages.length) pages.push(current);
  return pages;
}
