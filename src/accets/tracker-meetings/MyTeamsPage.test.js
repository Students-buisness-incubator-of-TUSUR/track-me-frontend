import { render, screen, fireEvent, within } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import '@testing-library/jest-dom';
import MyTeamsPage, { groupTrackerTeams } from './MyTeamsPage';
import { loadTrackerDashboard } from './TrackerMeetingsPage';

jest.mock('./TrackerMeetingsPage', () => ({ loadTrackerDashboard: jest.fn() }));

const current = { id: 'current', name: 'Осень', startDate: '2026-09-01', endDate: '2099-12-31', meetingsCount: 8, active: true };
const old = { id: 'old', name: 'Весна', startDate: '2025-01-01', endDate: '2025-05-31', active: false };
const teams = [
  { id: 'a', name: 'Альфа', streams: [current], status: 'OK', averageGrade: 0.9 },
  { id: 'b', name: 'Бета', streams: [current], status: 'WITH_ISSUES' },
  { id: 'c', name: 'Архив', streams: [old], status: 'OK' },
  { id: 'd', name: 'Отчислена', streams: [current], status: 'OK', passive: true },
];

beforeEach(() => { jest.clearAllMocks(); sessionStorage.clear(); });

const initialWidth = window.innerWidth;
afterEach(() => { Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: initialWidth }); });

test('groups own teams by stream and hides completed streams and expelled teams by default', () => {
  const groups = groupTrackerTeams(teams, {}, new Date(2026, 9, 31));
  expect(groups).toHaveLength(1);
  expect(groups[0].teams.map(team => team.id)).toEqual(['a', 'b']);
  expect(groupTrackerTeams(teams, { completed: true, passive: true }, new Date(2026, 9, 31))).toHaveLength(2);
});

test('personal groups keep all active streams, latest ending first and expelled teams behind their peers', () => {
  const longer = { ...current, id: 'long', name: 'Длинный', startDate: '2026-01-01', endDate: '2099-12-31' };
  const shorter = { ...current, id: 'short', name: 'Короткий', startDate: '2026-10-01', endDate: '2027-12-31' };
  const personal = [
    { id: 'expelled', name: 'Отчислена', averageGrade: 1, passive: true, streams: [longer] },
    { id: 'beta', name: 'Beta', averageGrade: 0.9, streams: [shorter, longer] },
    { id: 'birch', name: 'Берёза', averageGrade: 0.9, streams: [longer] },
    { id: 'short', name: 'Зенит', averageGrade: 1, streams: [shorter] },
  ];
  const groups = groupTrackerTeams(personal, { passive: true }, new Date(2026, 9, 31));
  expect(groups.map(group => group.key)).toEqual(['long', 'short']);
  expect(groups[0].teams.map(team => team.id)).toEqual(['birch', 'beta', 'expelled']);
  expect(groupTrackerTeams(personal, { stream: 'short' }, new Date(2026, 9, 31))[0].teams.map(team => team.id)).toEqual(['short', 'beta']);
});

test('combines stream, name, and status filters without hiding unfiltered data permanently', () => {
  const result = groupTrackerTeams(teams, { query: 'БЕ', stream: 'current', status: 'WITH_ISSUES' });
  expect(result[0].teams.map(team => team.id)).toEqual(['b']);
  expect(groupTrackerTeams(teams, { stream: 'old' })).toEqual([]);
  expect(groupTrackerTeams(teams, { stream: 'old', completed: true })[0].teams[0].id).toBe('c');
});

function Location() { return <output data-testid="location">{useLocation().search}</output>; }

function mount(url = '/team-cards') {
  return render(<MemoryRouter initialEntries={[url]}><MyTeamsPage /><Location /></MemoryRouter>);
}

test('planned groups stay visible and expulsion does not replace the meeting status', async () => {
  const future = { ...current, startDate: '2099-01-01', active: false };
  loadTrackerDashboard.mockResolvedValue({ teams: [{ ...teams[3], name: 'Проект', streams: [future] }], meetings: [] });
  mount('/team-cards?passive=1');
  const link = await screen.findByRole('link', { name: 'Проект' });
  expect(screen.getByText(/Планируется/)).toBeInTheDocument();
  expect(within(link.closest('th')).getByText('Отчислена')).toBeInTheDocument();
  expect(screen.getByRole('cell', { name: 'Всё хорошо' })).toBeInTheDocument();
});

