import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useNavigate } from 'react-router-dom';
import '@testing-library/jest-dom';
import MeetingCreate from './MeetingCreate';
import { getMonday, toLocalDateTimeInput } from '../../utils/date-utils';

jest.mock('react-router-dom', () => ({ useNavigate: jest.fn(), useLocation: () => ({ pathname: '/teamcard/team', search: '', hash: '#meetings', state: { from: '/my-teams' } }) }));
jest.mock('./CustomDateTimePicker', () => function Picker({ value, onChange, disabled }) {
  return <input aria-label="Дата встречи" value={value} disabled={disabled} onChange={event => onChange(event.target.value)} />;
});

const team = { id: 'team', streams: [{ name: 'Осень', active: true, endDate: '2099-12-31', meetingsCount: 8 }] };
const response = data => ({ ok: true, json: async () => data });

beforeEach(() => { jest.clearAllMocks(); useNavigate.mockReturnValue(jest.fn()); });
afterEach(() => { jest.restoreAllMocks(); });

test('converts local calendar input without dropping the local timezone', () => {
  const date = new Date(2026, 9, 31, 23, 45);
  expect(toLocalDateTimeInput(date)).toBe('2026-10-31T23:45');
  expect(new Date(toLocalDateTimeInput(date)).getTime()).toBe(date.getTime());
  expect(getMonday(new Date(2026, 9, 31, 23, 45))).toBe('2026-10-26');
});

test('shows a confirmed scheduling result before leaving the dialog', async () => {
  jest.spyOn(global, 'fetch').mockResolvedValueOnce(response({ content: [] })).mockResolvedValueOnce(response({ id: 'new' }));
  const onClose = jest.fn();
  render(<MeetingCreate teamId="team" team={team} onClose={onClose} showSuccess />);
  fireEvent.click(await screen.findByRole('button', { name: 'Создать' }));
  expect(await screen.findByRole('dialog', { name: 'Встреча запланирована' })).toBeInTheDocument();
  expect(onClose).not.toHaveBeenCalled();
  expect(useNavigate()).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Готово' }));
  expect(onClose).toHaveBeenCalledTimes(1);
});

test('blocks creation when the meetings request fails', async () => {
  jest.spyOn(console, 'error').mockImplementation(() => {});
  jest.spyOn(global, 'fetch').mockResolvedValue({ ok: false, json: async () => ({ message: 'Не удалось проверить встречи' }) });
  render(<MeetingCreate teamId="team" team={team} onClose={jest.fn()} />);
  expect(await screen.findByRole('alert')).toHaveTextContent('Не удалось проверить встречи');
  expect(screen.getByRole('button', { name: 'Создать' })).toBeDisabled();
  expect(global.fetch).toHaveBeenCalledTimes(1);
});

test('an administrator can plan for an expelled team but a tracker cannot', async () => {
  jest.spyOn(console, 'error').mockImplementation(() => {});
  jest.spyOn(global, 'fetch').mockResolvedValue(response({ content: [] }));
  const expelled = { ...team, passive: true };
  const view = render(<MeetingCreate teamId="team" team={expelled} userRole="ADMIN" onClose={jest.fn()} />);
  expect(await screen.findByRole('button', { name: 'Создать' })).toBeEnabled();
  view.unmount();
  render(<MeetingCreate teamId="team" team={expelled} userRole="TRACKER" onClose={jest.fn()} />);
  expect(await screen.findByRole('alert')).toHaveTextContent('Команда отчислена');
  expect(screen.getByRole('button', { name: 'Дождитесь загрузки данных' })).toBeDisabled();
});

test('checks every meeting page before enforcing the stream limit', async () => {
  const request = jest.spyOn(global, 'fetch')
    .mockResolvedValueOnce(response({ content: [{ number: '1' }], page: { totalPages: 2 } }))
    .mockResolvedValueOnce(response({ content: [{ number: '2' }], page: { totalPages: 2 } }));
  render(<MeetingCreate teamId="team" team={{ ...team, streams: [{ ...team.streams[0], meetingsCount: 2 }] }} onClose={jest.fn()} />);
  expect(await screen.findByRole('button', { name: 'Лимит встреч исчерпан' })).toBeDisabled();
  expect(new URL(String(request.mock.calls[1][0])).searchParams.get('page')).toBe('1');
});

test('does not submit a past date and prevents duplicate creation while saving', async () => {
  jest.spyOn(console, 'error').mockImplementation(() => {});
  let finish;
  const request = jest.spyOn(global, 'fetch').mockResolvedValueOnce(response({ content: [] }))
    .mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
  const onClose = jest.fn();
  render(<MeetingCreate teamId="team" team={team} onClose={onClose} />);
  const create = await screen.findByRole('button', { name: 'Создать' });
  const date = screen.getByRole('textbox', { name: 'Дата встречи' });
  fireEvent.change(date, { target: { value: '2020-01-01T12:00' } });
  fireEvent.click(create);
  expect(screen.getByRole('alert')).toHaveTextContent('в будущем');
  expect(request).toHaveBeenCalledTimes(1);
  fireEvent.change(date, { target: { value: '2099-11-01T19:30' } });
  fireEvent.click(create);
  expect(screen.getByRole('button', { name: 'Создаём…' })).toBeDisabled();
  fireEvent.click(screen.getByRole('button', { name: 'Создаём…' }));
  expect(request).toHaveBeenCalledTimes(2);
  const payload = JSON.parse(request.mock.calls[1][1].body);
  expect(payload.startDate).toBe(new Date('2099-11-01T19:30').toISOString());
  finish(response({ id: 'new' }));
  await waitFor(() => expect(useNavigate()).toHaveBeenCalledWith('/meeting/new?teamId=team', { state: {
    meetingFrom: '/teamcard/team#meetings',
    meetingReturnState: { from: '/my-teams' },
    teamReturnContext: { from: '/my-teams' }
  } }));
  expect(onClose).toHaveBeenCalledTimes(1);
});
