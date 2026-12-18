import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import '@testing-library/jest-dom';
import { MemoryRouter } from 'react-router-dom';
import StreamSettings from './StreamSettings';
import { fetchStreams, fetchTeams } from '../../services/requests';
jest.mock('../../services/requests', () => ({ fetchStreams: jest.fn(), fetchTeams: jest.fn() }));

const mockNavigate = jest.fn();
jest.mock('react-router-dom', () => ({ ...jest.requireActual('react-router-dom'), useNavigate: () => mockNavigate }));
jest.mock('../stream-page-create/create-stream-page', () => function Form() { return <div>Данные потока</div>; });
jest.mock('../../utils/csrf-utils', () => ({ getCsrfConfigForFetch: () => ({ 'X-CSRF-TOKEN': 'test' }) }));
const stream = { id: 's1', name: 'Осень', startDate: '2026-09-01', endDate: '2026-12-31',
  trackStartDate: '2026-09-08', ntiMarkets: [{ id: 'n1' }], meetingsCount: 8, description: 'Описание' };
beforeEach(() => { jest.clearAllMocks(); global.fetch = jest.fn(); fetchTeams.mockResolvedValue({ ok: true, json: async () => ({ content: [] }) }); fetchStreams.mockResolvedValue({ ok: true, json: async () => ({ content: [stream] }) }); });



test('opens completed stream settings without a renewal notice', () => {
  render(<MemoryRouter><StreamSettings stream={{ ...stream, startDate: '2020-01-01', endDate: '2020-12-31' }} /></MemoryRouter>);
  expect(screen.queryByText(/Это продлит поток/)).not.toBeInTheDocument();
  expect(screen.getByText('Данные потока')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Удалить поток' })).toBeEnabled();
});

test('requires both deletion steps and the exact stream name, then verifies 404', async () => {
  global.fetch.mockResolvedValueOnce({ ok: true }).mockResolvedValueOnce({ ok: false, status: 404 });
  render(<MemoryRouter><StreamSettings stream={stream} onUpdated={jest.fn()} /></MemoryRouter>);
  fireEvent.click(screen.getByRole('button', { name: 'Удалить поток' }));
  await waitFor(() => expect(within(screen.getByRole('dialog')).getByRole('button', { name: 'Продолжить' })).toBeEnabled());
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Продолжить' }));
  const dialog = within(screen.getByRole('dialog'));
  expect(dialog.getByRole('button', { name: 'Удалить навсегда' })).toBeDisabled();
  fireEvent.change(dialog.getByRole('textbox'), { target: { value: 'другое' } });
  expect(dialog.getByRole('button', { name: 'Удалить навсегда' })).toBeDisabled();
  fireEvent.change(dialog.getByRole('textbox'), { target: { value: stream.name } });
  fireEvent.click(dialog.getByRole('button', { name: 'Удалить навсегда' }));
  await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith('/streams'));
  expect(global.fetch.mock.calls[0][1]).toEqual(expect.objectContaining({ method: 'DELETE', credentials: 'include' }));
});

test('does not navigate away when deletion is not confirmed by the backend', async () => {
  global.fetch.mockResolvedValueOnce({ ok: true }).mockResolvedValueOnce({ ok: true, status: 200 });
  render(<MemoryRouter><StreamSettings stream={stream} /></MemoryRouter>);
  fireEvent.click(screen.getByRole('button', { name: 'Удалить поток' }));
  await waitFor(() => expect(within(screen.getByRole('dialog')).getByRole('button', { name: 'Продолжить' })).toBeEnabled());
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Продолжить' }));
  fireEvent.change(within(screen.getByRole('dialog')).getByRole('textbox'), { target: { value: stream.name } });
  fireEvent.click(screen.getByRole('button', { name: 'Удалить навсегда' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('удаление не подтверждено');
  expect(mockNavigate).not.toHaveBeenCalled();
});

test('preserves the legacy guard against deleting a stream with attached teams', async () => {
  fetchTeams.mockResolvedValue({ ok: true, json: async () => ({ content: [{ id: 'team', name: 'Команда', streams: [{ id: stream.id }] }] }) });
  render(<MemoryRouter><StreamSettings stream={stream} /></MemoryRouter>);
  fireEvent.click(screen.getByRole('button', { name: 'Удалить поток' }));
  expect(await screen.findByRole('link', { name: 'Команда' })).toHaveAttribute('href', '/teamcard/team');
  expect(within(screen.getByRole('dialog')).getByRole('button', { name: 'Продолжить' })).toBeDisabled();
  expect(global.fetch).not.toHaveBeenCalled();
});

test('verifies deletion through the stream list when the older backend returns 400 for a missing ID', async () => {
  global.fetch.mockResolvedValueOnce({ ok: true }).mockResolvedValueOnce({ ok: false, status: 400 });
  fetchStreams.mockResolvedValue({ ok: true, json: async () => ({ content: [] }) });
  render(<MemoryRouter><StreamSettings stream={stream} /></MemoryRouter>);
  fireEvent.click(screen.getByRole('button', { name: 'Удалить поток' }));
  await waitFor(() => expect(screen.getByRole('button', { name: 'Продолжить' })).toBeEnabled());
  fireEvent.click(screen.getByRole('button', { name: 'Продолжить' }));
  fireEvent.change(screen.getByRole('textbox'), { target: { value: stream.name } });
  fireEvent.click(screen.getByRole('button', { name: 'Удалить навсегда' }));
  await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith('/streams'));
});

