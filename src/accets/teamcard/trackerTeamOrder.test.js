import { orderTrackerTeams, paginateTrackerTeams } from "./trackerTeamOrder";

const today = "2026-10-06";

test('pagination keeps each stream intact, including oversized and unassigned groups', () => {
  const cards = Array.from({ length: 20 }, (_, id) => ({ id, streams: [{ id: 'large', name: 'Большой', startDate: '2026-09-01', endDate: '2099-01-01' }] }));
  cards.push({ id: 'small', streams: [{ id: 'small', name: 'Маленький', startDate: '2026-08-01', endDate: '2099-01-01' }] }, { id: 'unassigned' });
  const pages = paginateTrackerTeams(cards.reverse(), [], today, 2);
  expect(pages.map(page => page.length)).toEqual([21, 1]);
  expect(pages[0].filter(card => card._streamKey === 'large')).toHaveLength(20);
  expect(pages[0].filter(card => card._streamKey === 'small')).toHaveLength(1);
  expect(new Set(pages.flat().map(card => card.id)).size).toBe(cards.length);
  expect(paginateTrackerTeams([], [], today, 2)).toEqual([[]]);
});
const streams = [
  { id: 1, name: "Старый", startDate: "2025-01-01", endDate: "2025-12-31" },
  { id: 2, name: "Текущий", startDate: "2026-09-01", endDate: "2026-12-31" },
  { id: 3, name: "Прошлый", startDate: "2026-01-01", endDate: "2026-06-30" },
];

const team = (id, name, averageGrade, stream) => ({
  id,
  name,
  averageGrade,
  streams: [{ name: stream }],
});

test("active stream is first; within each stream rating and Russian-before-Latin names determine order", () => {
  const cards = [
    team(1, "Beta", 5, "Текущий"),
    team(2, "Яблоко", 5, "Текущий"),
    team(3, "Альфа", 5, "Текущий"),
    team(4, "Высокий", 9, "Текущий"),
    team(5, "Прошлый лидер", 10, "Прошлый"),
    team(6, "Старый лидер", 11, "Старый"),
    team(7, "Alpha", 5, "Текущий"),
  ];

  const result = orderTrackerTeams(cards, streams, today);
  expect(result.activeStreamKey).toBe("2");
  expect(result.cards.map((card) => card.id)).toEqual([4, 3, 2, 7, 1, 5, 6]);
  expect(result.cards.filter((card) => card._streamKey === result.activeStreamKey).map((card) => card.id))
    .toEqual([4, 3, 2, 7, 1]);
});

test("most recent of simultaneous active streams comes first", () => {
  const overlapping = [
    ...streams,
    { id: 4, name: "Новый", startDate: "2026-10-01", endDate: "2026-12-31" },
  ];
  const result = orderTrackerTeams([
    team(1, "Высокий старого потока", 10, "Текущий"),
    team(2, "Новый поток", 1, "Новый"),
  ], overlapping, today);

  expect(result.activeStreamKey).toBe("4");
  expect(result.cards.map((card) => card.id)).toEqual([2, 1]);
});

test("inactive streams stay grouped by recency and use rating then Russian-before-Latin names", () => {
  const result = orderTrackerTeams([
    team(1, "Старый лидер", 100, "Старый"),
    team(2, "Beta", 8, "Прошлый"),
    team(3, "Зета", 8, "Прошлый"),
    team(4, "Низкий", 2, "Прошлый"),
    team(5, "Альфа", 8, "Прошлый"),
    team(6, "Текущая", 1, "Текущий"),
  ], streams, today);

  expect(result.cards.map((card) => card.id)).toEqual([6, 5, 3, 2, 4, 1]);
});

test("no expired stream is treated as active", () => {
  const result = orderTrackerTeams([team(1, "Команда", 5, "Старый")], streams, "2027-01-01");
  expect(result.activeStreamKey).toBeNull();
});

test('personal inactive streams retain upstream start-date order and combined rating order', () => {
  const older = { id: 'older', name: 'Раньше начался', startDate: '2025-01-01', endDate: '2026-09-30' };
  const newer = { id: 'newer', name: 'Позже начался', startDate: '2026-01-01', endDate: '2026-06-30' };
  const result = orderTrackerTeams([
    { id: 'older', name: 'Высокий рейтинг', averageGrade: 100, streams: [older] },
    { id: 'legacy', name: 'Действующая', averageGrade: 1, streams: [older, newer] },
    { id: 'expelled', name: 'Отчисленная', averageGrade: 10, passive: true, streams: [newer] },
  ], [], today);
  expect(result.cards.map(card => card.id)).toEqual(['expelled', 'legacy', 'older']);
  expect(result.cards[1]._streamKey).toBe('newer');
});

test('all teams choose the latest-ending stream and sort whole streams before pagination', () => {
  const first = { id: 'a', name: 'Длинный', startDate: '2026-01-01', endDate: '2027-12-31' };
  const second = { id: 'b', name: 'Короткий', startDate: '2026-10-01', endDate: '2026-12-31' };
  const later = { id: 'c', name: 'Будущий', startDate: '2027-01-01', endDate: '2028-12-31' };
  const cards = [
    { id: 'short', name: 'Лидер короткого', averageGrade: 100, streams: [second] },
    { id: 'legacy', name: 'Старая карточка', averageGrade: 1, streams: [second, first] },
    { id: 'expelled', name: 'Отчисленная', averageGrade: 10, passive: true, streams: [first] },
    { id: 'future', name: 'Будущая', averageGrade: 0, streams: [later] },
  ];
  const pages = paginateTrackerTeams(cards, [], today, 2, { mode: 'all' });
  expect(pages.map(page => page.map(card => card.id))).toEqual([['future', 'expelled', 'legacy'], ['short']]);
  expect(pages[0][2]._primaryStream.id).toBe('a');
  const tie = orderTrackerTeams([{ id: 'tie', streams: [{ ...first, id: 'z' }, first] }], [], today, { mode: 'all' });
  expect(tie.cards[0]._streamKey).toBe('a');
});

test('personal streams use latest end date, keep expelled teams last and honor a selected legacy stream', () => {
  const longer = { id: 'long', name: 'Длинный', startDate: '2026-01-01', endDate: '2027-12-31' };
  const shorter = { id: 'short', name: 'Короткий', startDate: '2026-10-01', endDate: '2026-12-31' };
  const cards = [
    { id: 'expelled', name: 'Отчисленная', averageGrade: 100, passive: true, streams: [longer] },
    { id: 'short', name: 'Короткий', averageGrade: 1, streams: [shorter] },
    { id: 'legacy', name: 'Старая', averageGrade: 1, streams: [shorter, longer] },
  ];
  const result = orderTrackerTeams(cards, [], today);
  expect(result.activeStreamKey).toBe('long');
  expect(result.cards.map(card => card.id)).toEqual(['legacy', 'expelled', 'short']);
  expect(orderTrackerTeams(cards, [], today, { streamId: 'short' }).cards.find(card => card.id === 'legacy')._streamKey).toBe('short');
});