test('restores URL filters, updates search immediately and remembers collapsed streams', async () => {
  loadTrackerDashboard.mockResolvedValue({ teams, meetings: [] });
  mount('/team-cards?status=WITH_ISSUES');
  expect(await screen.findByRole('link', { name: 'Бета' })).toBeInTheDocument();
  expect(screen.queryByRole('link', { name: 'Альфа' })).not.toBeInTheDocument();
  fireEvent.change(screen.getByRole('searchbox', { name: 'Поиск команды' }), { target: { value: 'бета' } });
  expect(screen.getByTestId('location')).toHaveTextContent('q=');
  fireEvent.click(screen.getByRole('button', { name: /Осень/ }));
  expect(screen.queryByRole('link', { name: 'Бета' })).not.toBeInTheDocument();
  expect(JSON.parse(sessionStorage.getItem('trackme.collapsedStreams')).current).toBe(true);
  fireEvent.click(screen.getByRole('button', { name: /Осень/ }));
  fireEvent.click(screen.getByRole('button', { name: 'Сбросить фильтры' }));
  expect(screen.getByRole('link', { name: 'Альфа' })).toBeInTheDocument();
});

test('retries a failed request without rendering an invented empty success', async () => {
  loadTrackerDashboard.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({ teams: [], meetings: [] });
  mount();
  expect(await screen.findByRole('alert')).toHaveTextContent('Не получилось загрузить команды');
  fireEvent.click(screen.getByRole('button', { name: 'Повторить' }));
  expect(await screen.findByText('Пока нет команд')).toBeInTheDocument();
  expect(loadTrackerDashboard).toHaveBeenCalledTimes(2);
});

test('applies draft statuses explicitly and preserves multiple choices in the URL', async () => {
  loadTrackerDashboard.mockResolvedValue({ teams, meetings: [] });
  mount();
  expect(await screen.findByRole('link', { name: 'Альфа' })).toBeInTheDocument();
  fireEvent.click(screen.getByLabelText('Статус последней встречи', { selector: 'summary' }));
  fireEvent.click(screen.getByRole('checkbox', { name: 'Есть проблемы' }));
  expect(screen.getByRole('link', { name: 'Альфа' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Применить' }));
  expect(screen.queryByRole('link', { name: 'Альфа' })).not.toBeInTheDocument();
  expect(screen.getByTestId('location')).toHaveTextContent('status=WITH_ISSUES');

  fireEvent.click(screen.getByLabelText('Статус последней встречи', { selector: 'summary' }));
  fireEvent.click(screen.getByRole('checkbox', { name: 'Всё хорошо' }));
  fireEvent.click(screen.getByRole('button', { name: 'Применить' }));
  expect(screen.getByRole('link', { name: 'Альфа' })).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Бета' })).toBeInTheDocument();
  expect(screen.getByTestId('location')).toHaveTextContent('WITH_ISSUES%2COK');
});

test.each([375, 1440])('returns focus to the visible filter trigger after applying at %spx', async width => {
  Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: width });
  loadTrackerDashboard.mockResolvedValue({ teams, meetings: [] });
  mount();
  expect(await screen.findByRole('link', { name: 'Альфа' })).toBeInTheDocument();
  const mobileTrigger = screen.getByRole('button', { name: 'Фильтры' });
  if (width <= 767) fireEvent.click(mobileTrigger);
  const statusTrigger = width <= 767 ? null : screen.getByLabelText('Статус последней встречи', { selector: 'summary' });
  if (statusTrigger) fireEvent.click(statusTrigger);
  const sheet = width <= 767 ? screen.getByRole('dialog', { name: 'Фильтры' }) : null;
  fireEvent.click(sheet ? within(sheet).getByRole('checkbox', { name: 'Есть проблемы' }) : screen.getByRole('checkbox', { name: 'Есть проблемы' }));
  const apply = sheet ? within(sheet).getByRole('button', { name: 'Показать 1 команду' }) : screen.getByRole('button', { name: 'Применить' });
  apply.focus();
  expect(apply).toHaveFocus();
  fireEvent.click(apply);
  expect(width <= 767 ? mobileTrigger : statusTrigger).toHaveFocus();
  expect(mobileTrigger).toHaveAttribute('aria-expanded', 'false');
});

test('applies all mobile sheet filters atomically and preserves other URL parameters', async () => {
  Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: 375 });
  loadTrackerDashboard.mockResolvedValue({ teams, meetings: [] });
  mount('/team-cards?view=teams');
  await screen.findByRole('link', { name: 'Альфа' });
  fireEvent.click(screen.getByRole('button', { name: 'Фильтры' }));
  const sheet = within(screen.getByRole('dialog', { name: 'Фильтры' }));
  fireEvent.click(sheet.getByRole('checkbox', { name: 'Завершённые потоки' }));
  fireEvent.click(sheet.getByRole('checkbox', { name: 'Всё хорошо' }));
  fireEvent.pointerDown(sheet.getByRole('combobox', { name: 'Поток' }), { button: 0 });
  fireEvent.click(within(sheet.getByRole('listbox')).getByRole('option', { name: 'Весна' }));
  expect(screen.getByTestId('location')).toHaveTextContent('?view=teams');
  expect(screen.queryByRole('link', { name: 'Архив' })).not.toBeInTheDocument();
  fireEvent.click(sheet.getByRole('button', { name: 'Показать 1 команду' }));
  expect(screen.getByRole('link', { name: 'Архив' })).toBeInTheDocument();
  expect(screen.queryByRole('link', { name: 'Альфа' })).not.toBeInTheDocument();
  expect(screen.getByTestId('location')).toHaveTextContent('view=teams');
  expect(screen.getByTestId('location')).toHaveTextContent('stream=old');
  expect(screen.getByTestId('location')).toHaveTextContent('completed=1');
  expect(screen.getByTestId('location')).toHaveTextContent('status=OK');
});

test('discards mobile drafts on closing, unlocks scrolling and restores focus', async () => {
  Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: 375 });
  loadTrackerDashboard.mockResolvedValue({ teams, meetings: [] });
  mount();
  await screen.findByRole('link', { name: 'Альфа' });
  const trigger = screen.getByRole('button', { name: 'Фильтры' });
  fireEvent.click(trigger);
  const sheet = screen.getByRole('dialog', { name: 'Фильтры' });
  expect(document.body.style.overflow).toBe('hidden');
  fireEvent.click(within(sheet).getByRole('checkbox', { name: 'Есть проблемы' }));
  fireEvent(sheet, new Event('cancel', { cancelable: true }));
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(document.body.style.overflow).toBe('');
  expect(trigger).toHaveFocus();
  expect(screen.getByTestId('location')).toBeEmptyDOMElement();
  fireEvent.click(trigger);
  const reopened = screen.getByRole('dialog', { name: 'Фильтры' });
  expect(within(reopened).getByRole('checkbox', { name: 'Есть проблемы' })).not.toBeChecked();
  fireEvent.click(reopened);
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

test('resets mobile filters as a draft and commits only after showing results', async () => {
  Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: 375 });
  loadTrackerDashboard.mockResolvedValue({ teams, meetings: [] });
  mount('/team-cards?status=WITH_ISSUES');
  await screen.findByRole('link', { name: 'Бета' });
  fireEvent.click(screen.getByRole('button', { name: 'Фильтры' }));
  const sheet = within(screen.getByRole('dialog', { name: 'Фильтры' }));
  fireEvent.click(sheet.getByRole('button', { name: 'Сбросить' }));
  expect(screen.queryByRole('link', { name: 'Альфа' })).not.toBeInTheDocument();
  expect(screen.getByTestId('location')).toHaveTextContent('status=WITH_ISSUES');
  fireEvent.click(sheet.getByRole('button', { name: 'Показать 2 команды' }));
  expect(screen.getByRole('link', { name: 'Альфа' })).toBeInTheDocument();
  expect(screen.getByTestId('location')).toBeEmptyDOMElement();
});

test('dismisses the mobile sheet on desktop resize without applying drafts', async () => {
  Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: 375 });
  loadTrackerDashboard.mockResolvedValue({ teams, meetings: [] });
  mount();
  await screen.findByRole('link', { name: 'Альфа' });
  fireEvent.click(screen.getByRole('button', { name: 'Фильтры' }));
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('checkbox', { name: 'Есть проблемы' }));
  Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: 1440 });
  fireEvent(window, new Event('resize'));
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(screen.getByLabelText('Статус последней встречи', { selector: 'summary' })).toHaveFocus();
  expect(document.body.style.overflow).toBe('');
  expect(screen.getByTestId('location')).toBeEmptyDOMElement();
});
